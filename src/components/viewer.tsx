"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { Airplay, Cast, ChevronLeft, ChevronRight, Download, Pause, Play, Share2, X } from "lucide-react";
import { reportWatching } from "@/lib/activity";
import { castItem, useCast } from "@/lib/cast";
import { api, ApiError, BASE, formatDay, formatSize, formatTime, mediaUrl, previewUrl } from "@/lib/client";
import type { Item, PlayableState, Social } from "@/lib/types";
import { ReactionBar, sendSocial } from "./reactions";
import { Zoom, type ZoomLevel } from "./zoom";

const SLIDE_MS = 5000;
/** Someone who only swipes past has not looked at it. */
const VIEW_MS = 1000;
const counted = new Set<string>();
/** Photos that every browser can show as they are, so zooming in can load the real pixels. */
const SHOWS_ORIGINAL = /^image\/(jpeg|png|webp|avif)$/;
const MAX_DETAIL_BYTES = 40e6;
const iconButton = "grid size-11 shrink-0 place-items-center rounded-md hover:bg-night-soft disabled:opacity-30";

export function Viewer({ items, index, autoPlay, locked, onIndex, onClose, onSocial, onPeople, onSend }: {
  items: Item[];
  index: number;
  autoPlay: boolean;
  /** Files that can only be viewed */
  locked: (item: Item) => boolean;
  onIndex: (index: number) => void;
  onClose: () => void;
  onSocial: (id: string, social: Social) => void;
  onPeople: (item: Item) => void;
  onSend: (item: Item) => void;
}) {
  const item = items[index];
  const [playing, setPlaying] = useState(autoPlay);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [level, setLevel] = useState<ZoomLevel>("none");
  const zoomTo = useCallback((next: ZoomLevel) => {
    setLevel(next);
    // Someone who looks closely does not want the next photo to appear.
    if (next !== "none") setPlaying(false);
  }, []);
  const cast = useCast();

  const [videoPlaying, setVideoPlaying] = useState(false);
  const onTv = Boolean(cast.device) && item.kind === "video";
  useEffect(() => setVideoPlaying(false), [item.id]);
  useEffect(() => reportWatching(item.id, videoPlaying || onTv), [item.id, videoPlaying, onTv]);
  useEffect(() => () => reportWatching(null, false), []);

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
    if (counted.has(item.id)) return;
    const timer = setTimeout(() => {
      counted.add(item.id);
      sendSocial(item.id, { view: true }).then((social) => onSocial(item.id, social), () => counted.delete(item.id));
    }, VIEW_MS);
    return () => clearTimeout(timer);
  }, [item.id, onSocial]);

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
            <Dialog.Close className={iconButton} aria-label="Close"><X size="1.375rem" /></Dialog.Close>
            <div className="min-w-0 flex-1 px-1">
              <Dialog.Title className="truncate font-sans text-[0.9375rem] font-semibold">{item.uploader ?? "Added in Google Drive"}</Dialog.Title>
              <p className="truncate text-sm text-[#a9b5ab]">{formatDay(item.uploadedAt)}, {formatTime(item.uploadedAt)}</p>
            </div>
            <button type="button" className={iconButton} onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause slideshow" : "Play slideshow"}>
              {playing ? <Pause size="1.3125rem" /> : <Play size="1.3125rem" />}
            </button>
            <button type="button" className={`${iconButton} ${cast.device ? "bg-moss text-forest hover:bg-white" : ""}`} onClick={showOnTv} aria-label={cast.device ? `Stop casting to ${cast.device}` : "Show on TV"}>
              {appleVideo ? <Airplay size="1.3125rem" /> : <Cast size="1.3125rem" />}
            </button>
            {!locked(item) && <>
            <button type="button" className={iconButton} onClick={() => { setPlaying(false); video.current?.pause(); onSend(item); }} aria-label={item.kind === "video" ? "Share this video" : "Share this photo"}><Share2 size="1.3125rem" /></button>
            <a className={iconButton} href={`${mediaUrl(item.id)}?download`} download={item.name} aria-label={`Download original, ${formatSize(item.size)}`}><Download size="1.3125rem" /></a>
            </>}
          </div>

          <div
            className="relative min-h-0 flex-1"
          >
            <Zoom
              key={item.id}
              video={item.kind === "video"}
              playing={videoPlaying}
              onTogglePlay={() => { const v = video.current; if (v?.paused) v.play().catch(() => {}); else v?.pause(); }}
              onLevel={zoomTo}
              onSwipe={go}
              // The menu of a long press or right click offers to save the file.
              style={locked(item) ? { WebkitTouchCallout: "none" } : undefined}
              onContextMenu={(e) => { if (locked(item)) e.preventDefault(); }}
            >
            <Media item={item} level={level} locked={locked(item)} videoRef={video} autoPlay={playing && !cast.device} onLoaded={() => setLoadedId(item.id)} onPlaying={setVideoPlaying} onEnded={() => playing && advance()} />
            </Zoom>
            <button type="button" className={`${iconButton} absolute left-2 top-1/2 -mt-6 hidden bg-night/70 md:grid`} disabled={index === 0} onClick={() => go(-1)} aria-label="Previous"><ChevronLeft size="1.625rem" /></button>
            <button type="button" className={`${iconButton} absolute right-2 top-1/2 -mt-6 hidden bg-night/70 md:grid`} disabled={!hasNext} onClick={() => go(1)} aria-label="Next"><ChevronRight size="1.625rem" /></button>
          </div>

          <div className="px-2 pt-2"><ReactionBar item={item} onSocial={onSocial} onPeople={() => { setPlaying(false); onPeople(item); }} /></div>
          <div className="px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-1 text-center text-sm text-[#a9b5ab]" aria-live="polite">
            {notice ?? (cast.device ? `Showing on ${cast.device}` : <span className="block truncate">{item.name} · {formatSize(item.size)}</span>)}
          </div>
          {/* Fetch the next photo early so moving on feels instant. */}
          {items[index + 1]?.kind === "photo" && <link rel="prefetch" as="image" href={previewUrl(items[index + 1].id, 2048)} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Media({ item, level, locked, videoRef, autoPlay, onLoaded, onPlaying, onEnded }: {
  item: Item;
  level: ZoomLevel;
  locked: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  autoPlay: boolean;
  onLoaded: () => void;
  onPlaying: (playing: boolean) => void;
  onEnded: () => void;
}) {
  // Photos: Drive's preview first, then the original. Videos: the original first, then a copy made by the server.
  const [stage, setStage] = useState<"preview" | "original" | "preparing" | "copy" | "failed">(item.kind === "video" ? "original" : "preview");
  const [copy, setCopy] = useState<PlayableState | null>(null);
  const breaks = useRef(0);

  useEffect(() => {
    if (stage !== "preparing") return;
    let timer: ReturnType<typeof setTimeout>, gone = false, problems = 0;
    const ask = async () => {
      try {
        const next = await api<PlayableState>(`playable/${item.id}`, { method: "POST" });
        if (gone) return;
        problems = 0;
        setCopy(next);
        if (next.state === "ready") return setStage("copy");
        if (next.state === "failed") return setStage("failed");
      } catch (cause) {
        if (gone) return;
        if ((cause instanceof ApiError && cause.status >= 400 && cause.status < 500) || ++problems > 5) return setStage("failed");
      }
      timer = setTimeout(ask, 1500);
    };
    ask();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [stage, item.id]);

  // A slideshow does not wait for something that cannot be shown now.
  const ended = useRef(onEnded);
  useEffect(() => { ended.current = onEnded; });
  useEffect(() => {
    if (!autoPlay || (stage !== "failed" && stage !== "preparing")) return;
    const timer = setTimeout(() => ended.current(), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [autoPlay, stage]);

  if (stage === "preparing") {
    return (
      <div className="grid h-full place-content-center justify-items-center gap-4 px-6 text-center">
        <div role="status" className="max-w-sm">
          <p className="font-semibold">{copy?.state === "waiting" ? "Waiting to prepare this video" : `Preparing this video${copy?.percent ? `: ${copy.percent}%` : ""}`}</p>
          <p className="mt-1 text-[#a9b5ab]">This browser cannot play the original format, so TripShots is making a copy it can play. This happens only once.</p>
        </div>
        {!locked && <a className="btn bg-moss text-forest hover:bg-white" href={`${mediaUrl(item.id)}?download`} download={item.name}><Download size="1.125rem" aria-hidden /> Download original</a>}
      </div>
    );
  }

  if (stage === "failed") {
    return (
      <div className="grid h-full place-content-center justify-items-center gap-4 px-6 text-center">
        <p className="max-w-sm">{!locked ? `This browser cannot show ${item.name}. The original is safe and can be downloaded.` : item.kind === "photo" ? `${item.name} cannot be shown yet. New photos can take a few minutes.` : `This browser cannot play ${item.name}.`}</p>
        {!locked && <a className="btn bg-moss text-forest hover:bg-white" href={`${mediaUrl(item.id)}?download`} download={item.name}><Download size="1.125rem" aria-hidden /> Download original</a>}
      </div>
    );
  }
  if (item.kind === "video") {
    return (
      <video
        key={stage}
        ref={videoRef}
        // AirPlay hands this address to the TV, which cannot sign in, so it carries its own ticket.
        src={`${stage === "copy" ? `${BASE}/api/playable/${item.id}/file` : mediaUrl(item.id)}${"webkitShowPlaybackTargetPicker" in HTMLVideoElement.prototype ? `?t=${item.ticket}` : ""}`}
        // They would grow and move with the picture. While zoomed, a tap plays and pauses.
        controls={level === "none"}
        controlsList={locked ? "nodownload" : undefined}
        playsInline
        autoPlay={autoPlay}
        preload="metadata"
        className="absolute inset-0 size-full object-contain"
        onPlaying={() => onPlaying(true)}
        onPause={() => onPlaying(false)}
        onEnded={onEnded}
        // Some browsers play only the sound of a format they do not know, without reporting an error.
        onLoadedMetadata={(e) => { if (stage === "original" && !e.currentTarget.videoWidth) setStage("preparing"); }}
        onError={(e) => {
          const player = e.currentTarget;
          // The connection broke while playing, for example during an update of the site. Continue at the same place.
          if (player.error?.code === MediaError.MEDIA_ERR_NETWORK && breaks.current < 8) {
            const at = player.currentTime;
            breaks.current++;
            setTimeout(() => {
              if (!player.isConnected) return;
              player.load();
              player.currentTime = at;
              player.play().catch(() => {});
            }, 2000);
            return;
          }
          setStage(stage === "original" ? "preparing" : "failed");
        }}
      />
    );
  }
  const sharpen = level === "detail" && stage === "preview" && !locked && SHOWS_ORIGINAL.test(item.mimeType) && item.size <= MAX_DETAIL_BYTES;
  return (
    <>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img
      key={stage}
      src={stage === "preview" ? previewUrl(item.id, 2048) : mediaUrl(item.id)}
      alt={`${item.name}, added by ${item.uploader ?? "the owner"}`}
      className="absolute inset-0 size-full object-contain"
      onLoad={onLoaded}
      onError={() => setStage(stage === "preview" ? "original" : "failed")}
    />
    {/* Lies exactly over the preview, and shows as it arrives. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {sharpen && <img src={mediaUrl(item.id)} alt="" className="absolute inset-0 size-full object-contain" />}
    </>
  );
}
