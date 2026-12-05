import { Inject, Injectable, Logger } from "@nestjs/common";
import type { Redis } from "ioredis";
import { REDIS } from "../redis/redis.module.js";

const KEY = "humanizer:credits";

@Injectable()
export class CreditsService {
  private readonly logger = new Logger(CreditsService.name);

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async record(credits: number): Promise<void> {
    this.logger.log({ msg: "humanizer credits", creditsRemaining: credits });
    await this.redis.hset(KEY, { value: String(credits), updatedAt: new Date().toISOString() });
  }

  async latest(): Promise<{ value: number; updatedAt: string } | null> {
    const stored = await this.redis.hgetall(KEY);
    const value = Number(stored.value);
    if (stored.value === undefined || !Number.isFinite(value) || !stored.updatedAt) return null;
    return { value, updatedAt: stored.updatedAt };
  }
}
