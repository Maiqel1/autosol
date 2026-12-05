import { Module } from "@nestjs/common";
import { HumanizeModule } from "../humanize/humanize.module.js";
import { KbModule } from "../kb/kb.module.js";
import { JobEventsService } from "./job-events.service.js";
import { JobStateService } from "./job-state.service.js";
import { PipelineWorker } from "./pipeline.worker.js";
import { AnswerStage } from "./stages/answer.stage.js";
import { ExtractStage } from "./stages/extract.stage.js";
import { HumanizeStage } from "./stages/humanize.stage.js";
import { ReviewStage } from "./stages/review.stage.js";

@Module({
  imports: [KbModule, HumanizeModule],
  providers: [
    JobEventsService,
    JobStateService,
    ExtractStage,
    AnswerStage,
    HumanizeStage,
    ReviewStage,
    PipelineWorker,
  ],
  exports: [JobEventsService, JobStateService, HumanizeStage],
})
export class PipelineModule {}
