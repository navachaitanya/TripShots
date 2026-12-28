"use client";

import { useState } from "react";
import { Switch } from "radix-ui";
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
