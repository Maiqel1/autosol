import { Module } from "@nestjs/common";
import { KbModule } from "../kb/kb.module.js";
import { AnswerController } from "./answer.controller.js";
import { AnswerService } from "./answer.service.js";

@Module({
  imports: [KbModule],
  controllers: [AnswerController],
  providers: [AnswerService],
})
export class AnswerModule {}
