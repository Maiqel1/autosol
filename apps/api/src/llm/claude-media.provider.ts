import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { BetaContentBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { BadGatewayException, Injectable, Logger, UnprocessableEntityException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ExtractedQuestions } from "@study/shared";
import type { PDFDocument } from "pdf-lib";
import { z } from "zod";
import type { Env } from "../env.js";
import { mapWithConcurrency } from "../pipeline/concurrency.js";
import {
  callAnthropic,
  checkStop,
  createClient,
  FALLBACK_BETA,
  InvalidOutputError,
  OutputFailedTwiceError,
  requireClient,
  withOneRetry,
} from "./claude-common.js";
import type { DocumentOcr, MediaInput, QuestionExtractor } from "./llm.types.js";
import { MediaPrepError, prepareImage, timestamp, videoFrames } from "./media-prep.js";
import { extractPages, loadPdf, pageRanges } from "./pdf-pages.js";

const EXTRACT_PROMPT = `Extract every question, task, or prompt that a student is expected to answer from the media above.
Include multiple-choice options exactly as shown. Transcribe text exactly; do not paraphrase or answer.
If nothing answerable is present, return an empty list.`;

const VIDEO_NOTE = `The images are frames from one video, in order, each labelled with its timestamp.
The same question often shows in several frames: list it once, from the frame where it is clearest, with that frame's timestamp (mm:ss) as its sourceRef.`;

const OCR_PROMPT = (pages: number) => `Transcribe all of the text in this PDF exactly as written. It has ${pages} page${pages === 1 ? "" : "s"}; return one entry in "pages" per page, in order.
- Keep headings, paragraphs, bullet lists and numbering.
- Write tables one row per line, with cells separated by " | ".
- Include text that appears inside diagrams and figures (labels, captions). Do not describe images.
- Do not summarize, translate, correct, or add anything. Use an empty string for a page with no text.`;

const EXTRACT_MAX_TOKENS = 16_000;
const OCR_MAX_TOKENS = 20_000;
const OCR_PAGES_PER_REQUEST = 5;
const OCR_MAX_REQUEST_BYTES = 20 * 1024 * 1024;
const OCR_CONCURRENCY = 4;

const OcrOutput = z.object({ pages: z.array(z.object({ text: z.string() })) });

type Effort = "low" | "medium" | "high";

function imageBlock(data: Buffer): BetaContentBlockParam {
  return { type: "image", source: { type: "base64", media_type: "image/jpeg", data: data.toString("base64") } };
}

@Injectable()
export class ClaudeMediaProvider implements QuestionExtractor, DocumentOcr {
  private readonly logger = new Logger(ClaudeMediaProvider.name);
  private readonly client: Anthropic | null;
  private readonly model: string;
  private readonly ocrModel: string;

  constructor(config: ConfigService<Env, true>) {
    this.client = createClient(config.get("ANTHROPIC_API_KEY", { infer: true }));
    this.model = config.get("ANTHROPIC_MODEL", { infer: true });
    this.ocrModel = config.get("ANTHROPIC_OCR_MODEL", { infer: true });
  }

  get configured(): boolean {
    return this.client !== null;
  }

  async extract(media: MediaInput): Promise<ExtractedQuestions> {
    const client = requireClient(this.client);
    const dir = await mkdtemp(path.join(tmpdir(), "study-media-"));
    try {
      const content: BetaContentBlockParam[] = [];
      let prompt = EXTRACT_PROMPT;
      if (media.kind === "image") {
        content.push(imageBlock(await prepareImage(media.filePath, media.mimeType, dir)));
      } else {
        const frames = await videoFrames(media.filePath, dir);
        for (const frame of frames) {
          content.push({ type: "text", text: `Frame at ${timestamp(frame.seconds)}:` }, imageBlock(frame.data));
        }
        prompt = `${EXTRACT_PROMPT}\n\n${VIDEO_NOTE}`;
        this.logger.log({ msg: "video frames", frames: frames.length });
      }
      return await this.structured(client, this.model, content, prompt, ExtractedQuestions, EXTRACT_MAX_TOKENS, "medium");
    } catch (err) {
      if (err instanceof MediaPrepError) throw new UnprocessableEntityException(err.message);
      throw err;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  async transcribePdf(pdf: Uint8Array, onProgress?: (done: number, total: number) => void): Promise<string> {
    const client = requireClient(this.client);
    const source = await loadPdf(pdf);
    const total = source.getPageCount();
    const ranges = pageRanges(total, OCR_PAGES_PER_REQUEST);
    const texts = new Array<string>(ranges.length).fill("");
    let pagesDone = 0;

    await mapWithConcurrency(ranges, OCR_CONCURRENCY, async (indices, index) => {
      texts[index] = await this.transcribePages(client, source, indices);
      pagesDone += indices.length;
      onProgress?.(pagesDone, total);
    });
    return texts.filter(Boolean).join("\n\n");
  }

  private async transcribePages(client: Anthropic, source: PDFDocument, indices: number[]): Promise<string> {
    const half = Math.ceil(indices.length / 2);
    const splitAndRetry = async () =>
      [
        await this.transcribePages(client, source, indices.slice(0, half)),
        await this.transcribePages(client, source, indices.slice(half)),
      ]
        .filter(Boolean)
        .join("\n\n");

    const bytes = await extractPages(source, indices);
    if (bytes.length > OCR_MAX_REQUEST_BYTES) {
      if (indices.length > 1) return splitAndRetry();
      throw new BadGatewayException(`Page ${(indices[0] ?? 0) + 1} is too large to send to Claude`);
    }

    try {
      const document: BetaContentBlockParam = {
        type: "document",
        source: { type: "base64", media_type: "application/pdf", data: Buffer.from(bytes).toString("base64") },
      };
      const output = await this.structured(
        client,
        this.ocrModel,
        [document],
        OCR_PROMPT(indices.length),
        OcrOutput,
        OCR_MAX_TOKENS,
        "low",
      );
      if (output.pages.length !== indices.length) {
        this.logger.warn({
          msg: "OCR page count mismatch",
          firstPage: (indices[0] ?? 0) + 1,
          expected: indices.length,
          got: output.pages.length,
        });
      }
      return output.pages
        .map((p) => p.text.trim())
        .filter(Boolean)
        .join("\n\n");
    } catch (err) {
      if (err instanceof OutputFailedTwiceError && indices.length > 1) return splitAndRetry();
      throw err;
    }
  }

  private structured<S extends z.ZodType>(
    client: Anthropic,
    model: string,
    media: BetaContentBlockParam[],
    prompt: string,
    schema: S,
    maxTokens: number,
    effort: Effort,
  ): Promise<z.infer<S>> {
    return withOneRetry(
      async (feedback) => {
        const response = await callAnthropic(() =>
          client.beta.messages.parse({
            model,
            max_tokens: maxTokens,
            betas: [FALLBACK_BETA],
            fallbacks: "default",
            messages: [
              {
                role: "user",
                content: [...media, { type: "text", text: feedback ? `${prompt}\n\n${feedback}` : prompt }],
              },
            ],
            output_config: { format: betaZodOutputFormat(schema), effort },
          }),
        );
        checkStop(response);
        if (response.parsed_output === null || response.parsed_output === undefined) {
          throw new InvalidOutputError("no structured output returned");
        }
        return response.parsed_output as z.infer<S>;
      },
      (message) => this.logger.warn(`Output failed validation, retrying once: ${message}`),
    );
  }
}
