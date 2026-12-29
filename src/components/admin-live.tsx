"use client";

import { Film, Image as ImageIcon } from "lucide-react";
import { formatDuration, formatSize } from "@/lib/client";
import type { LiveEvent, LiveView } from "@/lib/types";
import { count, Tile, when } from "./admin-parts";
import { LOOK } from "./reactions";

const card = "divide-y divide-line rounded-lg border border-line bg-surface";
const speed = (rate: number) => `${formatSize(rate)}/s`;
const whoOf = (p: { name: string | null; device: string }) => p.name ?? (p.device || "Someone");

const timeLeft = (bytes: number, rate: number) => (rate && bytes ? `${formatDuration(bytes / rate)} left` : null);

/** Whether an update of the site would interrupt someone. */
function UpdateAdvice({ workload: w }: { workload: LiveView["workload"] }) {
  const busy = [w.uploading > 0 && `${w.uploading} uploading`, w.downloading > 0 && `${w.downloading} downloading`, w.playing > 0 && `${w.playing} playing a video`].filter(Boolean).join(", ");
  return (
    <div role="status" className={`mt-4 rounded-md border px-4 py-3 ${busy ? "border-ochre bg-surface" : "border-forest bg-moss"}`}>
      <p className="font-semibold">{busy ? "Better wait before updating the site" : "Good time to update the site"}</p>
      <p className="text-[0.9375rem] text-muted">
        {busy ? `${busy}.${w.uploading ? (w.secondsLeft === null ? " The time left is not known yet." : ` The uploads need ${formatDuration(w.secondsLeft)} more.`) : ""} The update script waits for them by itself.` : "Nobody is uploading, downloading or playing a video."}
      </p>
    </div>
  );
}

/** The numbers at a glance, for the first page after signing in. */
export type LivePlace = "visitors" | "live-uploads" | "live-watching" | "live-downloads";

export function LiveTiles({ live, onPick }: { live: LiveView; onPick: (place: LivePlace) => void }) {
  const uploading = live.uploads.filter((u) => u.left || u.files.length);
  const left = uploading.reduce((sum, u) => sum + Math.max(u.left, u.files.length), 0);
  const failed = live.uploads.reduce((sum, u) => sum + u.failed, 0);
  const videos = live.watching.filter((w) => w.kind === "video");
  const playing = videos.filter((w) => w.playing).length;
  const tiles: [string, number, string | null, LivePlace][] = [
    ["On the site", live.online, null, "visitors"],
    ["Uploading", uploading.length, [left > 0 && `${count(left, "file")} to go`, live.up > 0 && speed(live.up), failed > 0 && `${failed} failed`].filter(Boolean).join(", ") || null, "live-uploads"],
    ["Videos open", videos.length, videos.length ? `${playing} playing` : null, "live-watching"],
    ["Photos open", live.watching.length - videos.length, null, "live-watching"],
    ["Downloads", live.downloads.length, live.downloads.length && live.down > 0 ? speed(live.down) : null, "live-downloads"],
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
      {tiles.map(([label, n, extra, place]) => <Tile key={label} label={label} value={n} extra={extra} onClick={() => onPick(place)} />)}
    </div>
  );
}

function Bar({ done, total, label }: { done: number; total: number; label: string }) {
  const percent = total ? Math.min(100, Math.floor((done / total) * 100)) : 0;
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="mt-1.5 h-1.5 overflow-hidden rounded-sm bg-line">
      <div className="h-full bg-forest transition-[width] duration-500" style={{ width: `${percent}%` }} />
    </div>
  );
}

function Block({ id, title, empty, children }: { id?: string; title: string; empty: string | null; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-10 scroll-mt-24 md:scroll-mt-6">
      <h2 className="text-xl font-bold tracking-tight">{title}</h2>
      {empty ? <p className="mt-2 text-muted">{empty}</p> : <ul className={`mt-4 ${card}`}>{children}</ul>}
    </section>
  );
}

