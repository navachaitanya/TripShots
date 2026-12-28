import { useEffect, useRef, useState } from "react";
import { isFinished, type Upload } from "./uploads";

const EVERY_MS = 2000;
const WINDOW_MS = 30_000;

export type Estimate = { rate: number; seconds: number };

/** How fast this device uploads, averaged over half a minute, and how long the rest takes. */
export function useEstimate(uploads: Upload[]): Estimate | null {
  const latest = useRef(uploads);
  useEffect(() => { latest.current = uploads; });
  const busy = uploads.some((u) => u.status !== "failed" && !isFinished(u));
  const [estimate, setEstimate] = useState<Estimate | null>(null);

  useEffect(() => {
    if (!busy) return;
    let last = new Map<string, number>();
    let samples: { at: number; bytes: number }[] = [];
    let started = Date.now();
    const measure = () => {
      const now = Date.now();
      let bytes = 0, left = 0;
      const next = new Map<string, number>();
      for (const u of latest.current) {
        if (u.status === "failed" || u.status === "skipped" || u.status === "replaced") continue;
        next.set(u.key, u.sent);
        // A file that is new here may continue at any point, so it counts from its next step on.
        bytes += Math.max(0, u.sent - (last.get(u.key) ?? u.sent));
        if (!isFinished(u)) left += Math.max(0, u.size - u.sent);
      }
      // A phone that was locked or offline measures from the start again.
      if (samples.length && now - samples.at(-1)!.at > 4 * EVERY_MS) {
        samples = [];
        started = now;
      } else samples.push({ at: now, bytes });
      last = next;
      samples = samples.filter((s) => s.at > now - WINDOW_MS);
      const rate = samples.reduce((sum, s) => sum + s.bytes, 0) / Math.max(1, Math.min(WINDOW_MS, now - started) / 1000);
      setEstimate(rate > 0 && now - started > 2 * EVERY_MS ? { rate, seconds: left / rate } : null);
    };
    measure();
    const timer = setInterval(measure, EVERY_MS);
    return () => {
      clearInterval(timer);
      setEstimate(null);
    };
  }, [busy]);

  return estimate;
}
