import type { KbDocumentText } from "./llm.types.js";

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

export function documentBlock(doc: KbDocumentText): string {
  return `<document name="${escapeAttribute(doc.filename)}">\n${doc.text}\n</document>`;
}

export function kbBlock(docs: KbDocumentText[]): string {
  return `<knowledge_base>\n${docs.map(documentBlock).join("\n")}\n</knowledge_base>`;
}
