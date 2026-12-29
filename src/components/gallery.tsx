"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Download, Film, Image as ImageIcon, Play } from "lucide-react";
import { formatDay, formatSize, formatTime, mediaUrl, previewUrl } from "@/lib/client";
import { extensionOf, SORTS, type Sort } from "@/lib/sort";
import type { Item } from "@/lib/types";
import { SocialLine, socialText } from "./reactions";

export type Layout = "thumbnails" | "list";

/** `selected` is null while nothing is being selected. Files that are `locked` can only be viewed. */
type Selection = { locked: (item: Item) => boolean; selected: Set<string> | null; onToggle: (ids: string[], on: boolean) => void };
type Social = { onPeople: (item: Item) => void };

const dayName = (day: string) => (/^(Today|Yesterday)$/.test(day) ? day.toLowerCase() : day);

/** The heading that a file belongs under in this order. */
function headingOf(item: Item, sort: Sort): string {
  if (sort.by === "added") return `Added ${dayName(formatDay(item.uploadedAt))}`;
  if (sort.by === "taken") return `Taken ${dayName(formatDay(item.date ?? item.uploadedAt))}`;
  if (sort.by === "namedate") return item.date ? `Dated ${dayName(formatDay(item.date))}` : "No date in the file name";
  if (sort.by === "type") return `${item.kind === "video" ? "Videos" : "Photos"}${extensionOf(item.name) && `, ${extensionOf(item.name)}`}`;
  return `${SORTS[sort.by].label}, ${SORTS[sort.by][sort.dir === "asc" ? "up" : "down"].replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}`;
}
const inTile = (item: Item, sort: Sort) => (sort.by === "size" ? formatSize(item.size) : formatTime(item.date ?? item.uploadedAt));
const byFileName = (sort: Sort) => sort.by === "name" || sort.by === "number" || sort.by === "namedate";

export function Gallery({ items, sort, layout, onOpen, locked, selected, onToggle, onPeople }: { items: Item[]; sort: Sort; layout: Layout; onOpen: (index: number) => void } & Selection & Social) {
  const days: { day: string; entries: { item: Item; index: number }[] }[] = [];
  items.forEach((item, index) => {
    const day = headingOf(item, sort);
    if (days.at(-1)?.day !== day) days.push({ day, entries: [] });
    days.at(-1)!.entries.push({ item, index });
  });

  return (
    <div className="grid gap-8">
      {days.map(({ day, entries }) => (
        <section key={day} className="min-w-0">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-sans text-[0.9375rem] font-semibold text-muted">{day}</h2>
            {selected && <DayToggle ids={entries.filter(({ item }) => !locked(item)).map(({ item }) => item.id)} selected={selected} onToggle={onToggle} />}
          </div>
          {layout === "list" ? <Rows entries={entries} onOpen={onOpen} locked={locked} selected={selected} onToggle={onToggle} onPeople={onPeople} /> : <ul className="grid grid-cols-2 gap-x-2 gap-y-4 sm:grid-cols-3 sm:gap-x-3 lg:grid-cols-4 2xl:grid-cols-5 min-[120rem]:grid-cols-6">
            {entries.map(({ item, index }) => (
              <li key={item.id}>
                <button type="button" {...action(item, index, { locked, selected, onToggle, onOpen })} className="group block w-full text-left disabled:opacity-45">
                  <Thumb item={item} picked={selected && !locked(item) ? selected.has(item.id) : undefined} />
                  <span className="mt-1.5 flex items-baseline justify-between gap-2 px-0.5 text-sm">
                    <span className="truncate font-medium">{byFileName(sort) ? item.name : (item.uploader ?? "From Drive")}</span>
                    {!byFileName(sort) && <span className="shrink-0 text-muted">{inTile(item, sort)}</span>}
                  </span>
                </button>
                <SocialLine item={item} onPeople={selected ? null : onPeople} />
              </li>
            ))}
          </ul>}
        </section>
      ))}
    </div>
  );
}

/** A tile opens the file, or selects it while selecting. */
function action(item: Item, index: number, { locked, selected, onToggle, onOpen }: Selection & { onOpen: (index: number) => void }) {
  const about = `${item.kind} ${item.name}, added by ${item.uploader ?? "the owner"}`;
  if (!selected) return { onClick: () => onOpen(index), "aria-label": `Open ${about}, ${socialText(item)}` };
  if (locked(item)) return { disabled: true, "aria-label": `Downloads are turned off for ${about}` };
  const on = selected.has(item.id);
  return { onClick: () => onToggle([item.id], !on), "aria-pressed": on, "aria-label": `Select ${about}` };
}

