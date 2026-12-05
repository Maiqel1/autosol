"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import type { KbSummary } from "@study/shared";
import { api, errorMessage } from "@/lib/api";
import { formatTokens } from "@/lib/format";

export default function KbListPage() {
  const [kbs, setKbs] = useState<KbSummary[] | null>(null);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listKbs().then(setKbs, (err: unknown) => setError(errorMessage(err)));
  }, []);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const kb = await api.createKb(name.trim());
      setKbs((prev) => [kb, ...(prev ?? [])]);
      setName("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <h1 className="text-2xl font-semibold">Knowledge bases</h1>

      <form onSubmit={onCreate} className="mt-6 flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New knowledge base name"
          maxLength={200}
          className="flex-1 rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-neutral-500"
        />
        <button
          type="submit"
          disabled={creating || !name.trim()}
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-40"
        >
          {creating ? "Creating…" : "Create"}
        </button>
      </form>

      {error && <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <ul className="mt-6 divide-y divide-neutral-200 rounded-md border border-neutral-200 bg-white">
        {kbs === null && !error && <li className="px-4 py-3 text-sm text-neutral-500">Loading…</li>}
        {kbs?.length === 0 && <li className="px-4 py-3 text-sm text-neutral-500">No knowledge bases yet.</li>}
        {kbs?.map((kb) => (
          <li key={kb.id}>
            <Link href={`/kb/${kb.id}`} className="flex items-center justify-between px-4 py-3 hover:bg-neutral-50">
              <span className="font-medium">{kb.name}</span>
              <span className="text-sm text-neutral-500">
                {kb.documentCount} {kb.documentCount === 1 ? "document" : "documents"} ·{" "}
                {formatTokens(kb.totalTokens)} tokens
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