export function Live({ live, onPick }: { live: LiveView; onPick: (place: LivePlace) => void }) {
  return (
    <>
      {live.database === null && <p role="alert" className="mb-4 rounded-md border border-clay bg-surface px-4 py-3 font-semibold text-clay">The database does not answer, so views, reactions and names are not counted now. Photos and uploads still work. Check the log on the server.</p>}
      <LiveTiles live={live} onPick={onPick} />
      <UpdateAdvice workload={live.workload} />

      <Block id="live-uploads" title="Uploads in progress" empty={live.uploads.length ? null : "Nobody is uploading right now."}>
        {live.uploads.map((u, i) => (
          <li key={i} className="px-4 py-3.5 sm:px-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6">
              <p className="min-w-0 break-words font-medium">{whoOf(u)}{u.name && u.device && <span className="text-sm font-normal text-muted"> · {u.device}</span>}</p>
              <p className="text-sm tabular-nums text-muted">{[u.rate > 0 && speed(u.rate), timeLeft(u.bytesLeft, u.rate)].filter(Boolean).join(", ")}</p>
            </div>
            {u.total > 0 && (
              <>
                <p className="mt-0.5 text-[0.9375rem] tabular-nums">{u.total - u.left} of {count(u.total, "file")} done{u.bytesLeft > 0 && `, ${formatSize(u.bytesLeft)} to go`}</p>
                <Bar done={u.total - u.left} total={u.total} label={`Files of ${whoOf(u)}`} />
              </>
            )}
            {u.failed > 0 && <p className="mt-1.5 text-sm font-semibold text-clay">{count(u.failed, "file")} failed. Ask {u.name ?? "this person"} to open the Upload page and try again.</p>}
            {u.files.length > 0 && (
              <ul className="mt-3 grid gap-2.5">
                {u.files.map((f, n) => (
                  <li key={n} className="text-sm">
                    <span className="flex justify-between gap-4"><span className="min-w-0 truncate">{f.name}</span><span className={`shrink-0 tabular-nums ${f.stalled ? "font-semibold text-ochre" : "text-muted"}`}>{f.stalled ? "Paused, " : ""}{formatSize(f.received)} of {formatSize(f.size)}</span></span>
                    <Bar done={f.received} total={f.size} label={f.name} />
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </Block>

      <Block id="live-watching" title="Watching now" empty={live.watching.length ? null : "Nobody has a photo or video open."}>
        {live.watching.map((w, i) => {
          const Icon = w.kind === "video" ? Film : ImageIcon;
          return (
            <li key={i} className="flex items-center gap-3.5 px-4 py-3 sm:px-5">
              <Icon size="1.1875rem" className="shrink-0 text-muted" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="break-words font-medium">{whoOf(w)}{w.name && <span className="text-sm font-normal text-muted"> · {w.device}</span>}</p>
                <p className="truncate text-sm text-muted">{w.file}</p>
              </div>
              <span className={`shrink-0 text-sm ${w.playing ? "font-semibold text-forest" : "text-muted"}`}>{w.kind === "photo" ? "Photo" : w.playing ? "Playing" : "Video paused"}</span>
            </li>
          );
        })}
      </Block>

        <Block id="live-downloads" title="Downloads in progress" empty={live.downloads.length ? null : "Nobody is downloading right now."}>
          {live.downloads.map((d, i) => (
            <li key={i} className="px-4 py-3 sm:px-5">
              <p className="break-words font-medium">{whoOf(d)}</p>
              <p className="flex justify-between gap-4 text-sm text-muted"><span className="min-w-0 truncate">{d.file}{d.files > 1 && ` (${count(d.files, "file")})`}</span><span className="shrink-0 tabular-nums">{formatSize(d.sent)} of {formatSize(d.size)}</span></p>
              <Bar done={d.sent} total={d.size} label={d.file} />
            </li>
          ))}
        </Block>

      {live.copies.length > 0 && (
        <Block title="Videos being prepared" empty={null}>
          {live.copies.map((c, i) => (
            <li key={i} className="px-4 py-3 text-sm sm:px-5">
              <p className="flex justify-between gap-4"><span className="min-w-0 truncate">{c.name}</span><span className="shrink-0 text-muted">{c.state === "waiting" ? "Waiting" : `${c.percent}%`}</span></p>
              <Bar done={c.percent} total={100} label={c.name} />
            </li>
          ))}
        </Block>
      )}

      <Block title="Recent activity" empty={live.events.length ? null : "Nothing has happened yet."}>
        {live.events.map((e, i) => (
          <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-6 px-4 py-2.5 sm:px-5">
            <p className="min-w-0 break-words"><span className="font-medium">{whoOf(e)}</span> {sentence(e)}</p>
            <time dateTime={e.at} className="text-sm text-muted">{when(e.at)}</time>
          </li>
        ))}
      </Block>

      {(live.drive || live.disk || live.database !== null) && (
        <section className="mt-10">
          <h2 className="text-xl font-bold tracking-tight">Storage</h2>
          <ul className={`mt-4 ${card}`}>
            {live.drive && <Space label="Google Drive" used={live.drive.used} total={live.drive.limit} />}
            {live.database !== null && <Space label="Database" used={live.database} total={null} />}
            {live.disk && <Space label="Server disk" used={live.disk.total - live.disk.free} total={live.disk.total} />}
          </ul>
        </section>
      )}
    </>
  );
}

function sentence(e: LiveEvent): string {
  const one = e.n === 1 && e.detail;
  switch (e.what) {
    case "visited": return "opened the site";
    case "viewed": return one ? `viewed ${e.detail}` : `viewed ${count(e.n, "file")}`;
    case "reacted": return one ? `reacted ${e.reaction ? LOOK[e.reaction].emoji : ""} to ${e.detail}` : `reacted to ${count(e.n, "file")}`;
    case "uploaded": return one ? `uploaded ${e.detail}` : `uploaded ${count(e.n, "file")}`;
    case "downloaded": return one ? `downloaded ${e.detail}` : `downloaded ${count(e.n, "file")}`;
    case "folder": return one ? `created the folder ${e.detail}` : `created ${count(e.n, "folder")}`;
  }
}

function Space({ label, used, total }: { label: string; used: number; total: number | null }) {
  const low = total !== null && total - used < Math.min(5e9, total * 0.1);
  return (
    <li className="px-4 py-3.5 sm:px-5">
      <p className="flex flex-wrap justify-between gap-x-4"><span className="font-medium">{label}</span><span className={`tabular-nums ${low ? "font-semibold text-clay" : "text-muted"}`}>{total === null ? `${formatSize(used)} used` : `${formatSize(total - used)} free of ${formatSize(total)}`}</span></p>
      {total !== null && <Bar done={used} total={total} label={`${label} used`} />}
    </li>
  );
}
