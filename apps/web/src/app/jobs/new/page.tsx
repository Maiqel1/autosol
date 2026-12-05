"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { type KbSummary, MAX_FILES_PER_JOB as MAX_FILES } from "@study/shared";
import { api, errorMessage } from "@/lib/api";

const ACCEPT = "image/png,image/jpeg,image/webp,video/*";

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function NewJobPage() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [kbs, setKbs] = useState<KbSummary[] | null>(null);
  const [kbId, setKbId] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listKbs().then(
      (list) => {
        setKbs(list);
        const withDocs = list.find((kb) => kb.documentCount > 0);
        if (withDocs) setKbId(withDocs.id);
      },
      (err: unknown) => setError(errorMessage(err)),
    );
  }, []);

  function addFiles(added: File[]) {
    setError(null);
    setFiles((prev) => {
      const next = [...prev, ...added];
      if (next.length > MAX_FILES) setError(`Only the first ${MAX_FILES} files are kept.`);
      return next.slice(0, MAX_FILES);
    });
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (progress === null) addFiles(Array.from(e.dataTransfer.files));
  }

  async function start() {
    setError(null);
    setProgress(0);
    try {
      const job = await api.createJob(kbId, files, setProgress);
      router.push(`/jobs/${job.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setProgress(null);
    }
  }

  const selected = kbs?.find((kb) => kb.id === kbId);
  const uploading = progress !== null;

  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <Link href="/" className="text-sm text-neutral-500 hover:text-neutral-900">
        ← All jobs
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">New job</h1>

      <section className="mt-6">
        <label className="text-sm font-medium" htmlFor="kb">
          Knowledge base
        </label>
        {kbs && kbs.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-600">
            No knowledge bases yet.{" "}
            <Link href="/kb" className="underline">
              Create one first
            </Link>
            .
          </p>
        ) : (
          <select
            id="kb"
            value={kbId}
            onChange={(e) => setKbId(e.target.value)}
            disabled={!kbs || uploading}
            className="mt-2 block w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm"
          >
            <option value="" disabled>
              {kbs ? "Choose a knowledge base" : "Loading…"}
            </option>
            {kbs?.map((kb) => (
              <option key={kb.id} value={kb.id} disabled={kb.documentCount === 0}>
                {kb.name} ({kb.documentCount} document{kb.documentCount === 1 ? "" : "s"})
              </option>
            ))}
          </select>
        )}
      </section>

      <section className="mt-6">
        <p className="text-sm font-medium">Questions (screenshots, photos or screen recordings)</p>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          onClick={() => !uploading && inputRef.current?.click()}
          className={`mt-2 cursor-pointer rounded-md border-2 border-dashed px-4 py-10 text-center text-sm transition-colors ${
            dragging ? "border-neutral-800 bg-neutral-100" : "border-neutral-300 bg-white hover:border-neutral-500"
          } ${uploading ? "cursor-wait opacity-60" : ""}`}
        >
          <p className="font-medium">Drop images or videos here or click to choose</p>
          <p className="mt-1 text-neutral-500">
            PNG, JPEG, WEBP, HEIC up to 20 MB · MP4, MOV, WEBM and more up to 500 MB · {MAX_FILES} files max
          </p>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => {
              addFiles(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </div>

        {files.length > 0 && (
          <ul className="mt-3 divide-y divide-neutral-200 rounded-md border border-neutral-200 bg-white text-sm">
            {files.map((file, index) => (
              <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="truncate">
                  {file.type.startsWith("video/") ? "🎬" : "🖼️"} {file.name}{" "}
                  <span className="text-neutral-400">({formatSize(file.size)})</span>
                </span>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => setFiles((prev) => prev.filter((_, i) => i !== index))}
                  className="text-xs text-neutral-500 hover:text-red-700 disabled:opacity-30"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {error && <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {uploading && (
        <div className="mt-6">
          <div className="h-2 overflow-hidden rounded-full bg-neutral-200">
            <div className="h-full bg-neutral-900 transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <p className="mt-1 text-xs text-neutral-500">
            {progress < 1 ? `Uploading ${Math.round(progress * 100)}%` : "Checking files…"}
          </p>
        </div>
      )}

      <button
        type="button"
        disabled={!selected || files.length === 0 || uploading}
        onClick={() => void start()}
        className="mt-6 rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
      >
        {uploading ? "Uploading…" : "Start"}
      </button>
    </main>
  );
}
