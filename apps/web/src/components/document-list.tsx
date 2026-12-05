"use client";

import { useState } from "react";
import type { KbDocumentInfo } from "@study/shared";
import { api, errorMessage } from "@/lib/api";
import { formatTokens } from "@/lib/format";

export function DocumentList({
  kbId,
  documents,
  onChanged,
}: {
  kbId: string;
  documents: KbDocumentInfo[];
  onChanged: () => void;
}) {
  const [deleting, setDeleting] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onDelete(doc: KbDocumentInfo) {
    if (!window.confirm(`Remove ${doc.filename} from this knowledge base?`)) return;
    setDeleting(doc.id);
    setError(null);
    try {
      await api.deleteDocument(kbId, doc.id);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDeleting(null);
    }
  }

  async function onRetry(doc: KbDocumentInfo) {
    setRetrying(doc.id);
    setError(null);
    try {
      await api.retryDocument(kbId, doc.id);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRetrying(null);
    }
  }

  if (documents.length === 0) {
    return <p className="mt-4 text-sm text-neutral-500">No documents yet.</p>;
  }

  return (
    <>
      {error && <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <ul className="mt-4 divide-y divide-neutral-200 rounded-md border border-neutral-200 bg-white">
        {documents.map((doc) => (
          <li key={doc.id} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
            <span className="min-w-0">
              <span className="block truncate font-medium">{doc.filename}</span>
              {doc.status === "processing" && (
                <span className="block text-xs text-blue-700">Scanned PDF: Claude is reading it…</span>
              )}
              {doc.status === "failed" && (
                <span title={doc.error ?? undefined} className="line-clamp-3 text-xs text-red-700 [overflow-wrap:anywhere]">
                  {doc.error}
                </span>
              )}
            </span>
            <span className="flex shrink-0 items-center gap-4">
              {doc.status === "ready" && (
                <span className="tabular-nums text-neutral-500">{formatTokens(doc.tokenCount)} tokens</span>
              )}
              {doc.status === "failed" && (
                <button
                  onClick={() => void onRetry(doc)}
                  disabled={retrying === doc.id}
                  className="font-medium text-neutral-900 hover:underline disabled:opacity-40"
                >
                  {retrying === doc.id ? "Starting…" : "Try again"}
                </button>
              )}
              <button
                onClick={() => void onDelete(doc)}
                disabled={deleting === doc.id}
                className="text-neutral-500 hover:text-red-700 disabled:opacity-40"
              >
                {deleting === doc.id ? "Removing…" : "Remove"}
              </button>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
