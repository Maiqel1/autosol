import { Inject, Injectable, Logger } from "@nestjs/common";
import type { Correction } from "@study/shared";
import { z } from "zod";
import { normalizeForMatch } from "../../answer/quotes.js";
import { KbService } from "../../kb/kb.service.js";
import { type KbDocumentText, REVIEW_PROVIDER, type ReviewProvider } from "../../llm/llm.types.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { mapAfterFirst } from "../concurrency.js";
import { JobStateService } from "../job-state.service.js";

const CONCURRENCY = 3;

function invalidCorrections(corrections: Correction[], humanized: string): Correction[] {
  const haystack = normalizeForMatch(humanized);
  return corrections.filter((c) => {
    const needle = normalizeForMatch(c.before);
    return needle.length === 0 || !haystack.includes(needle);
  });
}

@Injectable()
export class ReviewStage {
  private readonly logger = new Logger(ReviewStage.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly kb: KbService,
    private readonly state: JobStateService,
    @Inject(REVIEW_PROVIDER) private readonly reviewer: ReviewProvider,
  ) {}

  async run(jobId: string): Promise<void> {
    if ((await this.state.currentStage(jobId)) !== "REVIEWING") return;

    const job = await this.prisma.job.findUniqueOrThrow({ where: { id: jobId }, select: { kbId: true } });
    const answers = await this.prisma.answer.findMany({
      where: { question: { jobId }, final: null },
      orderBy: { question: { order: "asc" } },
      select: { id: true, original: true, humanized: true, humanizeStatus: true, kbQuotes: true },
    });
    const total = await this.prisma.answer.count({ where: { question: { jobId } } });
    let done = total - answers.length;

    const reviewable = (a: (typeof answers)[number]) => a.humanizeStatus === "done" && !!a.humanized;
    const documents = answers.some(reviewable) ? await this.kb.documentTexts(job.kbId) : [];

    await mapAfterFirst(
      answers,
      CONCURRENCY,
      async (answer) => {
        if (answer.humanizeStatus === "done" && answer.humanized) {
          const kbQuotes = z.array(z.string()).catch([]).parse(answer.kbQuotes);
          const { final, corrections } = await this.review(documents, answer.original, answer.humanized, kbQuotes);
          await this.prisma.answer.update({ where: { id: answer.id }, data: { final, corrections } });
        } else {
          await this.prisma.answer.update({ where: { id: answer.id }, data: { final: answer.original, corrections: [] } });
        }
        done++;
        this.state.progress(jobId, "REVIEWING", done, total, `Reviewed ${done} of ${total}`);
      },
      reviewable,
    );

    await this.state.transition(jobId, ["REVIEWING"], "DONE", "All answers are ready");
  }

  private async review(
    documents: KbDocumentText[],
    original: string,
    humanized: string,
    kbQuotes: string[],
  ): Promise<{ final: string; corrections: Correction[] }> {
    const first = await this.reviewer.review(documents, { original, humanized, kbQuotes });
    const invalid = invalidCorrections(first.output.corrections, humanized);
    if (invalid.length === 0) return first.output;

    const note = [
      "In your previous attempt these corrections had a `before` that is not an exact substring of HUMANIZED:",
      ...invalid.map((c) => `- ${JSON.stringify(c.before)}`),
      "Copy `before` text exactly from HUMANIZED.",
    ].join("\n");
    const second = await this.reviewer.review(documents, { original, humanized, kbQuotes, note });
    const stillInvalid = invalidCorrections(second.output.corrections, humanized);
    if (stillInvalid.length > 0) {
      this.logger.warn({ msg: "dropped corrections not found in humanized text", count: stillInvalid.length });
    }
    return {
      final: second.output.final,
      corrections: second.output.corrections.filter((c) => !stillInvalid.includes(c)),
    };
  }
}
