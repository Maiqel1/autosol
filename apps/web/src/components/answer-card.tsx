"use client";

import { useState } from "react";
import type { AnswerInfo, HumanizerProviderKind, JobDetail, JobStage, QuestionInfo } from "@study/shared";
import { CopyButton } from "@/components/copy-button";
import { DiffView } from "@/components/diff-view";
import { api, errorMessage } from "@/lib/api";

type Tab = "original" | "humanized" | "final";

const STATUS_TONE: Record<AnswerInfo["humanizeStatus"], string> = {
  pending: "bg-blue-100 text-blue-800",
  done: "bg-green-100 text-green-800",
  skipped: "bg-neutral-200 text-neutral-700",
  failed: "bg-red-100 text-red-800",
};

function defaultTab(answer: AnswerInfo): Tab {
  if (answer.final !== null) return "final";
  if (answer.humanized !== null) return "humanized";
  return "original";
}

function TextBlock({ text }: { text: string }) {
  return (
    <div className="relative">
      <p className="whitespace-pre-wrap pr-16 text-sm leading-relaxed">{text}</p>
      <CopyButton text={text} className="absolute right-0 top-0" />
    </div>
  );
}

function ManualPaste({ answerId, onChange }: { answerId: string; onChange: (job: JobDetail) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      onChange(await api.setHumanized(answerId, text));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 rounded-md border border-neutral-200 bg-neutral-50 p-3">
      <p className="text-xs text-neutral-600">
        Copy the original into your humanizer, then paste the result here.
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        className="mt-2 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm"
      />
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
      <button
        type="button"
        disabled={busy || !text.trim()}
        onClick={() => void submit()}
        className="mt-2 rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
      >
        {busy ? "Saving…" : "Save humanized text"}
      </button>
    </div>
  );
}

export function AnswerCard({
  question,
  index,
  stage,
  humanizer,
  onChange,
}: {
  question: QuestionInfo;
  index: number;
  stage: JobStage;
  humanizer: HumanizerProviderKind;
  onChange: (job: JobDetail) => void;
}) {
  const answer = question.answer;
  const [tab, setTab] = useState<Tab | null>(null);
  const [showDiff, setShowDiff] = useState(false);

  const active = answer ? (tab ?? defaultTab(answer)) : "original";
  const canPaste =
    answer !== null &&
    stage === "HUMANIZING" &&
    (answer.humanizeStatus === "failed" || (answer.humanizeStatus === "pending" && humanizer === "manual"));

  return (
    <li className="rounded-md border border-neutral-200 bg-white p-4">
      <p className="text-xs font-semibold text-neutral-500">
        Question {index + 1}
        {question.sourceRef && <span className="font-normal"> · {question.sourceRef}</span>}
      </p>
      <p className="mt-1 whitespace-pre-wrap text-sm font-medium">{question.text}</p>
      {question.options && (
        <ol className="mt-1 list-[upper-alpha] pl-6 text-sm text-neutral-700">
          {question.options.map((option, i) => (
            <li key={i}>{option}</li>
          ))}
        </ol>
      )}

      {!answer && <p className="mt-3 text-sm text-neutral-400">Waiting for an answer…</p>}

      {answer && (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-neutral-700">
              Confidence {Math.round(answer.confidence * 100)}%
            </span>
            {answer.notInKb && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800">Not in knowledge base</span>
            )}
            <span
              className={`rounded-full px-2 py-0.5 ${STATUS_TONE[answer.humanizeStatus]}`}
              title={answer.humanizeError ?? undefined}
            >
              Humanize: {answer.humanizeStatus}
            </span>
            {answer.corrections && answer.corrections.length > 0 && (
              <span className="rounded-full bg-purple-100 px-2 py-0.5 text-purple-800">
                {answer.corrections.length} correction{answer.corrections.length === 1 ? "" : "s"}
              </span>
            )}
          </div>

          <div className="mt-3 flex gap-1 border-b border-neutral-200 text-sm">
            {(["original", "humanized", "final"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`-mb-px border-b-2 px-3 py-1.5 capitalize ${
                  active === t ? "border-neutral-900 font-medium" : "border-transparent text-neutral-500 hover:text-neutral-900"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="mt-3">
            {active === "original" && (
              <>
                <TextBlock text={answer.original} />
                {answer.kbQuotes.length > 0 && (
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer text-neutral-500">
                      {answer.kbQuotes.length} supporting quote{answer.kbQuotes.length === 1 ? "" : "s"}
                    </summary>
                    <ul className="mt-2 space-y-2">
                      {answer.kbQuotes.map((quote, i) => (
                        <li key={i} className="border-l-2 border-neutral-300 pl-3 italic text-neutral-600">
                          {quote}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </>
            )}

            {active === "humanized" && (
              <>
                {answer.humanizeStatus === "done" && answer.humanized !== null && <TextBlock text={answer.humanized} />}
                {answer.humanizeStatus === "skipped" && (
                  <p className="text-sm text-neutral-500">Skipped: under 50 words, so the original is used.</p>
                )}
                {answer.humanizeStatus === "pending" && (
                  <p className="text-sm text-neutral-500">
                    {humanizer === "manual" ? "Waiting for you to paste the humanized text." : "Waiting for Walter Writes…"}
                  </p>
                )}
                {answer.humanizeStatus === "failed" && (
                  <div className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
                    <p>{answer.humanizeError ?? "Humanizing failed."}</p>
                    <p className="mt-1 text-xs">The original answer will be used unless you paste a humanized version.</p>
                  </div>
                )}
                {canPaste && <ManualPaste answerId={answer.id} onChange={onChange} />}
              </>
            )}

            {active === "final" &&
              (answer.final === null ? (
                <p className="text-sm text-neutral-500">Not ready yet.</p>
              ) : (
                <>
                  {showDiff && answer.humanized !== null ? (
                    <DiffView before={answer.humanized} after={answer.final} />
                  ) : (
                    <TextBlock text={answer.final} />
                  )}
                  {answer.humanized !== null && (
                    <button
                      type="button"
                      onClick={() => setShowDiff((v) => !v)}
                      className="mt-2 text-xs text-neutral-500 underline hover:text-neutral-900"
                    >
                      {showDiff ? "Hide changes" : "Show changes from humanized"}
                    </button>
                  )}
                  {answer.corrections && answer.corrections.length > 0 && (
                    <ul className="mt-3 space-y-2 text-sm">
                      {answer.corrections.map((c, i) => (
                        <li key={i} className="rounded-md bg-neutral-50 p-2">
                          <p>
                            <del className="text-red-800">{c.before}</del> → <ins className="text-green-800 no-underline">{c.after}</ins>
                          </p>
                          <p className="mt-0.5 text-xs text-neutral-500">{c.reason}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ))}
          </div>
        </>
      )}
    </li>
  );
}
