"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { Airplay, Cast, ChevronLeft, ChevronRight, Download, Pause, Play, X } from "lucide-react";
import { castItem, useCast } from "@/lib/cast";
import { formatDay, formatSize, formatTime, mediaUrl, previewUrl } from "@/lib/client";
import type { Item } from "@/lib/types";

const SLIDE_MS = 5000;
const iconButton = "grid size-11 shrink-0 place-items-center rounded-md hover:bg-night-soft disabled:opacity-30";

export function Viewer({ items, index, autoPlay, onIndex, onClose }: {
  items: Item[];
  index: number;
  autoPlay: boolean;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const item = items[index];
  const [playing, setPlaying] = useState(autoPlay);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const cast = useCast();

  const hasNext = index < items.length - 1;
  const go = useCallback((step: number) => {
    const next = index + step;
    if (next >= 0 && next < items.length) onIndex(next);
  }, [index, items.length, onIndex]);

  const advance = useCallback(() => (hasNext ? go(1) : setPlaying(false)), [go, hasNext]);

  // Photos stay for a few seconds, counted from when they are visible. Videos advance when they end.
  useEffect(() => {
    if (!playing || item.kind !== "photo" || loadedId !== item.id) return;
    const timer = setTimeout(advance, SLIDE_MS);
    return () => clearTimeout(timer);
  }, [playing, item, loadedId, advance]);

  useEffect(() => setNotice(null), [item.id]);

  useEffect(() => {
    if (!cast.device) return;
    video.current?.pause();
    castItem(item).catch(() => setNotice(`${cast.device} could not play this file.`));
    // Only a new item or a new TV should load something, not a refreshed list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cast.device, item.id]);

  function showOnTv() {
    if (cast.device) return cast.stop();
    if (video.current?.webkitShowPlaybackTargetPicker) return video.current.webkitShowPlaybackTargetPicker();
    if (cast.available) return cast.connect();
    setNotice(
      "webkitShowPlaybackTargetPicker" in HTMLVideoElement.prototype
        ? "To show photos on a TV from an Apple device, open Control Center and use Screen Mirroring."
        : "This browser cannot cast directly. Open TripShots in Chrome or Edge, or use your phone's screen sharing.",
    );
  }

  const appleVideo = item.kind === "video" && typeof window !== "undefined" && "webkitShowPlaybackTargetPicker" in HTMLVideoElement.prototype;

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          className="night fixed inset-0 z-50 flex flex-col bg-night text-night-text outline-none"
          onKeyDown={(e) => {
            if (e.target instanceof HTMLVideoElement) return;
            if (e.key === "ArrowLeft") go(-1);
            if (e.key === "ArrowRight") go(1);
          }}
        >
          <div className="flex items-center gap-1 px-2 pb-2 pt-[max(8px,env(safe-area-inset-top))]">
            <Dialog.Close className={iconButton} aria-label="Close"><X size={22} /></Dialog.Close>
            <div className="min-w-0 flex-1 px-1">
              <Dialog.Title className="truncate font-sans text-[15px] font-semibold">{item.uploader ?? "Added in Google Drive"}</Dialog.Title>
              <p className="truncate text-sm text-[#a9b5ab]">{formatDay(item.uploadedAt)}, {formatTime(item.uploadedAt)}</p>
            </div>
            <button type="button" className={iconButton} onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause slideshow" : "Play slideshow"}>
              {playing ? <Pause size={21} /> : <Play size={21} />}
            </button>
            <button type="button" className={`${iconButton} ${cast.device ? "bg-moss text-forest hover:bg-white" : ""}`} onClick={showOnTv} aria-label={cast.device ? `Stop casting to ${cast.device}` : "Show on TV"}>
              {appleVideo ? <Airplay size={21} /> : <Cast size={21} />}
            </button>
            <a className={iconButton} href={`${mediaUrl(item.id)}?download`} download={item.name} aria-label={`Download original, ${formatSize(item.size)}`}><Download size={21} /></a>
          </div>

          <div
            className="relative min-h-0 flex-1"
            onTouchStart={(e) => { touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }}
            onTouchEnd={(e) => {
              const start = touch.current;
              touch.current = null;
              if (!start || (window.visualViewport?.scale ?? 1) > 1.05) return;
              const dx = e.changedTouches[0].clientX - start.x;
              const dy = e.changedTouches[0].clientY - start.y;
              if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) go(dx < 0 ? 1 : -1);
            }}
          >
            <Media key={item.id} item={item} videoRef={video} autoPlay={playing && !cast.device} onLoaded={() => setLoadedId(item.id)} onEnded={() => playing && advance()} />
            <button type="button" className={`${iconButton} absolute left-2 top-1/2 -mt-6 hidden bg-night/70 md:grid`} disabled={index === 0} onClick={() => go(-1)} aria-label="Previous"><ChevronLeft size={26} /></button>
            <button type="button" className={`${iconButton} absolute right-2 top-1/2 -mt-6 hidden bg-night/70 md:grid`} disabled={!hasNext} onClick={() => go(1)} aria-label="Next"><ChevronRight size={26} /></button>
          </div>

          <div className="px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-2 text-center text-sm text-[#a9b5ab]" aria-live="polite">
            {notice ?? (cast.device ? `Showing on ${cast.device}` : <span className="block truncate">{item.name} · {formatSize(item.size)}</span>)}
          </div>
          {/* Fetch the next photo early so moving on feels instant. */}
          {items[index + 1]?.kind === "photo" && <link rel="prefetch" as="image" href={previewUrl(items[index + 1].id, 2048)} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Media({ item, videoRef, autoPlay, onLoaded, onEnded }: {
  item: Item;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  autoPlay: boolean;
  onLoaded: () => void;
  onEnded: () => void;
}) {
  // Try Drive's preview first, then the original, then explain.
  const [stage, setStage] = useState<"preview" | "original" | "failed">("preview");

  if (stage === "failed") {
    return (
      <div className="grid h-full place-content-center justify-items-center gap-4 px-6 text-center">
        <p className="max-w-sm">This browser cannot show {item.name}. The original is safe and can be downloaded.</p>
        <a className="btn bg-moss text-forest hover:bg-white" href={`${mediaUrl(item.id)}?download`} download={item.name}><Download size={18} aria-hidden /> Download original</a>
      </div>
    );
  }
  if (item.kind === "video") {
    return (
      <video
        ref={videoRef}
        // AirPlay hands this address to the TV, which cannot sign in, so it carries its own ticket.
        src={"webkitShowPlaybackTargetPicker" in HTMLVideoElement.prototype ? `${mediaUrl(item.id)}?t=${item.ticket}` : mediaUrl(item.id)}
        controls
        playsInline
        autoPlay={autoPlay}
        preload="metadata"
        className="absolute inset-0 size-full object-contain"
        onEnded={onEnded}
        onError={() => setStage("failed")}
      />
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={stage}
      src={stage === "preview" ? previewUrl(item.id, 2048) : mediaUrl(item.id)}
      alt={`${item.name}, added by ${item.uploader ?? "the owner"}`}
      className="absolute inset-0 size-full object-contain"
      onLoad={onLoaded}
      onError={() => setStage(stage === "preview" ? "original" : "failed")}
    />
  );
}
