"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import type { AskResponse } from "@study/shared";
import { api, errorMessage } from "@/lib/api";
import { formatTokens } from "@/lib/format";

interface AskEntry {
  question: string;
  result?: AskResponse;
  error?: string;
}

export function AskPanel({ kbId, disabled }: { kbId: string; disabled: boolean }) {
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState(false);
  const [history, setHistory] = useState<AskEntry[]>([]);

  async function onAsk(e: FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;
    setPending(true);
    try {
      const result = await api.ask(kbId, q);
      setHistory((prev) => [{ question: q, result }, ...prev]);
      setQuestion("");
    } catch (err) {
      setHistory((prev) => [{ question: q, error: errorMessage(err) }, ...prev]);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-3">
      <form onSubmit={onAsk}>
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          rows={3}
          placeholder={disabled ? "Upload a document first" : "Type a question, with options if it is multiple choice"}
          disabled={disabled}
          className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-neutral-500 disabled:bg-neutral-100"
        />
        <button
          type="submit"
          disabled={disabled || pending || !question.trim()}
          className="mt-2 rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-40"
        >
          {pending ? "Answering…" : "Ask"}
        </button>
      </form>

      <div className="mt-6 space-y-4">
        {history.map((entry, i) => (
          <AnswerCard key={history.length - i} entry={entry} />
        ))}
      </div>
    </div>
  );
}

function AnswerCard({ entry }: { entry: AskEntry }) {
  const { question, result, error } = entry;
  return (
    <article className="rounded-md border border-neutral-200 bg-white p-4 text-sm">
      <p className="font-medium whitespace-pre-wrap">{question}</p>
      {error && <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-red-700">{error}</p>}
      {result && (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            <Badge tone={result.confidence >= 0.7 ? "good" : result.confidence >= 0.4 ? "warn" : "bad"}>
              confidence {result.confidence.toFixed(2)}
            </Badge>
            {result.notInKb && <Badge tone="bad">not in knowledge base</Badge>}
            {result.droppedQuotes.length > 0 && (
              <Badge tone="warn">{result.droppedQuotes.length} unverified quote(s) dropped</Badge>
            )}
          </div>
          <p className="mt-3 whitespace-pre-wrap leading-relaxed">{result.answer}</p>
          {result.kbQuotes.length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">Supporting quotes</p>
              <ul className="mt-2 space-y-2">
                {result.kbQuotes.map((q, i) => (
                  <li key={i} className="border-l-2 border-neutral-300 pl-3 text-neutral-700 italic">
                    {q}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.droppedQuotes.length > 0 && (
            <details className="mt-3 text-neutral-500">
              <summary className="cursor-pointer">Dropped quotes (not found in the documents)</summary>
              <ul className="mt-2 space-y-1">
                {result.droppedQuotes.map((q, i) => (
                  <li key={i} className="line-through">
                    {q}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="mt-4 text-xs text-neutral-400">
            {result.model} · input {formatTokens(result.usage.inputTokens)} · cache read{" "}
            {formatTokens(result.usage.cacheReadTokens)} · cache write {formatTokens(result.usage.cacheCreationTokens)} ·
            output {formatTokens(result.usage.outputTokens)}
          </p>
        </>
      )}
    </article>
  );
}

function Badge({ tone, children }: { tone: "good" | "warn" | "bad"; children: ReactNode }) {
  const styles = {
    good: "bg-green-50 text-green-800",
    warn: "bg-amber-50 text-amber-800",
    bad: "bg-red-50 text-red-800",
  }[tone];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${styles}`}>{children}</span>;
}
