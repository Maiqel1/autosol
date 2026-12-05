"use client";

import { useRef, useState } from "react";
import type { JobDetail, QuestionInfo, QuestionInput } from "@study/shared";
import { api, errorMessage } from "@/lib/api";

interface Draft {
  key: number;
  text: string;
  options: string;
  sourceRef: string;
}

function toDrafts(questions: QuestionInfo[], nextKey: () => number): Draft[] {
  return questions.map((q) => ({
    key: nextKey(),
    text: q.text,
    options: (q.options ?? []).join("\n"),
    sourceRef: q.sourceRef ?? "",
  }));
}

function toInput(draft: Draft): QuestionInput {
  const options = draft.options
    .split("\n")
    .map((o) => o.trim())
    .filter(Boolean);
  return {
    text: draft.text.trim(),
    ...(options.length > 0 ? { options } : {}),
    ...(draft.sourceRef.trim() ? { sourceRef: draft.sourceRef.trim() } : {}),
  };
}

export function QuestionEditor({ job, onChange }: { job: JobDetail; onChange: (job: JobDetail) => void }) {
  const counter = useRef(0);
  const nextKey = () => ++counter.current;
  const [drafts, setDrafts] = useState<Draft[]>(() => toDrafts(job.questions, nextKey));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<"save" | "approve" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const empty = drafts.findIndex((d) => !d.text.trim());

  function edit(updater: (prev: Draft[]) => Draft[]) {
    setDrafts(updater);
    setDirty(true);
  }

  function update(key: number, patch: Partial<Draft>) {
    edit((prev) => prev.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  }

  function move(index: number, by: number) {
    edit((prev) => {
      const target = index + by;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target] as Draft, next[index] as Draft];
      return next;
    });
  }

  async function save(): Promise<JobDetail | null> {
    if (empty >= 0) {
      setError(`Question ${empty + 1} is empty. Fill it in or delete it.`);
      return null;
    }
    const updated = await api.saveQuestions(job.id, drafts.map(toInput));
    setDrafts(toDrafts(updated.questions, nextKey));
    setDirty(false);
    onChange(updated);
    return updated;
  }

  async function run(kind: "save" | "approve") {
    setBusy(kind);
    setError(null);
    try {
      const saved = dirty ? await save() : job;
      if (saved && kind === "approve") onChange(await api.approveJob(job.id));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Check the questions</h2>
          <p className="text-sm text-neutral-500">
            Fix any mistakes, delete extras and add anything that was missed. Options go one per line.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={!dirty || busy !== null}
            onClick={() => void run("save")}
            className="rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm font-medium hover:bg-neutral-100 disabled:opacity-50"
          >
            {busy === "save" ? "Saving…" : dirty ? "Save" : "Saved"}
          </button>
          <button
            type="button"
            disabled={drafts.length === 0 || busy !== null}
            onClick={() => void run("approve")}
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
          >
            {busy === "approve" ? "Starting…" : `Approve ${drafts.length} question${drafts.length === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>

      {error && <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <ol className="mt-4 space-y-3">
        {drafts.map((draft, index) => (
          <li key={draft.key} className="rounded-md border border-neutral-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2 text-xs text-neutral-500">
              <span className="font-semibold text-neutral-700">Question {index + 1}</span>
              <div className="flex gap-1">
                <button
                  type="button"
                  aria-label="Move up"
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                  className="rounded border border-neutral-200 px-2 py-0.5 hover:bg-neutral-100 disabled:opacity-30"
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label="Move down"
                  disabled={index === drafts.length - 1}
                  onClick={() => move(index, 1)}
                  className="rounded border border-neutral-200 px-2 py-0.5 hover:bg-neutral-100 disabled:opacity-30"
                >
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() => edit((prev) => prev.filter((d) => d.key !== draft.key))}
                  className="rounded border border-red-200 px-2 py-0.5 text-red-700 hover:bg-red-50"
                >
                  Delete
                </button>
              </div>
            </div>
            <textarea
              value={draft.text}
              onChange={(e) => update(draft.key, { text: e.target.value })}
              rows={3}
              placeholder="Question text"
              className={`mt-2 w-full rounded-md border px-3 py-2 text-sm ${
                draft.text.trim() ? "border-neutral-300" : "border-red-300"
              }`}
            />
            <div className="mt-2 grid gap-2 sm:grid-cols-[2fr_1fr]">
              <textarea
                value={draft.options}
                onChange={(e) => update(draft.key, { options: e.target.value })}
                rows={Math.max(2, draft.options.split("\n").length)}
                placeholder="Options (one per line, leave empty if none)"
                className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
              />
              <input
                value={draft.sourceRef}
                onChange={(e) => update(draft.key, { sourceRef: e.target.value })}
                placeholder="Source (optional)"
                className="h-fit w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
              />
            </div>
          </li>
        ))}
      </ol>

      <button
        type="button"
        onClick={() => edit((prev) => [...prev, { key: nextKey(), text: "", options: "", sourceRef: "" }])}
        className="mt-3 rounded-md border border-dashed border-neutral-400 px-4 py-2 text-sm hover:bg-white"
      >
        + Add question
      </button>
    </section>
  );
}
