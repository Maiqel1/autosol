import { PDFDocument } from "pdf-lib";

export function loadPdf(bytes: Uint8Array): Promise<PDFDocument> {
  return PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
}

export async function extractPages(source: PDFDocument, indices: number[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const pages = await out.copyPages(source, indices);
  for (const page of pages) out.addPage(page);
  return out.save();
}

export function pageRanges(total: number, size: number): number[][] {
  const ranges: number[][] = [];
  for (let start = 0; start < total; start += size) {
    ranges.push(Array.from({ length: Math.min(size, total - start) }, (_, i) => start + i));
  }
  return ranges;
}
