import { Injectable } from "@nestjs/common";
import type { ParaphraseProvider, PollResult } from "./humanize.types.js";

@Injectable()
export class ManualProvider implements ParaphraseProvider {
  readonly kind = "manual" as const;
  readonly configured = true;

  submit(): Promise<{ taskId: string }> {
    return Promise.resolve({ taskId: "manual" });
  }

  poll(): Promise<PollResult> {
    return Promise.resolve({ status: "pending" });
  }
}
