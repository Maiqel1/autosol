import { Inject, Injectable, Logger } from "@nestjs/common";
import { verifyQuotes } from "../../answer/quotes.js";
import { KbService } from "../../kb/kb.service.js";
import { ANSWER_PROVIDER, type AnswerProvider } from "../../llm/llm.types.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { mapAfterFirst } from "../concurrency.js";
import { JobStateService } from "../job-state.service.js";
import { PipelineQueue } from "../pipeline.queue.js";

const CONCURRENCY = 3;

export function formatQuestion(text: string, options: unknown): string {
  if (!Array.isArray(options) || options.length === 0) return text;
  const lines = options.map((o, i) => `${String.fromCharCode(65 + i)}. ${String(o)}`);
  return `${text}\n\nOptions:\n${lines.join("\n")}`;
}

@Injectable()
export class AnswerStage {
  private readonly logger = new Logger(AnswerStage.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly kb: KbService,
    private readonly state: JobStateService,
    private readonly queue: PipelineQueue,
    @Inject(ANSWER_PROVIDER) private readonly answerer: AnswerProvider,
  ) {}

  async run(jobId: string): Promise<void> {
    if ((await this.state.currentStage(jobId)) !== "ANSWERING") return;

    const job = await this.prisma.job.findUniqueOrThrow({ where: { id: jobId }, select: { kbId: true } });
    const documents = await this.kb.documentTexts(job.kbId);
    if (documents.length === 0) {
      throw new Error("The knowledge base has no documents. Add some, then retry.");
    }
    const texts = documents.map((d) => d.text);

    const questions = await this.prisma.question.findMany({
      where: { jobId },
      orderBy: { order: "asc" },
      select: { id: true, text: true, options: true, answer: { select: { id: true } } },
    });
    const pending = questions.filter((q) => !q.answer);
    let done = questions.length - pending.length;
    this.state.progress(jobId, "ANSWERING", done, questions.length, "Answering from the knowledge base");

    await mapAfterFirst(pending, CONCURRENCY, async (question) => {
      const result = await this.answerer.answer(documents, formatQuestion(question.text, question.options));
      const { output, dropped } = verifyQuotes(result.output, texts);
      if (dropped.length > 0) {
        this.logger.warn({ msg: "dropped unverified quotes", jobId, questionId: question.id, dropped: dropped.length });
      }
      await this.prisma.answer.createMany({
        data: [
          {
            questionId: question.id,
            original: output.answer,
            kbQuotes: output.kbQuotes,
            confidence: output.confidence,
            notInKb: output.notInKb,
          },
        ],
        skipDuplicates: true,
      });
      done++;
      this.state.progress(jobId, "ANSWERING", done, questions.length, `Answered ${done} of ${questions.length}`);
    });

    if (await this.state.transition(jobId, ["ANSWERING"], "HUMANIZING", "Humanizing answers")) {
      await this.queue.add({ name: "humanize", data: { jobId } });
    }
  }
}
