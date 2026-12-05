export const PIPELINE_QUEUE = "pipeline";

export interface StageJobData {
  jobId: string;
}

export interface HumanizePollData {
  jobId: string;
  startedAt: number;
  delayMs: number;
}

export type PipelineJob =
  | { name: "extract"; data: StageJobData }
  | { name: "answer"; data: StageJobData }
  | { name: "humanize"; data: StageJobData }
  | { name: "humanize-poll"; data: HumanizePollData }
  | { name: "review"; data: StageJobData }
  | { name: "kb-ocr"; data: { documentId: string } };

export type PipelineJobName = PipelineJob["name"];
export type StageStep = "extract" | "answer" | "humanize" | "review";
