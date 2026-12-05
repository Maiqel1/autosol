import { Module } from "@nestjs/common";
import { CreditsService } from "./credits.service.js";
import { HumanizeController } from "./humanize.controller.js";
import { HumanizerService } from "./humanizer.service.js";
import { ManualProvider } from "./manual.provider.js";
import { WalterWritesProvider } from "./walter.provider.js";

@Module({
  controllers: [HumanizeController],
  providers: [CreditsService, WalterWritesProvider, ManualProvider, HumanizerService],
  exports: [HumanizerService],
})
export class HumanizeModule {}
