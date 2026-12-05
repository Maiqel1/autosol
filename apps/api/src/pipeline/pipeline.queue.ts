import { Inject, Injectable, type OnModuleDestroy } from "@nestjs/common";
import { Queue } from "bullmq";
import type { Redis } from "ioredis";
import { REDIS } from "../redis/redis.module.js";
import { PIPELINE_QUEUE, type PipelineJob } from "./pipeline.types.js";

@Injectable()
export class PipelineQueue implements OnModuleDestroy {
  readonly queue: Queue;

  constructor(@Inject(REDIS) redis: Redis) {
    this.queue = new Queue(PIPELINE_QUEUE, {
      connection: redis,
      defaultJobOptions: { attempts: 1, removeOnComplete: 1000, removeOnFail: 5000 },
    });
  }

  async add(job: PipelineJob, delayMs = 0): Promise<void> {
    await this.queue.add(job.name, job.data, delayMs > 0 ? { delay: delayMs } : undefined);
  }

  async onModuleDestroy() {
    await this.queue.close();
  }
}
