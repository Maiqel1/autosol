"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { JobEvent, type JobDetail } from "@study/shared";
import { api, errorMessage } from "@/lib/api";

const REFETCH_DEBOUNCE_MS = 300;

export function useJob(id: string) {
  const [job, setJob] = useState<JobDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [event, setEvent] = useState<JobEvent | null>(null);
  const [connected, setConnected] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reload = useCallback(async () => {
    try {
      setJob(await api.getJob(id));
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    void reload();
    const source = new EventSource(api.jobEventsUrl(id));
    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);
    source.onmessage = (message: MessageEvent<string>) => {
      const parsed = JobEvent.safeParse(JSON.parse(message.data));
      if (!parsed.success) return;
      setEvent(parsed.data);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void reload(), REFETCH_DEBOUNCE_MS);
    };
    return () => {
      source.close();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [id, reload]);

  return { job, setJob, error, event, connected, reload };
}
