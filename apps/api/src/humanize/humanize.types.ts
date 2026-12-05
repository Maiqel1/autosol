import type { HumanizerProviderKind } from "@study/shared";
import { z } from "zod";

export const HumanizeChunk = z.object({
  text: z.string(),
  taskId: z.string().nullable(),
  status: z.enum(["pending", "done", "skipped", "failed"]),
  result: z.string().nullable(),
  error: z.string().nullable(),
});
export type HumanizeChunk = z.infer<typeof HumanizeChunk>;

export type PollResult = { status: "pending" } | { status: "done"; result: string } | { status: "failed"; error: string };

export interface ParaphraseProvider {
  readonly kind: HumanizerProviderKind;
  readonly configured: boolean;
  submit(text: string): Promise<{ taskId: string }>;
  poll(taskId: string): Promise<PollResult>;
}

export class HumanizeInputError extends Error {}
