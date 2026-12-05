import { randomUUID } from "node:crypto";
import path from "node:path";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  type MessageEvent,
  NotFoundException,
} from "@nestjs/common";
import {
  Correction,
  type CreateJobRequest,
  HUMANIZE_STATUSES,
  type JobDetail,
  type JobEvent,
  type JobStage,
  type JobSummary,
  MEDIA_KINDS,
  type ReplaceQuestionsRequest,
  type UploadRequest,
  type UploadResponse,
} from "@study/shared";
import { interval, map, merge, type Observable, of } from "rxjs";
import { z } from "zod";
import { HumanizerService } from "../humanize/humanizer.service.js";
import { JobEventsService } from "../pipeline/job-events.service.js";
import { JobStateService } from "../pipeline/job-state.service.js";
import { PipelineQueue } from "../pipeline/pipeline.queue.js";
import type { StageStep } from "../pipeline/pipeline.types.js";
import { HumanizeStage } from "../pipeline/stages/humanize.stage.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { StorageService } from "../storage/storage.service.js";
import { MediaValidationError, SNIFF_BYTES, type ValidatedMedia, validateMedia } from "./media-validation.js";

const HISTORY_LIMIT = 50;
const HEARTBEAT_MS = 25_000;

const RETRY_PLAN: Partial<Record<JobStage, { stage: JobStage; step: StageStep }>> = {
  EXTRACTING: { stage: "UPLOADED", step: "extract" },
  ANSWERING: { stage: "ANSWERING", step: "answer" },
  HUMANIZING: { stage: "HUMANIZING", step: "humanize" },
  REVIEWING: { stage: "REVIEWING", step: "review" },
};

const StringList = z.array(z.string()).catch([]);
const OptionalStringList = z.array(z.string()).nullable().catch(null);
const CorrectionList = z.array(Correction).nullable().catch(null);
const HumanizeStatusValue = z.enum(HUMANIZE_STATUSES).catch("pending");
const MediaKindValue = z.enum(MEDIA_KINDS).catch("image");

const summaryInclude = {
  kb: { select: { name: true } },
  _count: { select: { media: true, questions: true } },
} as const;

function toSummary(job: {
  id: string;
  kbId: string;
  stage: JobStage;
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
  kb: { name: string };
  _count: { media: number; questions: number };
}): JobSummary {
  return {
    id: job.id,
    kbId: job.kbId,
    kbName: job.kb.name,
    stage: job.stage,
    error: job.error,
    mediaCount: job._count.media,
    questionCount: job._count.questions,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
  };
}

const UPLOAD_PREFIX = "jobs/";
const UPLOAD_KEY = /^jobs\/[0-9a-f-]{36}\/\d{1,2}(\.[a-z0-9]{1,8})?$/;

function isUploadKey(key: string): boolean {
  return UPLOAD_KEY.test(key);
}

function safeExtension(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  return /^\.[a-z0-9]{1,8}$/.test(ext) ? ext : "";
}

