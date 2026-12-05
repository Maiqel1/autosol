import { Module } from "@nestjs/common";
import { HumanizeModule } from "../humanize/humanize.module.js";
import { PipelineModule } from "../pipeline/pipeline.module.js";
import { JobsController } from "./jobs.controller.js";
import { JobsService } from "./jobs.service.js";

@Module({
  imports: [PipelineModule, HumanizeModule],
  controllers: [JobsController],
  providers: [JobsService],
})
export class JobsModule {}
