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

/** Buttons of which exactly one is on. */
export function Options<T extends string>({ label, value, options, onChange, className = "" }: { label: string; value: T; options: (readonly [T, string])[]; onChange: (value: T) => void; className?: string }) {
  return (
    <div role="group" aria-label={label} className={`flex flex-wrap gap-1.5 ${className}`}>
      {options.map(([key, name]) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => key !== value && onChange(key)} className={`min-h-11 max-w-full break-words rounded-md border px-3.5 py-1.5 text-[15px] font-semibold ${key === value ? "border-forest bg-forest text-white" : "border-line bg-white text-ink hover:bg-moss"}`}>{name}</button>
      ))}
    </div>
  );
}

/** A row that opens and closes. `action` stays visible and is not part of the button. */
export function Collapsible({ title, note, action, startOpen = false, children }: { title: string; note?: string; action?: React.ReactNode; startOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  const id = useId();
  return (
    <div>
      <div className="flex items-center gap-3 pr-4">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex min-h-14 min-w-0 flex-1 items-center gap-2.5 rounded-md px-4 py-2 text-left hover:bg-moss">
          <ChevronRight size={18} className={`shrink-0 text-muted transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`} aria-hidden />
          <span className="min-w-0"><span className="block break-words font-semibold">{title}</span>{note && <span className="block break-words text-sm text-muted">{note}</span>}</span>
        </button>
        {action}
      </div>
      <div id={id} hidden={!open}>{open && children}</div>
    </div>
  );
}
