"use client";

import { ApiError, api, formatDay, formatTime } from "@/lib/client";
import type { AdminView, MemberRole } from "@/lib/types";

export const messageOf = (error: unknown) => (error instanceof ApiError ? error.message : "Something went wrong.");
export const send = <T,>(path: string, method: string, body: unknown) =>
  api<T>(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const field = "h-11 rounded-md border border-line bg-white px-3 text-base";
export const ROLE_NAMES: Record<MemberRole, string> = { pending: "Waiting for approval", viewer: "Can view", uploader: "Can view and upload", admin: "Admin", blocked: "Blocked" };
export const when = (iso: string) => `${formatDay(iso)}, ${formatTime(iso)}`;

export const count = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;

export type Change = (run: () => Promise<Partial<AdminView>>) => Promise<boolean>;
