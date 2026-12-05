import { Module } from "@nestjs/common";
import { KbOcrService } from "./kb-ocr.service.js";
import { KbController } from "./kb.controller.js";
import { KbService } from "./kb.service.js";

@Module({
  controllers: [KbController],
  providers: [KbService, KbOcrService],
  exports: [KbService, KbOcrService],
})
export class KbModule {}
