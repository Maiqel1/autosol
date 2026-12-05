import { Controller, Get } from "@nestjs/common";
import type { HumanizerStatus } from "@study/shared";
import { HumanizerService } from "./humanizer.service.js";

@Controller("humanizer")
export class HumanizeController {
  constructor(private readonly humanizer: HumanizerService) {}

  @Get()
  status(): Promise<HumanizerStatus> {
    return this.humanizer.status();
  }
}
