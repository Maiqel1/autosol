"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { KbDetail } from "@study/shared";
import { AskPanel } from "@/components/ask-panel";
import { DocumentList } from "@/components/document-list";
import { TokenBudget } from "@/components/token-budget";
import { UploadZone } from "@/components/upload-zone";
import { api, errorMessage } from "@/lib/api";

export default function KbDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [kb, setKb] = useState<KbDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    api.getKb(id).then(
      (data) => {
        setKb(data);
        setError(null);
      },
      (err: unknown) => setError(errorMessage(err)),
    );
  }, [id]);

  useEffect(reload, [reload]);

  const processing = kb?.documents.some((d) => d.status === "processing") ?? false;
  useEffect(() => {
    if (!processing) return;
    const timer = setInterval(reload, 4000);
    return () => clearInterval(timer);
  }, [processing, reload]);

  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <Link href="/kb" className="text-sm text-neutral-500 hover:text-neutral-900">
        ← Knowledge bases
      </Link>
      {error && <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {!kb && !error && <p className="mt-6 text-sm text-neutral-500">Loading…</p>}
      {kb && (
        <>
          <h1 className="mt-2 text-2xl font-semibold">{kb.name}</h1>
          <TokenBudget total={kb.totalTokens} max={kb.maxTokens} />

          <section className="mt-8">
            <h2 className="text-lg font-semibold">Documents</h2>
            <UploadZone kbId={kb.id} onUploaded={reload} />
            <DocumentList kbId={kb.id} documents={kb.documents} onChanged={reload} />
          </section>

          <section className="mt-10">
            <h2 className="text-lg font-semibold">Ask a question</h2>
            <p className="mt-1 text-sm text-neutral-500">Temporary test panel for checking answer accuracy.</p>
            <AskPanel kbId={kb.id} disabled={kb.documentCount === 0} />
          </section>
        </>
      )}
    </main>
  );
}
