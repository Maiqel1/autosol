import { ConflictException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { z } from "zod";
import { countWords, MIN_WORDS, splitIntoChunks } from "../../humanize/chunking.js";
import { HumanizeChunk, HumanizeInputError } from "../../humanize/humanize.types.js";
import { HumanizerService } from "../../humanize/humanizer.service.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { JobStateService } from "../job-state.service.js";
import { PipelineQueue } from "../pipeline.queue.js";
import type { HumanizePollData } from "../pipeline.types.js";

const POLL_START_MS = 5_000;
const POLL_MAX_MS = 30_000;
const POLL_TIMEOUT_MS = 10 * 60_000;
const ChunkList = z.array(HumanizeChunk);

function buildChunks(original: string): HumanizeChunk[] {
  return splitIntoChunks(original).map((text) => ({
    text,
    taskId: null,
    status: countWords(text) < MIN_WORDS ? "skipped" : "pending",
    result: null,
    error: null,
  }));
}

function parseChunks(value: unknown): HumanizeChunk[] | null {
  const parsed = ChunkList.safeParse(value);
  return parsed.success && parsed.data.length > 0 ? parsed.data : null;
}

@Injectable()
export class HumanizeStage {
  private readonly logger = new Logger(HumanizeStage.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly state: JobStateService,
    private readonly queue: PipelineQueue,
    private readonly humanizer: HumanizerService,
  ) {}

  async run(jobId: string): Promise<void> {
    if ((await this.state.currentStage(jobId)) !== "HUMANIZING") return;
    const provider = this.humanizer.provider;
    const answers = await this.pendingAnswers(jobId);

    for (const answer of answers) {
      if (countWords(answer.original) < MIN_WORDS) {
        await this.prisma.answer.updateMany({
          where: { id: answer.id, humanizeStatus: "pending" },
          data: { humanizeStatus: "skipped", humanizeError: null },
        });
        continue;
      }
      if (provider.kind === "manual") continue;

      const chunks = parseChunks(answer.humanizeChunks) ?? buildChunks(answer.original);
      try {
        for (const chunk of chunks) {
          if (chunk.status !== "pending" || chunk.taskId) continue;
          try {
            chunk.taskId = (await provider.submit(chunk.text)).taskId;
          } catch (err) {
            if (!(err instanceof HumanizeInputError)) throw err;
            chunk.status = "failed";
            chunk.error = err.message;
            break;
          }
        }
      } finally {
        await this.saveChunks(answer.id, chunks);
      }
    }

    await this.reportProgress(jobId);
    if (await this.completeIfDone(jobId)) return;
    if (provider.kind === "manual") {
      this.state.progress(jobId, "HUMANIZING", 0, 0, "Paste the humanized text for each answer");
      return;
    }
    await this.queue.add(
      { name: "humanize-poll", data: { jobId, startedAt: Date.now(), delayMs: POLL_START_MS } },
      POLL_START_MS,
    );
  }

  async poll({ jobId, startedAt, delayMs }: HumanizePollData): Promise<void> {
    if ((await this.state.currentStage(jobId)) !== "HUMANIZING") return;
    const provider = this.humanizer.provider;
    if (provider.kind === "manual") return;

    for (const answer of await this.pendingAnswers(jobId)) {
      const chunks = parseChunks(answer.humanizeChunks);
      if (!chunks) continue;
      let changed = false;
      for (const chunk of chunks) {
        if (chunk.status !== "pending" || !chunk.taskId) continue;
        const result = await provider.poll(chunk.taskId);
        if (result.status === "done") {
          chunk.status = "done";
          chunk.result = result.result;
          changed = true;
        } else if (result.status === "failed") {
          chunk.status = "failed";
          chunk.error = result.error;
          changed = true;
        }
      }
      if (changed) await this.saveChunks(answer.id, chunks);
    }

    await this.reportProgress(jobId);
    if (await this.completeIfDone(jobId)) return;

    if (Date.now() - startedAt > POLL_TIMEOUT_MS) {
      const timedOut = await this.prisma.answer.updateMany({
        where: { question: { jobId }, humanizeStatus: "pending" },
        data: { humanizeStatus: "failed", humanizeError: "Timed out waiting for Walter Writes" },
      });
      this.logger.warn({ msg: "humanize timed out", jobId, answers: timedOut.count });
      await this.completeIfDone(jobId);
      return;
    }

    const next = Math.min(delayMs * 2, POLL_MAX_MS);
    await this.queue.add({ name: "humanize-poll", data: { jobId, startedAt, delayMs: next } }, next);
  }

  async setManual(answerId: string, humanized: string): Promise<string> {
    const answer = await this.prisma.answer.findUnique({
      where: { id: answerId },
      select: { humanizeStatus: true, question: { select: { jobId: true, job: { select: { stage: true } } } } },
    });
    if (!answer) throw new NotFoundException("Answer not found");
    const jobId = answer.question.jobId;
    if (answer.question.job.stage !== "HUMANIZING") {
      throw new ConflictException("Humanized text can only be pasted while the job is humanizing");
    }
    const updated = await this.prisma.answer.updateMany({
      where: { id: answerId, humanizeStatus: { in: ["pending", "failed"] } },
      data: { humanized, humanizeStatus: "done", humanizeError: null },
    });
    if (updated.count === 0) throw new ConflictException("This answer is already humanized");

    await this.reportProgress(jobId);
    await this.completeIfDone(jobId);
    return jobId;
  }

  async completeIfDone(jobId: string): Promise<boolean> {
    const pending = await this.prisma.answer.count({ where: { question: { jobId }, humanizeStatus: "pending" } });
    if (pending > 0) return false;
    const moved = await this.state.transition(
      jobId,
      ["HUMANIZING"],
      "REVIEWING",
      "Checking humanized answers against the knowledge base",
    );
    if (moved) await this.queue.add({ name: "review", data: { jobId } });
    return true;
  }

  private pendingAnswers(jobId: string) {
    return this.prisma.answer.findMany({
      where: { question: { jobId }, humanizeStatus: "pending" },
      orderBy: { question: { order: "asc" } },
      select: { id: true, original: true, humanizeChunks: true },
    });
  }

  private async saveChunks(answerId: string, chunks: HumanizeChunk[]): Promise<void> {
    const failed = chunks.filter((c) => c.status === "failed");
    const finished = chunks.every((c) => c.status === "done" || c.status === "skipped");
    const taskIds = chunks.map((c) => c.taskId).filter((id): id is string => Boolean(id));

    await this.prisma.answer.updateMany({
      where: { id: answerId, humanizeStatus: "pending" },
      data: {
        humanizeChunks: chunks,
        humanizeTaskId: taskIds.length > 0 ? taskIds.join(",") : null,
        ...(failed.length > 0
          ? { humanizeStatus: "failed", humanizeError: failed.map((c) => c.error ?? "Unknown error").join("; ") }
          : finished
            ? {
                humanizeStatus: "done",
                humanizeError: null,
                humanized: chunks.map((c) => (c.status === "done" ? (c.result ?? c.text) : c.text)).join("\n\n"),
              }
            : {}),
      },
    });
  }

  private async reportProgress(jobId: string): Promise<void> {
    const counts = await this.prisma.answer.groupBy({
      by: ["humanizeStatus"],
      where: { question: { jobId } },
      _count: { _all: true },
    });
    const total = counts.reduce((sum, c) => sum + c._count._all, 0);
    const pending = counts.find((c) => c.humanizeStatus === "pending")?._count._all ?? 0;
    this.state.progress(jobId, "HUMANIZING", total - pending, total, `Humanized ${total - pending} of ${total}`);
  }
}
