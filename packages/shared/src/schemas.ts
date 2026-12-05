import { z } from "zod";

export const ExtractedQuestions = z.object({
  questions: z.array(
    z.object({
      text: z.string(),
      options: z.array(z.string()).optional(),
      sourceRef: z.string().optional(),
    }),
  ),
});
export type ExtractedQuestions = z.infer<typeof ExtractedQuestions>;

export const AnswerOutput = z.object({
  answer: z.string(),
  kbQuotes: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  notInKb: z.boolean(),
});
export type AnswerOutput = z.infer<typeof AnswerOutput>;

export const ReviewOutput = z.object({
  final: z.string(),
  corrections: z.array(
    z.object({
      before: z.string(),
      after: z.string(),
      reason: z.string(),
    }),
  ),
});
export type ReviewOutput = z.infer<typeof ReviewOutput>;
