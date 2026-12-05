import type Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AnswerOutput, ReviewOutput } from "@study/shared";
import type { z } from "zod";
import type { Env } from "../env.js";
import {
  callAnthropic,
  checkStop,
  createClient,
  FALLBACK_BETA,
  InvalidOutputError,
  requireClient,
  withOneRetry,
} from "./claude-common.js";
import { documentBlock, kbBlock } from "./kb-block.js";
import type {
  AnswerProvider,
  AnswerResult,
  KbDocumentText,
  LlmResult,
  ReviewInput,
  ReviewProvider,
  ReviewResult,
  TokenCounter,
} from "./llm.types.js";

const ANSWER_INSTRUCTIONS = `You answer study questions using ONLY the knowledge base above.
- Every claim must be supported by a verbatim quote from the knowledge base in kbQuotes.
- If the knowledge base does not contain the answer, set notInKb=true, give your best answer, and set confidence ≤ 0.3.
- For multiple-choice, state the chosen option first, then a brief justification.
- Write in clear prose paragraphs.`;

const REVIEW_INSTRUCTIONS = `You are a factual reviewer. The HUMANIZED text is a paraphrase of the ORIGINAL answer.
Compare them against the knowledge base. Find any factual drift introduced by the paraphrase:
changed numbers or units, flipped negations, swapped or wrong technical terms, dropped qualifiers,
changed MCQ choice, added claims not in the original.

Fix ONLY those errors with the smallest possible edits to the HUMANIZED text.
Do NOT rewrite for style, do NOT revert correct paraphrasing, do NOT restore the original wording
unless needed to fix a fact. If there is no drift, return the humanized text unchanged with an empty corrections list.

Each correction's "before" must be an exact substring of the HUMANIZED text, and "after" is what replaces it in "final".`;

@Injectable()
export class ClaudeProvider implements AnswerProvider, ReviewProvider, TokenCounter {
  private readonly logger = new Logger(ClaudeProvider.name);
  private readonly client: Anthropic | null;
  private readonly model: string;

  constructor(config: ConfigService<Env, true>) {
    this.client = createClient(config.get("ANTHROPIC_API_KEY", { infer: true }));
    this.model = config.get("ANTHROPIC_MODEL", { infer: true });
  }

  async countTokens(doc: KbDocumentText): Promise<number> {
    const client = requireClient(this.client);
    const result = await callAnthropic(() =>
      client.messages.countTokens({
        model: this.model,
        messages: [{ role: "user", content: documentBlock(doc) }],
      }),
    );
    return result.input_tokens;
  }

  answer(kb: KbDocumentText[], question: string): Promise<AnswerResult> {
    return this.structured(kb, ANSWER_INSTRUCTIONS, question, AnswerOutput);
  }

  review(kb: KbDocumentText[], input: ReviewInput): Promise<ReviewResult> {
    const content = [
      `<original>\n${input.original}\n</original>`,
      `<humanized>\n${input.humanized}\n</humanized>`,
      `<kb_quotes>\n${input.kbQuotes.map((q) => `<quote>${q}</quote>`).join("\n")}\n</kb_quotes>`,
      input.note ? `Note: ${input.note}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    return this.structured(kb, REVIEW_INSTRUCTIONS, content, ReviewOutput);
  }

  private structured<S extends z.ZodType>(
    kb: KbDocumentText[],
    instructions: string,
    userContent: string,
    schema: S,
  ): Promise<LlmResult<z.infer<S>>> {
    return withOneRetry(
      (feedback) =>
        this.structuredOnce(kb, instructions, feedback ? `${userContent}

${feedback}` : userContent, schema),
      (message) => this.logger.warn(`Output failed validation, retrying once: ${message}`),
    );
  }

  private async structuredOnce<S extends z.ZodType>(
    kb: KbDocumentText[],
    instructions: string,
    userContent: string,
    schema: S,
  ): Promise<LlmResult<z.infer<S>>> {
    const client = requireClient(this.client);
    const response = await callAnthropic(() =>
      client.beta.messages.parse({
        model: this.model,
        max_tokens: 16000,
        betas: [FALLBACK_BETA],
        fallbacks: "default",
        system: [
          { type: "text", text: kbBlock(kb), cache_control: { type: "ephemeral" } },
          { type: "text", text: instructions, cache_control: { type: "ephemeral" } },
        ],
        messages: [{ role: "user", content: userContent }],
        output_config: { format: betaZodOutputFormat(schema) },
      }),
    );

    checkStop(response);
    if (response.parsed_output === null || response.parsed_output === undefined) {
      throw new InvalidOutputError("no structured output returned");
    }

    return {
      output: response.parsed_output as z.infer<S>,
      model: response.model,
      usage: {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
        cacheReadTokens: response.usage.cache_read_input_tokens ?? 0,
        cacheCreationTokens: response.usage.cache_creation_input_tokens ?? 0,
      },
    };
  }
}
