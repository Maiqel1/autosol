import { z } from "zod";
import { AnswerOutput } from "./schemas.js";

export const CreateKbRequest = z.object({
  name: z.string().trim().min(1).max(200),
});
export type CreateKbRequest = z.infer<typeof CreateKbRequest>;

export const KB_DOCUMENT_STATUSES = ["processing", "ready", "failed"] as const;
export type KbDocumentStatus = (typeof KB_DOCUMENT_STATUSES)[number];

export const KbDocumentInfo = z.object({
  id: z.string(),
  filename: z.string(),
  mimeType: z.string(),
  tokenCount: z.number().int(),
  status: z.enum(KB_DOCUMENT_STATUSES),
  error: z.string().nullable(),
  createdAt: z.string(),
});
export type KbDocumentInfo = z.infer<typeof KbDocumentInfo>;

export const KbSummary = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  documentCount: z.number().int(),
  totalTokens: z.number().int(),
});
export type KbSummary = z.infer<typeof KbSummary>;

export const KbDetail = KbSummary.extend({
  maxTokens: z.number().int(),
  documents: z.array(KbDocumentInfo),
});
export type KbDetail = z.infer<typeof KbDetail>;

export const UploadDocumentResponse = z.object({
  document: KbDocumentInfo,
  totalTokens: z.number().int(),
  maxTokens: z.number().int(),
  warning: z.string().nullable(),
});
export type UploadDocumentResponse = z.infer<typeof UploadDocumentResponse>;

export const AskRequest = z.object({
  question: z.string().trim().min(1).max(10_000),
});
export type AskRequest = z.infer<typeof AskRequest>;

export const LlmUsage = z.object({
  inputTokens: z.number().int(),
  outputTokens: z.number().int(),
  cacheReadTokens: z.number().int(),
  cacheCreationTokens: z.number().int(),
});
export type LlmUsage = z.infer<typeof LlmUsage>;

export const AskResponse = AnswerOutput.extend({
  droppedQuotes: z.array(z.string()),
  model: z.string(),
  usage: LlmUsage,
});
export type AskResponse = z.infer<typeof AskResponse>;

export const ApiError = z.object({
  statusCode: z.number(),
  message: z.union([z.string(), z.array(z.string())]),
});
export type ApiError = z.infer<typeof ApiError>;
