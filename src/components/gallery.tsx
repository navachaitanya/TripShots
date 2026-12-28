"use client";

import { useEffect, useRef, useState } from "react";
import { Film, Image as ImageIcon, Play } from "lucide-react";
import { formatDay, formatTime, previewUrl } from "@/lib/client";
import type { Item } from "@/lib/types";

export function Gallery({ items, onOpen }: { items: Item[]; onOpen: (index: number) => void }) {
  const days: { day: string; entries: { item: Item; index: number }[] }[] = [];
  items.forEach((item, index) => {
    const day = formatDay(item.uploadedAt);
    if (days.at(-1)?.day !== day) days.push({ day, entries: [] });
    days.at(-1)!.entries.push({ item, index });
  });

  return (
    <div className="grid gap-8">
      {days.map(({ day, entries }) => (
        <section key={day}>
          <h2 className="mb-3 font-sans text-[15px] font-semibold text-muted">Added {/^(Today|Yesterday)$/.test(day) ? day.toLowerCase() : day}</h2>
          <ul className="grid grid-cols-2 gap-x-2 gap-y-4 sm:grid-cols-3 sm:gap-x-3 lg:grid-cols-4 2xl:grid-cols-6">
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
          </ul>
        </section>
      ))}
    </div>
  );
}

const RETRY_MS = [4000, 10_000, 25_000, 60_000];

/** Drive takes a moment to make previews of new files, so try again a few times. */
function Thumb({ item }: { item: Item }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const Icon = item.kind === "video" ? Film : ImageIcon;

  return (
    <span className="relative grid aspect-square place-items-center overflow-hidden rounded-sm bg-[#e6ddcb]">
      {state !== "ready" && <Icon size={28} className="text-muted" aria-hidden />}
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
        <span className="absolute bottom-2 left-2 grid size-8 place-items-center rounded-full bg-night/80 text-white"><Play size={15} fill="currentColor" aria-hidden /></span>
      )}
    </span>
  );
}
