"use client";

import { useId, useState } from "react";
import { Switch } from "radix-ui";
import { ChevronRight } from "lucide-react";
import { ApiError, api, formatDay, formatTime } from "@/lib/client";
import type { AdminView, MemberRole } from "@/lib/types";

export const messageOf = (error: unknown) => (error instanceof ApiError ? error.message : "Something went wrong.");
export const send = <T,>(path: string, method: string, body: unknown) =>
  api<T>(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const field = "h-11 rounded-md border border-line bg-white px-3 text-base";
export const ROLE_NAMES: Record<MemberRole, string> = { pending: "Waiting for approval", viewer: "Can view", uploader: "Can view and upload", admin: "Admin", blocked: "Blocked" };
export const when = (iso: string) => `${formatDay(iso)}, ${formatTime(iso)}`;

export const count = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;

type ToggleProps = { on: boolean; disabled?: boolean; onChange: (on: boolean) => Promise<boolean> } & ({ label: string; labelledBy?: never } | { labelledBy: string; label?: never });

export function Toggle({ on, disabled = false, onChange, label, labelledBy }: ToggleProps) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex shrink-0 items-center gap-2.5 pt-0.5">
      <span className="text-sm font-semibold text-muted" aria-hidden>{on ? "On" : "Off"}</span>
      <Switch.Root checked={on} disabled={disabled || busy} aria-label={label} aria-labelledby={labelledBy} onCheckedChange={async (next) => { setBusy(true); await onChange(next); setBusy(false); }} className="relative h-8 w-14 rounded-full bg-[#8f917c] transition-colors after:absolute after:-inset-1.5 disabled:opacity-45 data-[state=checked]:bg-forest">
        <Switch.Thumb className="block size-6 translate-x-1 rounded-full bg-white transition-transform data-[state=checked]:translate-x-7" />
      </Switch.Root>
    </div>
  );
}

export type Change = (run: () => Promise<Partial<AdminView>>) => Promise<boolean>;

/** Buttons of which exactly one is on, joined in one row. Phones get equal columns; `many` is for a long list. */
export function Options<T extends string>({ label, value, options, onChange, many = false }: { label: string; value: T; options: (readonly [T, string])[]; onChange: (value: T) => void; many?: boolean }) {
  const layout = many ? "grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]"
    : `${options.length === 3 ? "grid-cols-3" : "grid-cols-2 [&>:last-child:nth-child(odd)]:col-span-2"} sm:inline-flex`;
  return (
    <div role="group" aria-label={label} className={`grid gap-1 rounded-md border border-line bg-sand p-1 ${layout}`}>
      {options.map(([key, name]) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => key !== value && onChange(key)} className={`min-h-11 min-w-0 break-words rounded-sm px-2 py-1 text-[0.9375rem] font-semibold leading-tight sm:px-3.5 ${key === value ? "bg-forest text-white" : "text-ink hover:bg-moss"}`}>{name}</button>
      ))}
    </div>
  );
}

/** A name on the left and its buttons on the right. Under each other on phones. */
export const Line = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <div className="grid gap-1.5 lg:grid-cols-[6.5rem_minmax(0,1fr)] lg:items-start lg:gap-4">
    <p className="text-[0.9375rem] font-semibold text-muted lg:pt-3.5" aria-hidden>{name}</p>
    <div className="min-w-0">{children}</div>
  </div>
);

/** A row that opens and closes. `action` stays visible and is not part of the button. */
export function Collapsible({ title, note, action, startOpen = false, children }: { title: string; note?: string; action?: React.ReactNode; startOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  const id = useId();
  return (
    <div>
      <div className="flex items-center gap-3 pr-4">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex min-h-14 min-w-0 flex-1 items-center gap-2.5 rounded-md px-4 py-2 text-left hover:bg-moss">
          <ChevronRight size="1.125rem" className={`shrink-0 text-muted transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`} aria-hidden />
          <span className="min-w-0"><span className="block break-words font-semibold">{title}</span>{note && <span className="block break-words text-sm text-muted">{note}</span>}</span>
        </button>
        {action}
      </div>
      <div id={id} hidden={!open}>{open && children}</div>
    </div>
  );
}

/** A number that opens what is behind it. */
export function Tile({ label, value, extra, pressed, onClick }: { label: string; value: number; extra?: string | null; pressed?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={pressed} onClick={onClick} className={`group flex w-full items-start justify-between gap-2 rounded-lg border px-4 py-4 text-left sm:px-5 ${pressed ? "border-forest bg-moss" : "border-line bg-surface hover:border-forest hover:bg-moss"}`}>
      <span className="min-w-0">
        <span className="block text-[0.9375rem] font-medium text-muted">{label}</span>
        <span className="mt-1 block text-3xl font-bold tabular-nums tracking-tight">{value.toLocaleString()}</span>
        {extra && <span className="block text-sm text-muted">{extra}</span>}
      </span>
      <ChevronRight size="1.125rem" className="mt-0.5 shrink-0 text-muted group-hover:text-forest" aria-hidden />
    </button>
  );
}
