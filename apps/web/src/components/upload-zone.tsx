"use client";

import { useRef, useState, type DragEvent } from "react";
import { api, errorMessage } from "@/lib/api";

const ACCEPT = ".pdf,.docx,.txt,.md,.markdown";

interface UploadStatus {
  name: string;
  state: "uploading" | "done" | "error";
  message?: string;
}

export function UploadZone({ kbId, onUploaded }: { kbId: string; onUploaded: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [statuses, setStatuses] = useState<UploadStatus[]>([]);
  const busy = statuses.some((s) => s.state === "uploading");

  function update(index: number, patch: Partial<UploadStatus>) {
    setStatuses((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  }

  async function uploadAll(files: File[]) {
    if (files.length === 0) return;
    setStatuses(files.map((f) => ({ name: f.name, state: "uploading" })));
    for (const [index, file] of files.entries()) {
      try {
        const result = await api.uploadDocument(kbId, file);
        update(index, { state: "done", message: result.warning ?? undefined });
      } catch (err) {
        update(index, { state: "error", message: errorMessage(err) });
      }
      onUploaded();
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (!busy) void uploadAll(Array.from(e.dataTransfer.files));
  }

  return (
    <div className="mt-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => !busy && inputRef.current?.click()}
        className={`cursor-pointer rounded-md border-2 border-dashed px-4 py-8 text-center text-sm transition-colors ${
          dragging ? "border-neutral-800 bg-neutral-100" : "border-neutral-300 bg-white hover:border-neutral-500"
        } ${busy ? "cursor-wait opacity-60" : ""}`}
      >
        <p className="font-medium">{busy ? "Uploading…" : "Drop study documents here or click to choose"}</p>
        <p className="mt-1 text-neutral-500">PDF, DOCX, TXT or MD, up to 50 MB each</p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            void uploadAll(files);
          }}
        />
      </div>
      {statuses.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm">
          {statuses.map((s, i) => (
            <li key={i} className={s.state === "error" ? "text-red-700" : "text-neutral-600"}>
              {s.state === "uploading" && "⏳ "}
              {s.state === "done" && "✓ "}
              {s.state === "error" && "✗ "}
              {s.name}
              {s.message && <span className={s.state === "done" ? "text-amber-700" : ""}> — {s.message}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
