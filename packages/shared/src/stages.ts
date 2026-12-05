export const JOB_STAGES = [
  "UPLOADED",
  "EXTRACTING",
  "AWAITING_REVIEW",
  "ANSWERING",
  "HUMANIZING",
  "REVIEWING",
  "DONE",
  "FAILED",
] as const;

export type JobStage = (typeof JOB_STAGES)[number];

export const HUMANIZE_STATUSES = ["pending", "done", "skipped", "failed"] as const;

export type HumanizeStatus = (typeof HUMANIZE_STATUSES)[number];
