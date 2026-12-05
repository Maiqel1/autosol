"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { HealthResponse, JobSummary } from "@study/shared";
import { api, errorMessage } from "@/lib/api";
import { STAGE_LABELS, stageTone } from "@/lib/stages";

export default function Home() {
  const [health, setHealth] = useState<HealthResponse | null | undefined>(undefined);
  const [jobs, setJobs] = useState<JobSummary[] | null>(null);
  const [jobsError, setJobsError] = useState<string | null>(null);

  useEffect(() => {
    api.health().then(setHealth, () => setHealth(null));
    api.listJobs().then(setJobs, (err: unknown) => setJobsError(errorMessage(err)));
  }, []);

  const ok = health?.status === "ok";
  const label = health === undefined ? "checking…" : health === null ? "unreachable" : ok ? "ok" : "database down";

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Study Tool</h1>
          <p className="mt-2 flex items-center gap-2 text-sm">
            <span
              className={`h-2.5 w-2.5 rounded-full ${health === undefined ? "bg-neutral-300" : ok ? "bg-green-500" : "bg-red-500"}`}
            />
            API: {label}
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/kb"
            className="rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm font-medium hover:bg-neutral-100"
          >
            Knowledge bases
          </Link>
          <Link
            href="/jobs/new"
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700"
          >
            New job
          </Link>
        </div>
      </div>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">Recent jobs</h2>
        {jobsError && <p className="mt-3 text-sm text-neutral-500">Could not load jobs: {jobsError}</p>}
        {!jobs && !jobsError && <p className="mt-3 text-sm text-neutral-500">Loading…</p>}
        {jobs?.length === 0 && <p className="mt-3 text-sm text-neutral-500">No jobs yet. Start one with New job.</p>}
        {jobs && jobs.length > 0 && (
          <ul className="mt-3 divide-y divide-neutral-200 rounded-md border border-neutral-200 bg-white">
            {jobs.map((job) => (
              <li key={job.id}>
                <Link
                  href={`/jobs/${job.id}`}
                  className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-neutral-50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{job.kbName}</p>
                    <p className="text-xs text-neutral-500">
                      {new Date(job.createdAt).toLocaleString()} · {job.mediaCount} file{job.mediaCount === 1 ? "" : "s"} ·{" "}
                      {job.questionCount} question{job.questionCount === 1 ? "" : "s"}
                    </p>
                    {job.stage === "FAILED" && job.error && (
                      <p className="mt-0.5 truncate text-xs text-red-700">{job.error}</p>
                    )}
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${stageTone(job.stage)}`}>
                    {STAGE_LABELS[job.stage]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
