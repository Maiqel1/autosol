import { Injectable, Logger } from "@nestjs/common";
import type { JobStage } from "@study/shared";
import { PrismaService } from "../prisma/prisma.service.js";
import { JobEventsService } from "./job-events.service.js";

@Injectable()
export class JobStateService {
  private readonly logger = new Logger(JobStateService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: JobEventsService,
  ) {}

  async transition(jobId: string, from: JobStage[], to: JobStage, message: string): Promise<boolean> {
    const result = await this.prisma.job.updateMany({
      where: { id: jobId, stage: { in: from } },
      data: { stage: to, error: null, failedStage: null },
    });
    if (result.count === 0) return false;
    this.logger.log({ msg: "stage changed", jobId, from, to });
    this.events.emit(jobId, { stage: to, progress: null, message });
    return true;
  }

  async fail(jobId: string, stage: JobStage, error: string): Promise<void> {
    await this.prisma.job.update({
      where: { id: jobId },
      data: { stage: "FAILED", failedStage: stage, error },
    });
    this.logger.warn({ msg: "job failed", jobId, stage, error });
    this.events.emit(jobId, { stage: "FAILED", progress: null, message: error });
  }

  progress(jobId: string, stage: JobStage, done: number, total: number, message: string): void {
    this.events.emit(jobId, { stage, progress: total > 0 ? done / total : null, message });
  }

  async currentStage(jobId: string): Promise<JobStage | null> {
    const job = await this.prisma.job.findUnique({ where: { id: jobId }, select: { stage: true } });
    return job?.stage ?? null;
  }
}
