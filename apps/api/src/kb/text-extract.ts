import path from "node:path";
import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";

export type DocumentKind = "pdf" | "docx" | "text";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const TEXT_EXTENSIONS = new Set([".txt", ".md", ".markdown"]);
const GENERIC_MIMES = new Set(["application/octet-stream", ""]);
const MIN_CHARS_PER_TEXT_PAGE = 20;

export interface ExtractedText {
  text: string;
  scanned: boolean;
}

export function detectKind(mimeType: string, filename: string): DocumentKind | null {
  const ext = path.extname(filename).toLowerCase();
  const genericMime = GENERIC_MIMES.has(mimeType);
  if (ext === ".pdf" && (mimeType === "application/pdf" || genericMime)) return "pdf";
  if (ext === ".docx" && (mimeType === DOCX_MIME || genericMime)) return "docx";
  if (TEXT_EXTENSIONS.has(ext) && (mimeType.startsWith("text/") || genericMime)) return "text";
  return null;
}

export function cleanText(raw: string): string {
  return raw.replace(/\r\n?/g, "\n").replace(/\u0000/g, "").trim();
}

export async function extractText(kind: DocumentKind, buffer: Buffer): Promise<ExtractedText> {
  switch (kind) {
    case "pdf": {
      const parser = new PDFParse({ data: new Uint8Array(buffer) });
      try {
        const result = await parser.getText({ pageJoiner: "" });
        const pagesWithText = result.pages.filter((p) => cleanText(p.text).length >= MIN_CHARS_PER_TEXT_PAGE).length;
        return { text: cleanText(result.text), scanned: pagesWithText * 2 < Math.max(result.pages.length, 1) };
      } finally {
        await parser.destroy();
      }
    }
    case "docx":
      return { text: cleanText((await mammoth.extractRawText({ buffer })).value), scanned: false };
    case "text":
      return { text: cleanText(new TextDecoder("utf-8", { fatal: true }).decode(buffer)), scanned: false };
  }
}
