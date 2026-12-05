import { randomUUID } from "node:crypto";
import { BadGatewayException, Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Env } from "../env.js";
import { sleep } from "../pipeline/concurrency.js";
import { CreditsService } from "./credits.service.js";
import { HumanizeInputError, type ParaphraseProvider, type PollResult } from "./humanize.types.js";

const MAX_RETRIES = 5;
const REQUEST_TIMEOUT_MS = 60_000;
const RESULT_KEYS = ["humanized_text", "humanized", "output", "text", "result"] as const;

type Json = Record<string, unknown>;

function asObject(value: unknown): Json | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
}

export function extractResultText(body: Json): string | null {
  const result = body.result;
  if (typeof result === "string" && result.trim()) return result;
  const nested = asObject(result);
  if (nested) {
    for (const key of RESULT_KEYS) {
      const value = nested[key];
      if (typeof value === "string" && value.trim()) return value;
    }
  }
  for (const key of ["humanized_text", "humanized", "output"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return null;
}

export function extractCredits(body: Json): number | null {
  for (const source of [body, asObject(body.result), asObject(body.usage), asObject(body.meta)]) {
    const raw = source?.credits_remaining;
    const value = typeof raw === "string" ? Number(raw) : raw;
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return null;
}

function errorText(body: Json): string {
  const err = body.error;
  const nested = asObject(err);
  const parts = [
    typeof err === "string" ? err : undefined,
    typeof nested?.message === "string" ? nested.message : undefined,
    typeof nested?.code === "string" ? nested.code : undefined,
    typeof body.message === "string" ? body.message : undefined,
    typeof body.detail === "string" ? body.detail : undefined,
    typeof body.code === "string" ? body.code : undefined,
  ].filter((p): p is string => Boolean(p));
  return [...new Set(parts)].join(" / ");
}

function describeKeys(body: Json): string {
  const result = asObject(body.result);
  return `keys: ${Object.keys(body).join(", ") || "none"}${result ? `; result keys: ${Object.keys(result).join(", ")}` : ""}`;
}

function retryDelayMs(res: Response | null, attempt: number): number {
  const header = res?.headers.get("retry-after");
  const seconds = header ? Number(header) : Number.NaN;
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 120_000);
  return Math.min(1000 * 2 ** attempt, 30_000) + Math.floor(Math.random() * 500);
}

@Injectable()
export class WalterWritesProvider implements ParaphraseProvider {
  readonly kind = "walter" as const;
  private readonly logger = new Logger(WalterWritesProvider.name);
  private readonly apiKey: string | undefined;
  private readonly baseUrl: string;
  private readonly inlineResults = new Map<string, string>();

  constructor(
    config: ConfigService<Env, true>,
    private readonly credits: CreditsService,
  ) {
    this.apiKey = config.get("WALTER_API_KEY", { infer: true });
    this.baseUrl = config.get("WALTER_BASE_URL", { infer: true }).replace(/\/+$/, "");
  }

  get configured(): boolean {
    return Boolean(this.apiKey);
  }

  async submit(text: string): Promise<{ taskId: string }> {
    const body = await this.request("POST", "/api/humanizer/", { content: text, poll: true });
    const taskId = body.task_id;
    if (typeof taskId === "string" && taskId) return { taskId };
    if (typeof taskId === "number") return { taskId: String(taskId) };
    const result = extractResultText(body);
    if (result) {
      const id = `inline-${randomUUID()}`;
      this.inlineResults.set(id, result);
      return { taskId: id };
    }
    throw new BadGatewayException(`Walter Writes returned neither a task_id nor a result (${describeKeys(body)})`);
  }

  async poll(taskId: string): Promise<PollResult> {
    const inline = this.inlineResults.get(taskId);
    if (inline !== undefined) {
      this.inlineResults.delete(taskId);
      return { status: "done", result: inline };
    }
    if (taskId.startsWith("inline-")) {
      return { status: "failed", error: "The humanized result was lost when the API restarted. Retry the job." };
    }

    const body = await this.request("GET", `/api/jobs/${encodeURIComponent(taskId)}/`);
    const status = typeof body.status === "string" ? body.status.toLowerCase() : "";
    if (status === "success" || status === "completed" || status === "done") {
      const result = extractResultText(body);
      if (result) return { status: "done", result };
      this.logger.error({ msg: "unrecognised Walter Writes job result", taskId, shape: describeKeys(body) });
      return { status: "failed", error: `Walter Writes finished but the result could not be read (${describeKeys(body)})` };
    }
    if (status === "failed" || status === "error") {
      return { status: "failed", error: `Walter Writes failed: ${errorText(body) || "no details"}` };
    }
    return { status: "pending" };
  }

  private async request(method: "GET" | "POST", path: string, json?: Json): Promise<Json> {
    if (!this.apiKey) throw new ServiceUnavailableException("WALTER_API_KEY is not set in .env");
    const url = `${this.baseUrl}${path}`;

    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await fetch(url, {
          method,
          headers: {
            "X-API-Key": this.apiKey,
            Accept: "application/json",
            ...(json ? { "Content-Type": "application/json" } : {}),
          },
          body: json ? JSON.stringify(json) : undefined,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch (err) {
        if (attempt < MAX_RETRIES) {
          await sleep(retryDelayMs(null, attempt));
          continue;
        }
        throw new BadGatewayException(`Could not reach Walter Writes: ${String(err)}`);
      }

      const body = asObject(await res.json().catch(() => null)) ?? {};
      const credits = extractCredits(body);
      if (credits !== null) await this.credits.record(credits).catch(() => undefined);

      if (res.ok) return body;
      if ((res.status === 429 || res.status >= 500) && attempt < MAX_RETRIES) {
        const delay = retryDelayMs(res, attempt);
        this.logger.warn({ msg: "Walter Writes retry", status: res.status, attempt: attempt + 1, delayMs: delay });
        await sleep(delay);
        continue;
      }

      const message = errorText(body) || res.statusText || "no details";
      if (res.status === 400 || res.status === 422) {
        throw new HumanizeInputError(`Walter Writes rejected the text (${res.status}): ${message}`);
      }
      if (res.status === 401 || res.status === 403) {
        throw new BadGatewayException(`Walter Writes rejected the API key; it needs the humanizer scope (${message})`);
      }
      if (res.status === 402) throw new BadGatewayException(`Walter Writes: not enough credits (${message})`);
      throw new BadGatewayException(`Walter Writes error ${res.status}: ${message}`);
    }
  }
}
