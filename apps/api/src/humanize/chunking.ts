export const MIN_WORDS = 50;
export const MAX_WORDS = 2000;

export function countWords(text: string): number {
  return text.match(/\S+/g)?.length ?? 0;
}

function packPieces(pieces: string[], maxWords: number, joiner: string): string[] {
  const chunks: string[] = [];
  let current: string[] = [];
  let words = 0;
  for (const piece of pieces) {
    const w = countWords(piece);
    if (current.length > 0 && words + w > maxWords) {
      chunks.push(current.join(joiner));
      current = [];
      words = 0;
    }
    current.push(piece);
    words += w;
  }
  if (current.length > 0) chunks.push(current.join(joiner));
  return chunks;
}

function splitLongParagraph(paragraph: string, maxWords: number): string[] {
  const sentences = paragraph.split(/(?<=[.!?])\s+/).flatMap((sentence) => {
    if (countWords(sentence) <= maxWords) return [sentence];
    const words = sentence.split(/\s+/);
    const parts: string[] = [];
    for (let i = 0; i < words.length; i += maxWords) parts.push(words.slice(i, i + maxWords).join(" "));
    return parts;
  });
  return packPieces(sentences, maxWords, " ");
}

export function splitIntoChunks(text: string, maxWords = MAX_WORDS): string[] {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const pieces = paragraphs.flatMap((p) => (countWords(p) <= maxWords ? [p] : splitLongParagraph(p, maxWords)));
  return packPieces(pieces, maxWords, "\n\n");
}
