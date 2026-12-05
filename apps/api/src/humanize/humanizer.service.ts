import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { HumanizerStatus } from "@study/shared";
import type { Env } from "../env.js";
import { CreditsService } from "./credits.service.js";
import type { ParaphraseProvider } from "./humanize.types.js";
import { ManualProvider } from "./manual.provider.js";
import { WalterWritesProvider } from "./walter.provider.js";

@Injectable()
export class HumanizerService {
  readonly provider: ParaphraseProvider;

  constructor(
    config: ConfigService<Env, true>,
    walter: WalterWritesProvider,
    manual: ManualProvider,
    private readonly credits: CreditsService,
  ) {
    this.provider = config.get("HUMANIZER_PROVIDER", { infer: true }) === "manual" ? manual : walter;
  }

  async status(): Promise<HumanizerStatus> {
    const credits = this.provider.kind === "walter" ? await this.credits.latest() : null;
    return {
      provider: this.provider.kind,
      configured: this.provider.configured,
      creditsRemaining: credits?.value ?? null,
      creditsUpdatedAt: credits?.updatedAt ?? null,
    };
  }
}
