import { fileURLToPath } from "node:url";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { AnswerModule } from "./answer/answer.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { Env } from "./env.js";
import { HealthController } from "./health/health.controller.js";
import { HumanizeModule } from "./humanize/humanize.module.js";
import { JobsModule } from "./jobs/jobs.module.js";
import { KbModule } from "./kb/kb.module.js";
import { LlmModule } from "./llm/llm.module.js";
import { PipelineModule } from "./pipeline/pipeline.module.js";
import { QueueModule } from "./pipeline/queue.module.js";
import { PrismaModule } from "./prisma/prisma.module.js";
import { RedisModule } from "./redis/redis.module.js";
import { StorageModule } from "./storage/storage.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: fileURLToPath(new URL("../../../.env", import.meta.url)),
      validationSchema: Env,
    }),
    PrismaModule,
    RedisModule,
    QueueModule,
    AuthModule,
    StorageModule,
    LlmModule,
    KbModule,
    AnswerModule,
    HumanizeModule,
    PipelineModule,
    JobsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