@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly queue: PipelineQueue,
    private readonly state: JobStateService,
    private readonly jobEvents: JobEventsService,
    private readonly humanizer: HumanizerService,
    private readonly humanizeStage: HumanizeStage,
  ) {}

  async createUploads(request: UploadRequest): Promise<UploadResponse> {
    const prefix = `${UPLOAD_PREFIX}${randomUUID()}`;
    const uploads = await Promise.all(
      request.files.map(async (file, index) => {
        const key = `${prefix}/${index}${safeExtension(file.name)}`;
        return { key, url: await this.storage.uploadUrl(key, file.size) };
      }),
    );
    return { uploads };
  }

  async create(request: CreateJobRequest): Promise<JobDetail> {
    const { kbId, files } = request;
    const keys = files.map((file) => file.key);
    const discard = () => Promise.allSettled(keys.filter(isUploadKey).map((key) => this.storage.delete(key)));

    const kb = await this.prisma.knowledgeBase.findUnique({
      where: { id: kbId },
      select: { _count: { select: { documents: { where: { status: { in: ["ready", "processing"] } } } } } },
    });
    if (!kb) throw new NotFoundException("Knowledge base not found");
    if (kb._count.documents === 0) {
      throw new BadRequestException("Add at least one document to the knowledge base first");
    }
    if (!keys.every(isUploadKey) || new Set(keys).size !== keys.length) {
      throw new BadRequestException("Unknown upload");
    }
    if ((await this.prisma.mediaItem.count({ where: { s3Key: { in: keys } } })) > 0) {
      throw new BadRequestException("These files already belong to a job");
    }

    const validated: (ValidatedMedia & { key: string; name: string; size: number })[] = [];
    const errors: string[] = [];
    for (const file of files) {
      const size = await this.storage.size(file.key);
      if (size === null) {
        errors.push(`${file.name}: the upload did not finish`);
        continue;
      }
      try {
        const head = await this.storage.readStart(file.key, SNIFF_BYTES);
        validated.push({ key: file.key, name: file.name, size, ...(await validateMedia(head, file.name, size)) });
      } catch (err) {
        if (!(err instanceof MediaValidationError)) throw err;
        errors.push(err.message);
      }
    }
    if (errors.length > 0) {
      await discard();
      throw new BadRequestException(errors);
    }

    const job = await this.prisma.job.create({
      data: {
        kbId,
        media: {
          create: validated.map((item, index) => ({
            order: index,
            filename: item.name.slice(0, 255),
            kind: item.kind,
            mimeType: item.mimeType,
            sizeBytes: item.size,
            s3Key: item.key,
          })),
        },
      },
    });

    this.logger.log({ msg: "job created", jobId: job.id, kbId, files: files.length });
    await this.enqueue(job.id, "extract", "EXTRACTING");
    return this.get(job.id);
  }

  async list(): Promise<JobSummary[]> {
    const jobs = await this.prisma.job.findMany({
      orderBy: { createdAt: "desc" },
      take: HISTORY_LIMIT,
      include: summaryInclude,
    });
    return jobs.map(toSummary);
  }

  async get(id: string): Promise<JobDetail> {
    const job = await this.prisma.job.findUnique({
      where: { id },
      include: {
        ...summaryInclude,
        media: { orderBy: { order: "asc" } },
        questions: { orderBy: { order: "asc" }, include: { answer: true } },
      },
    });
    if (!job) throw new NotFoundException("Job not found");

    return {
      ...toSummary(job),
      failedStage: job.failedStage,
      humanizer: this.humanizer.provider.kind,
      media: job.media.map((m) => ({
        id: m.id,
        order: m.order,
        filename: m.filename,
        kind: MediaKindValue.parse(m.kind),
        mimeType: m.mimeType,
        sizeBytes: m.sizeBytes,
      })),
      questions: job.questions.map((q) => ({
        id: q.id,
        order: q.order,
        text: q.text,
        options: OptionalStringList.parse(q.options ?? null),
        sourceRef: q.sourceRef,
        answer: q.answer
          ? {
              id: q.answer.id,
              original: q.answer.original,
              kbQuotes: StringList.parse(q.answer.kbQuotes),
              confidence: q.answer.confidence,
              notInKb: q.answer.notInKb,
              humanized: q.answer.humanized,
              humanizeStatus: HumanizeStatusValue.parse(q.answer.humanizeStatus),
              humanizeError: q.answer.humanizeError,
              final: q.answer.final,
              corrections: CorrectionList.parse(q.answer.corrections ?? null),
            }
          : null,
      })),
    };
  }

  async events(id: string): Promise<Observable<MessageEvent>> {
    const job = await this.prisma.job.findUnique({ where: { id }, select: { stage: true, error: true } });
    if (!job) throw new NotFoundException("Job not found");
    const current: JobEvent = {
      stage: job.stage,
      progress: null,
      message: job.stage === "FAILED" ? (job.error ?? "The job failed") : "Connected",
    };
    return merge(
      this.jobEvents.stream(id).pipe(map((event): MessageEvent => ({ data: event }))),
      of<MessageEvent>({ data: current }),
      interval(HEARTBEAT_MS).pipe(map((): MessageEvent => ({ comment: "keep-alive" }))),
    );
  }

  async replaceQuestions(id: string, body: ReplaceQuestionsRequest): Promise<JobDetail> {
    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.job.updateMany({
        where: { id, stage: "AWAITING_REVIEW" },
        data: { updatedAt: new Date() },
      });
      if (locked.count === 0) {
        const exists = await tx.job.count({ where: { id } });
        throw exists > 0
          ? new ConflictException("Questions can only be edited while the job is waiting for review")
          : new NotFoundException("Job not found");
      }
      await tx.question.deleteMany({ where: { jobId: id } });
      await tx.question.createMany({
        data: body.questions.map((q, index) => ({
          jobId: id,
          order: index,
          text: q.text,
          sourceRef: q.sourceRef ? q.sourceRef : null,
          ...(q.options && q.options.length > 0 ? { options: q.options } : {}),
        })),
      });
    });
    return this.get(id);
  }

  async approve(id: string): Promise<JobDetail> {
    const job = await this.prisma.job.findUnique({
      where: { id },
      select: { stage: true, kbId: true, _count: { select: { questions: true } } },
    });
    if (!job) throw new NotFoundException("Job not found");
    if (job._count.questions === 0) throw new BadRequestException("Add at least one question before approving");
    const docs = await this.prisma.kbDocument.groupBy({
      by: ["status"],
      where: { kbId: job.kbId },
      _count: { _all: true },
    });
    if (docs.some((d) => d.status === "processing")) {
      throw new ConflictException("A knowledge-base document is still being read. Approve once it shows as ready.");
    }
    if (!docs.some((d) => d.status === "ready")) {
      throw new BadRequestException("The knowledge base has no readable documents");
    }

    const moved = await this.state.transition(id, ["AWAITING_REVIEW"], "ANSWERING", "Answering from the knowledge base");
    if (!moved) throw new ConflictException("This job is not waiting for review");
    await this.enqueue(id, "answer", "ANSWERING");
    return this.get(id);
  }

  async retry(id: string): Promise<JobDetail> {
    const job = await this.prisma.job.findUnique({ where: { id }, select: { stage: true, failedStage: true } });
    if (!job) throw new NotFoundException("Job not found");
    const plan = job.failedStage ? RETRY_PLAN[job.failedStage] : undefined;
    if (job.stage !== "FAILED" || !job.failedStage || !plan) {
      throw new ConflictException("Only failed jobs can be retried");
    }

    const moved = await this.state.transition(id, ["FAILED"], plan.stage, "Retrying");
    if (!moved) throw new ConflictException("Only failed jobs can be retried");
    await this.enqueue(id, plan.step, job.failedStage);
    return this.get(id);
  }

  async setManualHumanized(answerId: string, humanized: string): Promise<JobDetail> {
    const jobId = await this.humanizeStage.setManual(answerId, humanized);
    return this.get(jobId);
  }

  private async enqueue(
    jobId: string,
    step: StageStep,
    stage: JobStage,
  ): Promise<void> {
    try {
      await this.queue.add({ name: step, data: { jobId } });
    } catch (err) {
      await this.state.fail(jobId, stage, `Could not queue the ${step} step: ${String(err)}`);
    }
  }
}
