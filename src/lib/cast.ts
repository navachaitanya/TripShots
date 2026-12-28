import { useEffect, useState } from "react";
import { mediaUrl, previewUrl } from "./client";
import type { Item } from "./types";

// Google Cast works in Chrome and Edge on computers and Android. On iPhone and Mac, Safari offers
// AirPlay for videos. The Cast library has no bundled types, so only the used parts are described.
/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    cast?: any;
    chrome?: any;
    __onGCastApiAvailable?: (available: boolean) => void;
  }
  interface HTMLVideoElement {
    webkitShowPlaybackTargetPicker?: () => void;
  }
}

const SDK = "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";
let ready: Promise<boolean> | null = null;

function loadCast(): Promise<boolean> {
  ready ??= new Promise((resolve) => {
    if (!window.chrome || !/Chrome\//.test(navigator.userAgent)) return resolve(false);
    window.__onGCastApiAvailable = (loaded) => {
      const available = loaded && Boolean(window.cast?.framework);
      if (available) {
        window.cast.framework.CastContext.getInstance().setOptions({
          receiverApplicationId: window.chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
          autoJoinPolicy: window.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED,
        });
      }
      resolve(available);
    };
    const script = document.createElement("script");
    script.src = SDK;
    script.onerror = () => resolve(false);
    document.head.append(script);
  });
  return ready;
}

const session = () => window.cast?.framework?.CastContext.getInstance().getCurrentSession() ?? null;

export function useCast() {
  const [available, setAvailable] = useState(false);
  const [device, setDevice] = useState<string | null>(null);

  useEffect(() => {
    let remove = () => {};
    let mounted = true;
    loadCast().then((ok) => {
      if (!ok || !mounted) return;
      const context = window.cast.framework.CastContext.getInstance();
      const type = window.cast.framework.CastContextEventType.SESSION_STATE_CHANGED;
      const sync = () => setDevice(session()?.getCastDevice()?.friendlyName ?? null);
      context.addEventListener(type, sync);
      remove = () => context.removeEventListener(type, sync);
      setAvailable(true);
      sync();
    });
    return () => {
      mounted = false;
      remove();
    };
  }, []);

  return {
    available,
    device,
    connect: () => window.cast.framework.CastContext.getInstance().requestSession().catch(() => {}),
    stop: () => window.cast.framework.CastContext.getInstance().endCurrentSession(true),
  };
}

/** Shows an item on the connected TV. The TV loads it from this site, so the site must be public. */
export async function castItem(item: Item): Promise<void> {
  const current = session();
  if (!current) return;
  const media = window.chrome.cast.media;
  const video = item.kind === "video";
  const url = new URL(video ? `${mediaUrl(item.id)}?t=${item.ticket}` : `${previewUrl(item.id, 2048)}&t=${item.ticket}`, location.origin).href;
  const type = !video ? "image/jpeg" : item.mimeType === "video/quicktime" ? "video/mp4" : item.mimeType;
  const info = new media.MediaInfo(url, type);
  info.metadata = video ? new media.GenericMediaMetadata() : new media.PhotoMediaMetadata();
  info.metadata.title = item.uploader ? `Added by ${item.uploader}` : item.name;
  await current.loadMedia(new media.LoadRequest(info));
}
