import { useEffect } from "react";
import { api } from "./client";

const EVERY_MS = 30_000;
const UPLOADING_MS = 10_000;
/** Swiping through photos sends one report, not one for each photo. */
const SETTLE_MS = 800;

export type UploadProgress = { total: number; left: number; failed: number; bytesLeft: number };
let progress: UploadProgress = { total: 0, left: 0, failed: 0, bytesLeft: 0 };
let watching: { item: string | null; playing: boolean } = { item: null, playing: false };
let send: (() => void) | null = null;
let settle: ReturnType<typeof setTimeout> | undefined;

/** Tells which photo or video is open, and whether the video plays. */
export function reportWatching(item: string | null, playing: boolean) {
  if (watching.item === item && watching.playing === playing) return;
  watching = { item, playing };
  clearTimeout(settle);
  settle = setTimeout(() => send?.(), SETTLE_MS);
}

/** Reports to the owner's admin page what this page is doing, while it is visible or still uploading. */
export function useActivity(active: boolean, view: "gallery" | "upload", folderId: string | null, uploads: UploadProgress, link: string | null) {
  const uploading = uploads.left > 0;
  // The progress changes often. It is sent along with the next report, not as a new one.
  useEffect(() => { progress = uploads; });
  useEffect(() => {
    if (!active) return;
    const report = () => {
      if (document.visibilityState === "hidden" && !uploading) return;
      api("activity", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ view, folderId, link, ...progress, ...watching }) }).catch(() => {});
    };
    send = report;
    report();
    const timer = setInterval(report, uploading ? UPLOADING_MS : EVERY_MS);
    document.addEventListener("visibilitychange", report);
    return () => {
      send = null;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", report);
    };
  }, [active, view, folderId, uploading, link]);
}
