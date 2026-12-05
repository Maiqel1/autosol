import { z } from "zod";
import { HUMANIZE_STATUSES, JOB_STAGES } from "./stages.js";

export const MEDIA_KINDS = ["image", "video"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export const HUMANIZER_PROVIDERS = ["walter", "manual"] as const;
export type HumanizerProviderKind = (typeof HUMANIZER_PROVIDERS)[number];

export const QuestionInput = z.object({
  text: z.string().trim().min(1).max(5000),
  options: z.array(z.string().trim().min(1).max(1000)).max(26).optional(),
  sourceRef: z.string().trim().max(200).optional(),
});
export type QuestionInput = z.infer<typeof QuestionInput>;

export const ReplaceQuestionsRequest = z.object({
  questions: z.array(QuestionInput).max(500),
});
export type ReplaceQuestionsRequest = z.infer<typeof ReplaceQuestionsRequest>;

export const MAX_FILES_PER_JOB = 20;
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 500 * 1024 * 1024;

export const UploadRequest = z.object({
  files: z
    .array(
      z.object({
        name: z.string().min(1).max(255),
        size: z.number().int().positive().max(MAX_VIDEO_BYTES),
      }),
    )
    .min(1)
    .max(MAX_FILES_PER_JOB),
});
export type UploadRequest = z.infer<typeof UploadRequest>;

export const UploadTicket = z.object({
  key: z.string(),
  url: z.string(),
});
export type UploadTicket = z.infer<typeof UploadTicket>;

export const UploadResponse = z.object({
  uploads: z.array(UploadTicket),
});
export type UploadResponse = z.infer<typeof UploadResponse>;

export const CreateJobRequest = z.object({
  kbId: z.string().min(1),
  files: z
    .array(
      z.object({
        key: z.string().min(1).max(200),
        name: z.string().min(1).max(255),
      }),
    )
    .min(1)
    .max(MAX_FILES_PER_JOB),
});
export type CreateJobRequest = z.infer<typeof CreateJobRequest>;

export const Correction = z.object({
  before: z.string(),
  after: z.string(),
  reason: z.string(),
});
export type Correction = z.infer<typeof Correction>;

export const AnswerInfo = z.object({
  id: z.string(),
  original: z.string(),
  kbQuotes: z.array(z.string()),
  confidence: z.number(),
  notInKb: z.boolean(),
  humanized: z.string().nullable(),
  humanizeStatus: z.enum(HUMANIZE_STATUSES),
  humanizeError: z.string().nullable(),
  final: z.string().nullable(),
  corrections: z.array(Correction).nullable(),
});
export type AnswerInfo = z.infer<typeof AnswerInfo>;

export const QuestionInfo = z.object({
  id: z.string(),
  order: z.number().int(),
  text: z.string(),
  options: z.array(z.string()).nullable(),
  sourceRef: z.string().nullable(),
  answer: AnswerInfo.nullable(),
});
export type QuestionInfo = z.infer<typeof QuestionInfo>;

export const MediaInfo = z.object({
  id: z.string(),
  order: z.number().int(),
  filename: z.string(),
  kind: z.enum(MEDIA_KINDS),
  mimeType: z.string(),
  sizeBytes: z.number().int(),
});
export type MediaInfo = z.infer<typeof MediaInfo>;

export const JobSummary = z.object({
  id: z.string(),
  kbId: z.string(),
  kbName: z.string(),
  stage: z.enum(JOB_STAGES),
  error: z.string().nullable(),
  mediaCount: z.number().int(),
  questionCount: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type JobSummary = z.infer<typeof JobSummary>;

export const JobDetail = JobSummary.extend({
  failedStage: z.enum(JOB_STAGES).nullable(),
  humanizer: z.enum(HUMANIZER_PROVIDERS),
  media: z.array(MediaInfo),
  questions: z.array(QuestionInfo),
});
export type JobDetail = z.infer<typeof JobDetail>;

export const JobEvent = z.object({
  stage: z.enum(JOB_STAGES),
  progress: z.number().min(0).max(1).nullable(),
  message: z.string(),
});
export type JobEvent = z.infer<typeof JobEvent>;

export const ManualHumanizedRequest = z.object({
  humanized: z.string().trim().min(1).max(200_000),
});
export type ManualHumanizedRequest = z.infer<typeof ManualHumanizedRequest>;

export const HumanizerStatus = z.object({
  provider: z.enum(HUMANIZER_PROVIDERS),
  configured: z.boolean(),
  creditsRemaining: z.number().nullable(),
  creditsUpdatedAt: z.string().nullable(),
});
export type HumanizerStatus = z.infer<typeof HumanizerStatus>;
