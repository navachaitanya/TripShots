import { useEffect } from "react";
import { api } from "./client";

const EVERY_MS = 30_000;

/** Reports to the owner's admin page what this page is doing, while it is visible or still uploading. */
export function useActivity(active: boolean, view: "gallery" | "upload", folderId: string | null, left: number, link: string | null) {
  const uploading = left > 0;
  // The number of files changes often. It is sent along with the next report, not as a new one.
  useEffect(() => { latest = left; }, [left]);
  useEffect(() => {
    if (!active) return;
    const report = () => {
      if (document.visibilityState === "hidden" && !uploading) return;
      api("activity", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ view, folderId, link, left: latest }) }).catch(() => {});
    };
    report();
    const timer = setInterval(report, EVERY_MS);
    document.addEventListener("visibilitychange", report);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", report);
    };
  }, [active, view, folderId, uploading, link]);
}
let latest = 0;
