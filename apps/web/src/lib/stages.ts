import type { JobStage } from "@study/shared";

export const STAGE_LABELS: Record<JobStage, string> = {
  UPLOADED: "Queued",
  EXTRACTING: "Reading questions",
  AWAITING_REVIEW: "Check questions",
  ANSWERING: "Answering",
  HUMANIZING: "Humanizing",
  REVIEWING: "Reviewing",
  DONE: "Done",
  FAILED: "Failed",
};

export const STEPS: { label: string; stages: JobStage[] }[] = [
  { label: "Extract", stages: ["UPLOADED", "EXTRACTING"] },
  { label: "Check questions", stages: ["AWAITING_REVIEW"] },
  { label: "Answer", stages: ["ANSWERING"] },
  { label: "Humanize", stages: ["HUMANIZING"] },
  { label: "Review", stages: ["REVIEWING"] },
  { label: "Done", stages: ["DONE"] },
];

export function stepIndex(stage: JobStage): number {
  return STEPS.findIndex((s) => s.stages.includes(stage));
}

export function stageTone(stage: JobStage): string {
  if (stage === "DONE") return "bg-green-100 text-green-800";
  if (stage === "FAILED") return "bg-red-100 text-red-800";
  if (stage === "AWAITING_REVIEW") return "bg-amber-100 text-amber-800";
  return "bg-blue-100 text-blue-800";
}
