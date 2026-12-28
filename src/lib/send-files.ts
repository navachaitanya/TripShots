import { api, ApiError, BASE, errorFrom, mediaUrl } from "./client";
import type { Item, PlayableState } from "./types";

export type SendSize = "original" | "optimized" | "compressed";

/** Larger files do not fit in the memory of many phones. They can still be downloaded. */
const MAX_IN_MEMORY = 300e6;
/** Formats that every app opens. */
const COMMON = /^(image\/(jpeg|png|webp)|video\/mp4)$/;
const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4" };

/** What one call of the share menu may hold. Chrome on Android refuses more. */
export const roundLimits = () => (/Android/.test(navigator.userAgent) ? { files: 10, bytes: 45e6 } : { files: 20, bytes: 150e6 });

export const canSendFiles = (files: File[]) => {
  try {
    return Boolean(navigator.canShare?.({ files }));
  } catch {
    return false;
  }
};
/** Whether this browser can pass files to other apps at all. */
export const hasShareMenu = () => canSendFiles([new File(["x"], "photo.jpg", { type: "image/jpeg" })]);

async function load(url: string, signal: AbortSignal): Promise<Blob> {
  const res = await fetch(url, { signal }).catch((error) => {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiError(0, "network", "The connection was interrupted.");
  });
  if (!res.ok) throw errorFrom(res.status, await res.text().catch(() => ""));
  return res.blob();
}

const original = async (item: Item, signal: AbortSignal) => {
  if (item.size > MAX_IN_MEMORY) throw new ApiError(0, "too_large", "Too large to share in original quality.");
  return new File([await load(`${mediaUrl(item.id)}?download`, signal)], item.name, { type: item.mimeType });
};

/** Gets a photo or video in the wanted size, ready to be passed to another app. */
export async function prepareFile(item: Item, size: SendSize, signal: AbortSignal, onPercent: (percent: number) => void): Promise<File> {
  if (size === "original") return original(item, signal);
  let blob: Blob;
  if (item.kind === "photo") {
    blob = await load(`${BASE}/api/preview/${item.id}?w=${size === "optimized" ? 2048 : 1280}&share`, signal);
  } else {
    const variant = size === "compressed" ? "?small" : "";
    for (;;) {
      signal.throwIfAborted();
      const copy = await api<PlayableState>(`playable/${item.id}${variant}`, { method: "POST", signal });
      if (copy.state === "ready") break;
      if (copy.state === "failed") throw new ApiError(0, "failed", "This video could not be made smaller.");
      onPercent(copy.percent);
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    blob = await load(`${BASE}/api/playable/${item.id}/file${variant ? "?small&share" : "?share"}`, signal);
  }
  // A file that is already small does not get better from being made again.
  if (item.size <= blob.size && COMMON.test(item.mimeType)) return original(item, signal);
  const type = blob.type.split(";")[0];
  return new File([blob], `${item.name.replace(/\.[^.]*$/, "")}.${EXTENSIONS[type] ?? "jpg"}`, { type });
}

export async function saveFiles(files: File[]): Promise<void> {
  for (const file of files) {
    const url = URL.createObjectURL(file);
    const link = Object.assign(document.createElement("a"), { href: url, download: file.name });
    document.body.append(link);
    link.click();
    link.remove();
    // Browsers skip downloads that start at the same moment.
    await new Promise((resolve) => setTimeout(resolve, 400));
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}
