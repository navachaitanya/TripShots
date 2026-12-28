"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Film, Image as ImageIcon, Play } from "lucide-react";
import { formatDay, formatSize, formatTime, mediaUrl, previewUrl } from "@/lib/client";
import type { Item } from "@/lib/types";

export type Layout = "thumbnails" | "list";

export function Gallery({ items, layout, onOpen }: { items: Item[]; layout: Layout; onOpen: (index: number) => void }) {
  const days: { day: string; entries: { item: Item; index: number }[] }[] = [];
  items.forEach((item, index) => {
    const day = formatDay(item.uploadedAt);
    if (days.at(-1)?.day !== day) days.push({ day, entries: [] });
    days.at(-1)!.entries.push({ item, index });
  });

  return (
    <div className="grid gap-8">
      {days.map(({ day, entries }) => (
        <section key={day} className="min-w-0">
          <h2 className="mb-3 font-sans text-[15px] font-semibold text-muted">Added {/^(Today|Yesterday)$/.test(day) ? day.toLowerCase() : day}</h2>
          {layout === "list" ? <Rows entries={entries} onOpen={onOpen} /> : <ul className="grid grid-cols-2 gap-x-2 gap-y-4 sm:grid-cols-3 sm:gap-x-3 lg:grid-cols-4 2xl:grid-cols-6">
            {entries.map(({ item, index }) => (
              <li key={item.id}>
                <button type="button" onClick={() => onOpen(index)} className="group block w-full text-left" aria-label={`Open ${item.kind} ${item.name}, added by ${item.uploader ?? "the owner"}`}>
                  <Thumb item={item} />
                  <span className="mt-1.5 flex items-baseline justify-between gap-2 px-0.5 text-sm">
                    <span className="truncate font-medium">{item.uploader ?? "From Drive"}</span>
                    <time dateTime={item.uploadedAt} className="shrink-0 text-muted">{formatTime(item.uploadedAt)}</time>
                  </span>
                </button>
              </li>
            ))}
          </ul>}
        </section>
      ))}
    </div>
  );
}

function Rows({ entries, onOpen }: { entries: { item: Item; index: number }[]; onOpen: (index: number) => void }) {
  return (
    <ul className="divide-y divide-line rounded-md border border-line bg-surface">
      {entries.map(({ item, index }) => (
        <li key={item.id} className="flex items-center gap-1 pr-2">
          <button type="button" onClick={() => onOpen(index)} className="group flex min-w-0 flex-1 items-center gap-3.5 rounded-md p-2.5 text-left hover:bg-moss" aria-label={`Open ${item.kind} ${item.name}, added by ${item.uploader ?? "the owner"}`}>
            <span className="w-14 shrink-0"><Thumb item={item} small /></span>
            <span className="grid min-w-0 flex-1 gap-x-6 lg:grid-cols-[minmax(0,1fr)_10rem_5.500rem_5.500rem] lg:items-center">
              <span className="truncate font-medium">{item.name}</span>
              <span className="truncate text-sm text-muted">{item.uploader ?? "From Drive"}<span className="lg:hidden"> · {formatTime(item.uploadedAt)} · {formatSize(item.size)}</span></span>
              <time dateTime={item.uploadedAt} className="hidden text-sm text-muted lg:block">{formatTime(item.uploadedAt)}</time>
              <span className="hidden text-right text-sm tabular-nums text-muted lg:block">{formatSize(item.size)}</span>
            </span>
          </button>
          <a href={`${mediaUrl(item.id)}?download`} download={item.name} className="grid size-11 shrink-0 place-items-center rounded-md text-forest hover:bg-moss" aria-label={`Download original of ${item.name}`}><Download size={19} /></a>
        </li>
      ))}
    </ul>
  );
}

const RETRY_MS = [4000, 10_000, 25_000, 60_000];

/** Drive takes a moment to make previews of new files, so try again a few times. */
function Thumb({ item, small = false }: { item: Item; small?: boolean }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const Icon = item.kind === "video" ? Film : ImageIcon;

  return (
    <span className="relative grid aspect-square place-items-center overflow-hidden rounded-sm bg-[#e6ddcb]">
      {state !== "ready" && <Icon size={small ? 20 : 28} className="text-muted" aria-hidden />}
      {state !== "missing" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={attempt}
          src={`${previewUrl(item.id, 480)}${attempt ? `&try=${attempt}` : ""}`}
          alt=""
          loading="lazy"
          decoding="async"
          className={`absolute inset-0 size-full object-cover transition duration-300 group-hover:scale-[1.03] ${state === "ready" ? "" : "opacity-0"}`}
          onLoad={() => setState("ready")}
          onError={() => {
            setState("missing");
            if (attempt < RETRY_MS.length) {
              timer.current = setTimeout(() => { setAttempt(attempt + 1); setState("loading"); }, RETRY_MS[attempt]);
            }
          }}
        />
      )}
      {item.kind === "video" && (
        <span className={`absolute grid place-items-center ${small ? "bottom-1 left-1 size-5" : "bottom-2 left-2 size-8"} rounded-full bg-night/80 text-white`}><Play size={small ? 9 : 15} fill="currentColor" aria-hidden /></span>
      )}
    </span>
  );
}
