"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { AnswerCard } from "@/components/answer-card";
import { CopyButton } from "@/components/copy-button";
import { JobStepper } from "@/components/job-stepper";
import { QuestionEditor } from "@/components/question-editor";
import { api, errorMessage } from "@/lib/api";
import { STAGE_LABELS } from "@/lib/stages";
import { useJob } from "@/lib/use-job";

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function JobPage() {
  const { id } = useParams<{ id: string }>();
  const { job, setJob, error, event, connected } = useJob(id);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  async function retry() {
    setRetrying(true);
    setRetryError(null);
    try {
      setJob(await api.retryJob(id));
    } catch (err) {
      setRetryError(errorMessage(err));
    } finally {
      setRetrying(false);
    }
  }

  const finals = job?.questions.flatMap((q) => (q.answer?.final ? [q.answer.final] : [])) ?? [];
  const allFinals = finals.map((text, i) => `${i + 1}. ${text}`).join("\n\n");
  const busy = job !== null && !["AWAITING_REVIEW", "DONE", "FAILED"].includes(job.stage);
  const liveMessage = event && job && event.stage === job.stage ? event : null;

  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <Link href="/" className="text-sm text-neutral-500 hover:text-neutral-900">
        ← All jobs
      </Link>
      {error && <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {!job && !error && <p className="mt-6 text-sm text-neutral-500">Loading…</p>}

      {job && (
        <>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
            <h1 className="text-2xl font-semibold">{STAGE_LABELS[job.stage]}</h1>
            <p className="text-sm text-neutral-500">
              Knowledge base:{" "}
              <Link href={`/kb/${job.kbId}`} className="underline hover:text-neutral-900">
                {job.kbName}
              </Link>
              {" · "}
              <span className={connected ? "text-green-700" : "text-neutral-400"}>
                {connected ? "live" : "reconnecting…"}
              </span>
            </p>
          </div>

          <JobStepper stage={job.stage} failedStage={job.failedStage} />

          {busy && (
            <div className="mt-6 rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
              <p>{liveMessage?.message ?? "Working…"}</p>
              {liveMessage?.progress != null && (
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-blue-100">
                  <div
                    className="h-full bg-blue-600 transition-all"
                    style={{ width: `${Math.round(liveMessage.progress * 100)}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {job.stage === "FAILED" && (
            <div className="mt-6 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
              <p className="font-medium">
                Failed{job.failedStage ? ` while ${STAGE_LABELS[job.failedStage].toLowerCase()}` : ""}
              </p>
              <p className="mt-1 whitespace-pre-wrap">{job.error}</p>
              {retryError && <p className="mt-2 text-red-700">{retryError}</p>}
              <button
                type="button"
                disabled={retrying || !job.failedStage}
                onClick={() => void retry()}
                className="mt-3 rounded-md bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-50"
              >
                {retrying ? "Retrying…" : "Retry"}
              </button>
            </div>
          )}

          {job.stage === "AWAITING_REVIEW" ? (
            <QuestionEditor key={job.id} job={job} onChange={setJob} />
          ) : (
            job.questions.length > 0 && (
              <section className="mt-8">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-lg font-semibold">Answers</h2>
                  {finals.length > 0 && (
                    <CopyButton text={allFinals} label={`Copy all ${finals.length} final answers`} />
                  )}
                </div>
                <ol className="mt-4 space-y-4">
                  {job.questions.map((question, index) => (
                    <AnswerCard
                      key={question.id}
                      question={question}
                      index={index}
                      stage={job.stage}
                      humanizer={job.humanizer}
                      onChange={setJob}
                    />
                  ))}
                </ol>
              </section>
            )
          )}

          <details className="mt-10 text-sm">
            <summary className="cursor-pointer text-neutral-500">
              {job.media.length} uploaded file{job.media.length === 1 ? "" : "s"}
            </summary>
            <ul className="mt-2 space-y-1 text-neutral-600">
              {job.media.map((m) => (
                <li key={m.id}>
                  {m.kind === "video" ? "🎬" : "🖼️"} {m.filename}{" "}
                  <span className="text-neutral-400">({formatSize(m.sizeBytes)})</span>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </main>
  );
}