function DayToggle({ ids, selected, onToggle }: { ids: string[]; selected: Set<string>; onToggle: Selection["onToggle"] }) {
  if (!ids.length) return null;
  const all = ids.every((id) => selected.has(id));
  return <button type="button" onClick={() => onToggle(ids, !all)} className="-my-2.5 min-h-11 shrink-0 rounded-md px-2.5 text-[0.9375rem] font-semibold text-forest hover:bg-moss">{all ? "Deselect group" : "Select group"}</button>;
}

function Rows({ entries, onOpen, locked, selected, onToggle, onPeople }: { entries: { item: Item; index: number }[]; onOpen: (index: number) => void } & Selection & Social) {
  return (
    <ul className="divide-y divide-line rounded-md border border-line bg-surface">
      {entries.map(({ item, index }) => (
        <li key={item.id} className="flex items-center gap-1 pr-2">
          <div className="min-w-0 flex-1">
          <button type="button" {...action(item, index, { locked, selected, onToggle, onOpen })} className="group flex w-full min-w-0 disabled:opacity-45 items-center gap-3.5 rounded-md p-2.5 pb-1 text-left hover:bg-moss">
            <span className="w-14 shrink-0"><Thumb item={item} small picked={selected && !locked(item) ? selected.has(item.id) : undefined} /></span>
            <span className="grid min-w-0 flex-1 gap-x-6 lg:grid-cols-[minmax(0,1fr)_10rem_5.500rem_5.500rem] lg:items-center">
              <span className="min-w-0 truncate font-medium">{item.name}</span>
              <span className="truncate text-sm text-muted">{item.uploader ?? "From Drive"}<span className="lg:hidden"> · {formatTime(item.uploadedAt)} · {formatSize(item.size)}</span></span>
              <time dateTime={item.uploadedAt} className="hidden text-sm text-muted lg:block">{formatTime(item.uploadedAt)}</time>
              <span className="hidden text-right text-sm tabular-nums text-muted lg:block">{formatSize(item.size)}</span>
            </span>
          </button>
          <div className="pl-[4.875rem]"><SocialLine item={item} onPeople={selected ? null : onPeople} /></div>
          </div>
          {!selected && !locked(item) && <a href={`${mediaUrl(item.id)}?download`} download={item.name} className="grid size-11 shrink-0 place-items-center rounded-md text-forest hover:bg-moss" aria-label={`Download original of ${item.name}`}><Download size="1.1875rem" /></a>}
        </li>
      ))}
    </ul>
  );
}

const RETRY_MS = [4000, 10_000, 25_000, 60_000];

/** Drive takes a moment to make previews of new files, so try again a few times. */
function Thumb({ item, small = false, picked }: { item: Item; small?: boolean; picked?: boolean }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const Icon = item.kind === "video" ? Film : ImageIcon;
  const source = (size: 480 | 800 | 1280) => `${previewUrl(item.id, size)}${attempt ? `&try=${attempt}` : ""}`;

  return (
    <span className="relative grid aspect-square place-items-center overflow-hidden rounded-sm bg-[#e6ddcb]">
      {picked !== undefined && (
        <span className={`absolute inset-0 z-[1] rounded-sm ${picked ? "border-[3px] border-forest bg-forest/20" : ""}`}>
          <span className={`absolute grid place-items-center rounded-full border-2 border-white ${small ? "right-0.5 top-0.5 size-5" : "right-1.5 top-1.5 size-7"} ${picked ? "bg-forest text-white" : "bg-night/40"}`}>{picked && <Check size={small ? 12 : 16} strokeWidth={3} aria-hidden />}</span>
        </span>
      )}
      {state !== "ready" && <Icon size={small ? 20 : 28} className="text-muted" aria-hidden />}
      {state !== "missing" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={attempt}
          // A preview's size is its longer side and the tile is square, so what counts is the shorter side: about three quarters.
          srcSet={([[480, 360], [800, 600], [1280, 960]] as const).map(([size, short]) => `${source(size)} ${short}w`).join(", ")}
          sizes={small ? "4rem" : "(min-width: 120rem) 15vw, (min-width: 96rem) 17vw, (min-width: 64rem) 21vw, (min-width: 48rem) 24vw, (min-width: 40rem) 32vw, 48vw"}
          src={source(480)}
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
