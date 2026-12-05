import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type { MediaKind } from "@study/shared";
import type { Prisma } from "../../generated/prisma/client.js";
import { QUESTION_EXTRACTOR, type QuestionExtractor } from "../../llm/llm.types.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { StorageService } from "../../storage/storage.service.js";
import { JobStateService } from "../job-state.service.js";

function clip(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

@Injectable()
export class ExtractStage {
  private readonly logger = new Logger(ExtractStage.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly state: JobStateService,
    @Inject(QUESTION_EXTRACTOR) private readonly extractor: QuestionExtractor,
  ) {}

  async run(jobId: string): Promise<void> {
    const started = await this.state.transition(jobId, ["UPLOADED"], "EXTRACTING", "Reading questions from your media");
    if (!started) return;

    const media = await this.prisma.mediaItem.findMany({ where: { jobId }, orderBy: { order: "asc" } });
    const questions: Prisma.QuestionCreateManyInput[] = [];
    const dir = await mkdtemp(path.join(tmpdir(), "study-extract-"));

    try {
      for (const [index, item] of media.entries()) {
        this.state.progress(jobId, "EXTRACTING", index, media.length, `Reading ${item.filename}`);
        const filePath = path.join(dir, `${index}${path.extname(item.filename)}`);
        await this.storage.downloadToFile(item.s3Key, filePath);
        const result = await this.extractor.extract({
          kind: item.kind as MediaKind,
          mimeType: item.mimeType,
          filePath,
        });
        await rm(filePath, { force: true });
        this.logger.log({ msg: "questions extracted", jobId, media: item.filename, count: result.questions.length });

        for (const q of result.questions) {
          const text = clip(q.text.trim(), 5000);
          if (!text) continue;
          const options = (q.options ?? []).map((o) => clip(o.trim(), 1000)).filter(Boolean).slice(0, 26);
          const ref = q.sourceRef?.trim();
          questions.push({
            jobId,
            order: questions.length,
            text,
            sourceRef: clip(ref ? `${item.filename} · ${ref}` : item.filename, 200),
            ...(options.length > 0 ? { options } : {}),
          });
        }
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }

    await this.prisma.$transaction([
      this.prisma.question.deleteMany({ where: { jobId } }),
      this.prisma.question.createMany({ data: questions }),
    ]);

    const message =
      questions.length > 0
        ? `Found ${questions.length} question${questions.length === 1 ? "" : "s"}. Check them, then approve.`
        : "No questions were found. Add them by hand, then approve.";
    await this.state.transition(jobId, ["EXTRACTING"], "AWAITING_REVIEW", message);
  }
}
