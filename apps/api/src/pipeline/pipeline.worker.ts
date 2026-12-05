import {
  HttpException,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from "@nestjs/common";
import type { JobStage } from "@study/shared";
import { type Job, Worker } from "bullmq";
import type { Redis } from "ioredis";
import { KbOcrService } from "../kb/kb-ocr.service.js";
import { REDIS } from "../redis/redis.module.js";
import { JobStateService } from "./job-state.service.js";
import { PIPELINE_QUEUE, type HumanizePollData, type PipelineJobName, type StageJobData } from "./pipeline.types.js";
import { AnswerStage } from "./stages/answer.stage.js";
import { ExtractStage } from "./stages/extract.stage.js";
import { HumanizeStage } from "./stages/humanize.stage.js";
import { ReviewStage } from "./stages/review.stage.js";

const WORKER_CONCURRENCY = 4;

const STAGE_OF: Record<Exclude<PipelineJobName, "kb-ocr">, JobStage> = {
  extract: "EXTRACTING",
  answer: "ANSWERING",
  humanize: "HUMANIZING",
  "humanize-poll": "HUMANIZING",
  review: "REVIEWING",
};

function describeError(err: unknown): string {
  if (err instanceof HttpException) {
    const response = err.getResponse();
    if (typeof response === "object" && response !== null && "message" in response) {
      const message = (response as { message: unknown }).message;
      if (Array.isArray(message)) return message.join("; ");
      if (typeof message === "string") return message;
    }
  }
  return err instanceof Error ? err.message : String(err);
}

@Injectable()
export class PipelineWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PipelineWorker.name);
  private worker: Worker | null = null;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly state: JobStateService,
    private readonly extract: ExtractStage,
    private readonly answer: AnswerStage,
    private readonly humanize: HumanizeStage,
    private readonly review: ReviewStage,
    private readonly kbOcr: KbOcrService,
  ) {}

  onApplicationBootstrap() {
    this.worker = new Worker(PIPELINE_QUEUE, (job) => this.process(job), {
      connection: this.redis,
      concurrency: WORKER_CONCURRENCY,
    });
    this.worker.on("error", (err) => this.logger.error({ msg: "worker error", error: err.message }));
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }

  private async process(job: Job): Promise<void> {
    const name = job.name as PipelineJobName;
    if (name === "kb-ocr") {
      await this.kbOcr.run((job.data as { documentId: string }).documentId);
      return;
    }

    const stage = STAGE_OF[name];
    if (!stage) {
      this.logger.warn({ msg: "unknown pipeline job", name });
      return;
    }
    const { jobId } = job.data as StageJobData;
    const started = Date.now();

    try {
      switch (name) {
        case "extract":
          await this.extract.run(jobId);
          break;
        case "answer":
          await this.answer.run(jobId);
          break;
        case "humanize":
          await this.humanize.run(jobId);
          break;
        case "humanize-poll":
          await this.humanize.poll(job.data as HumanizePollData);
          break;
        case "review":
          await this.review.run(jobId);
          break;
      }
      if (name !== "humanize-poll") this.logger.log({ msg: "stage step finished", jobId, step: name, ms: Date.now() - started });
    } catch (err) {
      const message = describeError(err);
      this.logger.error({ msg: "stage step failed", jobId, step: name, error: message });
      await this.state.fail(jobId, stage, message).catch((failErr: unknown) =>
        this.logger.error({ msg: "could not mark job failed", jobId, error: describeError(failErr) }),
      );
      throw err;
    }
  }
}
