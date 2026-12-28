"use client";

import { useState } from "react";
import { Check, Copy, KeyRound, Trash2, UserPlus } from "lucide-react";
import { BASE } from "@/lib/client";
import type { AdminView, PasscodeRole, SharedLink } from "@/lib/types";
import { count, field, ROLE_NAMES, send, when, type Change } from "./admin-parts";

/** Named links, with what was done by the browsers that opened them. */
export function SharedLinks({ links, onRemove }: { links: SharedLink[]; onRemove: (id: string) => void }) {
  if (!links.length) return <p className="mt-5 text-muted">No named links yet. Open a trip, choose Share and enter who it is for.</p>;
  return (
    <ul className="mt-5 divide-y divide-line rounded-lg border border-line bg-surface">
      {links.map((l) => (
        <li key={l.id} className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="break-words font-medium">{l.name}</p>
            <p className="text-sm text-muted">Shared {when(l.at)} by {l.own ? "you" : l.by ?? "a visitor without a name"}</p>
            {l.lastSeenAt ? (
              <>
                <p className="text-sm text-muted">Opened in {count(l.browsers, "browser")}, last active {when(l.lastSeenAt)}</p>
                <p className="mt-0.5 text-[15px]">{count(l.viewed, "file")} viewed, {l.reacted} reacted to, {l.downloaded} downloaded, {l.uploaded} uploaded</p>
                {l.folders.length > 0 && <p className="break-words text-[15px]">Created {l.folders.length === 1 ? "the folder" : "the folders"} {l.folders.join(", ")}</p>}
              </>
            ) : <p className="text-sm text-ochre">Not opened yet</p>}
          </div>
          <button type="button" onClick={() => onRemove(l.id)} className="grid size-11 shrink-0 place-items-center rounded-md text-clay hover:bg-moss" aria-label={`Stop tracking the link for ${l.name}`} title="Stop tracking"><Trash2 size={18} /></button>
        </li>
      ))}
    </ul>
  );
}

const ROLES = ["uploader", "viewer"] as const;

/** One passcode per person, so a login says who it is. */
export function PersonalPasscodes({ people, change }: { people: AdminView["people"]; change: Change }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState<PasscodeRole>("uploader");
  const [fresh, setFresh] = useState<{ name: string; code: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const run = (method: string, body: object, who = "") => {
    setFresh(null);
    setCopied(false);
    return change(async () => {
      const { code, ...rest } = await send<{ people: AdminView["people"]; code?: string | null }>("admin/people", method, body);
      if (code) setFresh({ name: who, code });
      return rest;
    });
  };
  const message = fresh && `TripShots: ${location.origin}${BASE}/\nYour passcode: ${fresh.code}`;

  return (
    <section aria-labelledby="personal" className="mt-10">
      <h2 id="personal" className="text-xl font-bold tracking-tight">Personal passcodes</h2>
      <p className="mt-1 max-w-prose text-muted">Give each friend their own passcode to see by name who views, reacts, downloads and uploads.</p>
      <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={async (e) => { e.preventDefault(); if (await run("POST", { name, role }, name.trim())) setName(""); }}>
        <div className="min-w-0 flex-1 basis-60">
          <label htmlFor="person-name" className="mb-1.5 block font-medium">Name</label>
          <input id="person-name" required value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="off" className={`${field} w-full`} />
        </div>
        <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as PasscodeRole)} className={field}>
          {ROLES.map((r) => <option key={r} value={r}>{ROLE_NAMES[r]}</option>)}
        </select>
        <button type="submit" className="btn bg-forest text-white hover:bg-forest-deep"><UserPlus size={18} aria-hidden /> Create passcode</button>
      </form>
      {fresh && (
        <div role="status" className="mt-4 rounded-md border border-forest bg-moss px-4 py-3">
          <p className="break-words">Passcode for <strong>{fresh.name}</strong>. Send it now, because it cannot be shown again.</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <span className="select-all font-mono text-2xl font-semibold">{fresh.code}</span>
            <button type="button" onClick={() => navigator.clipboard.writeText(message!).then(() => setCopied(true), () => {})} className="btn border border-line bg-surface hover:bg-white">{copied ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />} {copied ? "Message copied" : "Copy message"}</button>
          </div>
        </div>
      )}
      {people.length > 0 && (
        <ul className="mt-5 divide-y divide-line rounded-lg border border-line bg-surface">
          {people.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-1 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1 basis-44">
                <p className="break-words font-medium">{p.name}</p>
                <p className="text-sm text-muted">{p.lastSignIn ? `Last login ${when(p.lastSignIn)}` : "Has not logged in yet"}</p>
              </div>
              <select aria-label={`Role of ${p.name}`} value={p.role} onChange={(e) => run("PATCH", { id: p.id, role: e.target.value })} className={field}>
                {ROLES.map((r) => <option key={r} value={r}>{ROLE_NAMES[r]}</option>)}
              </select>
              <button type="button" onClick={() => run("PATCH", { id: p.id, renew: true }, p.name)} className="grid size-11 place-items-center rounded-md text-forest hover:bg-moss" aria-label={`New passcode for ${p.name}`} title="New passcode"><KeyRound size={18} /></button>
              <button type="button" onClick={() => run("DELETE", { id: p.id })} className="grid size-11 place-items-center rounded-md text-clay hover:bg-moss" aria-label={`Remove ${p.name}`} title="Remove"><Trash2 size={18} /></button>
            </li>
          ))}
        </ul>
      )}
      {people.length > 0 && <p className="mt-2 max-w-prose text-sm text-muted">A new passcode replaces the old one and signs that person out. Removing someone also signs them out. Their photos stay.</p>}
    </section>
  );
}
