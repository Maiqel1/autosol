import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  type MessageEvent,
  Param,
  Patch,
  Post,
  Sse,
} from "@nestjs/common";
import {
  CreateJobRequest,
  type JobDetail,
  type JobSummary,
  ManualHumanizedRequest,
  ReplaceQuestionsRequest,
  UploadRequest,
  type UploadResponse,
} from "@study/shared";
import type { Observable } from "rxjs";
import { JobsService } from "./jobs.service.js";

@Controller()
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  @Post("uploads")
  createUploads(@Body({ schema: UploadRequest }) body: UploadRequest): Promise<UploadResponse> {
    return this.jobs.createUploads(body);
  }

  @Post("jobs")
  create(@Body({ schema: CreateJobRequest }) body: CreateJobRequest): Promise<JobDetail> {
    return this.jobs.create(body);
  }

  @Get("jobs")
  list(): Promise<JobSummary[]> {
    return this.jobs.list();
  }

  @Get("jobs/:id")
  get(@Param("id") id: string): Promise<JobDetail> {
    return this.jobs.get(id);
  }

  @Sse("jobs/:id/events")
  events(@Param("id") id: string): Promise<Observable<MessageEvent>> {
    return this.jobs.events(id);
  }

  @Patch("jobs/:id/questions")
  replaceQuestions(
    @Param("id") id: string,
    @Body({ schema: ReplaceQuestionsRequest }) body: ReplaceQuestionsRequest,
  ): Promise<JobDetail> {
    return this.jobs.replaceQuestions(id, body);
  }

  @Post("jobs/:id/approve")
  @HttpCode(HttpStatus.OK)
  approve(@Param("id") id: string): Promise<JobDetail> {
    return this.jobs.approve(id);
  }

  @Post("jobs/:id/retry")
  @HttpCode(HttpStatus.OK)
  retry(@Param("id") id: string): Promise<JobDetail> {
    return this.jobs.retry(id);
  }

  @Patch("answers/:id/humanized")
  setHumanized(
    @Param("id") id: string,
    @Body({ schema: ManualHumanizedRequest }) body: ManualHumanizedRequest,
  ): Promise<JobDetail> {
    return this.jobs.setManualHumanized(id, body.humanized);
  }
}
