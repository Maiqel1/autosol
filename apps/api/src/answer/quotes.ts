import type { AnswerOutput } from "@study/shared";

const CONFIDENCE_PENALTY_PER_DROPPED_QUOTE = 0.2;

export function normalizeForMatch(value: string): string {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim();
}

export function verifyQuotes(
  output: AnswerOutput,
  documentTexts: string[],
): { output: AnswerOutput; dropped: string[] } {
  const haystacks = documentTexts.map(normalizeForMatch);
  const kept: string[] = [];
  const dropped: string[] = [];

  for (const quote of output.kbQuotes) {
    const needle = normalizeForMatch(quote);
    const found = needle.length > 0 && haystacks.some((text) => text.includes(needle));
    (found ? kept : dropped).push(quote);
  }

  const penalized = output.confidence - CONFIDENCE_PENALTY_PER_DROPPED_QUOTE * dropped.length;
  const confidence = Math.round(Math.max(0, penalized) * 100) / 100;
  return { output: { ...output, kbQuotes: kept, confidence }, dropped };
}
