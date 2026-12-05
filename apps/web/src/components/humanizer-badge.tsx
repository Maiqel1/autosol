"use client";

import { useEffect, useState } from "react";
import type { HumanizerStatus } from "@study/shared";
import { api } from "@/lib/api";

const REFRESH_MS = 60_000;

export function HumanizerBadge() {
  const [status, setStatus] = useState<HumanizerStatus | null>(null);

  useEffect(() => {
    const load = () => api.humanizer().then(setStatus, () => setStatus(null));
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  if (!status) return null;
  if (status.provider === "manual") {
    return <span className="text-xs text-neutral-500">Humanizer: manual paste</span>;
  }
  if (!status.configured) {
    return <span className="text-xs text-amber-700">Walter Writes key missing</span>;
  }
  return (
    <span
      className="text-xs text-neutral-500"
      title={status.creditsUpdatedAt ? `Updated ${new Date(status.creditsUpdatedAt).toLocaleString()}` : undefined}
    >
      Walter credits: {status.creditsRemaining ?? "unknown until first use"}
    </span>
  );
}
