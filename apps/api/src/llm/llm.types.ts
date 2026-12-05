import type { AnswerOutput, ExtractedQuestions, LlmUsage, MediaKind, ReviewOutput } from "@study/shared";

export interface KbDocumentText {
  filename: string;
  text: string;
}

export interface LlmResult<T> {
  output: T;
  model: string;
  usage: LlmUsage;
}

export type AnswerResult = LlmResult<AnswerOutput>;
export type ReviewResult = LlmResult<ReviewOutput>;

export interface AnswerProvider {
  answer(kb: KbDocumentText[], question: string): Promise<AnswerResult>;
}

export interface ReviewInput {
  original: string;
  humanized: string;
  kbQuotes: string[];
  note?: string;
}

export interface ReviewProvider {
  review(kb: KbDocumentText[], input: ReviewInput): Promise<ReviewResult>;
}

export interface TokenCounter {
  countTokens(doc: KbDocumentText): Promise<number>;
}

export interface MediaInput {
  kind: MediaKind;
  mimeType: string;
  filePath: string;
}

export interface QuestionExtractor {
  extract(media: MediaInput): Promise<ExtractedQuestions>;
}

export interface DocumentOcr {
  readonly configured: boolean;
  transcribePdf(pdf: Uint8Array, onProgress?: (done: number, total: number) => void): Promise<string>;
}

export const ANSWER_PROVIDER = Symbol("ANSWER_PROVIDER");
export const REVIEW_PROVIDER = Symbol("REVIEW_PROVIDER");
export const TOKEN_COUNTER = Symbol("TOKEN_COUNTER");
export const QUESTION_EXTRACTOR = Symbol("QUESTION_EXTRACTOR");
export const DOCUMENT_OCR = Symbol("DOCUMENT_OCR");
