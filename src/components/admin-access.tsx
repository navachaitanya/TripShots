"use client";

import { useState } from "react";
import { Check, Copy, KeyRound, Trash2, UserPlus } from "lucide-react";
import { BASE } from "@/lib/client";
import type { AdminView, PasscodeRole, SharedLink } from "@/lib/types";
import type { ActivityOf } from "./admin-details";
import { Numbers } from "./admin-people";
import { count, field, Line, Options, ROLE_NAMES, send, when, type Change } from "./admin-parts";

/** Named links, with what was done by the browsers that opened them. */
export function SharedLinks({ links, onRemove, onOpen }: { links: SharedLink[]; onRemove: (id: string) => void; onOpen: (of: ActivityOf) => void }) {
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
                <div className="mt-2"><Numbers of={l} who={l.name} onPick={(tab) => onOpen({ title: l.name, text: `Everyone who opened this link, ${count(l.browsers, "browser")}`, query: `link=${l.id}`, tab })} /></div>
                {l.folders.length > 0 && <p className="break-words text-[0.9375rem]">Created {l.folders.length === 1 ? "the folder" : "the folders"} {l.folders.join(", ")}</p>}
              </>
            ) : <p className="text-sm text-ochre">Not opened yet</p>}
          </div>
          <button type="button" onClick={() => onRemove(l.id)} className="grid size-11 shrink-0 place-items-center rounded-md text-clay hover:bg-moss" aria-label={`Stop tracking the link for ${l.name}`} title="Stop tracking"><Trash2 size="1.125rem" /></button>
        </li>
      ))}
    </ul>
  );
}

const ROLES = ["viewer", "uploader"] as const;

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
      <form className="mt-4 grid gap-4 rounded-lg border border-line bg-surface px-5 py-5 sm:px-6" onSubmit={async (e) => { e.preventDefault(); if (await run("POST", { name, role }, name.trim())) setName(""); }}>
        <Line name="Name"><input aria-label="Name" required value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="off" className={`${field} w-full max-w-md`} /></Line>
        <Line name="Access"><Options label="Access of the new person" value={role} options={ROLES.map((r) => [r, ROLE_NAMES[r]])} onChange={setRole} /></Line>
        <Line name=""><button type="submit" className="btn w-full bg-forest text-white hover:bg-forest-deep sm:w-auto"><UserPlus size="1.125rem" aria-hidden /> Create passcode</button></Line>
      </form>
      {fresh && (
        <div role="status" className="mt-4 rounded-md border border-forest bg-moss px-4 py-3">
          <p className="break-words">Passcode for <strong>{fresh.name}</strong>. Send it now, because it cannot be shown again.</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <span className="select-all font-mono text-2xl font-semibold">{fresh.code}</span>
            <button type="button" onClick={() => navigator.clipboard.writeText(message!).then(() => setCopied(true), () => {})} className="btn border border-line bg-surface hover:bg-white">{copied ? <Check size="1.125rem" aria-hidden /> : <Copy size="1.125rem" aria-hidden />} {copied ? "Message copied" : "Copy message"}</button>
          </div>
        </div>
      )}
      {people.length > 0 && (
        <ul className="mt-5 divide-y divide-line rounded-lg border border-line bg-surface">
          {people.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4 sm:px-6">
              <div className="min-w-0 flex-1 basis-44">
                <p className="break-words font-semibold">{p.name}</p>
                <p className="text-sm text-muted">{p.lastSignIn ? `Last login ${when(p.lastSignIn)}` : "Has not logged in yet"}</p>
              </div>
              <div className="max-sm:w-full"><Options label={`Access of ${p.name}`} value={p.role} options={ROLES.map((r) => [r, ROLE_NAMES[r]])} onChange={(next) => void run("PATCH", { id: p.id, role: next })} /></div>
              <div className="flex gap-2 max-sm:w-full max-sm:[&>button]:flex-1">
                <button type="button" onClick={() => run("PATCH", { id: p.id, renew: true }, p.name)} className="btn border border-line px-3.5 text-forest hover:bg-moss" aria-label={`New passcode for ${p.name}`}><KeyRound size="1.125rem" aria-hidden /> New passcode</button>
                <button type="button" onClick={() => run("DELETE", { id: p.id })} className="btn border border-line px-3.5 text-clay hover:bg-moss" aria-label={`Remove ${p.name}`}><Trash2 size="1.125rem" aria-hidden /> Remove</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {people.length > 0 && <p className="mt-2 max-w-prose text-sm text-muted">A new passcode replaces the old one and signs that person out. Removing someone also signs them out. Their photos stay.</p>}
    </section>
  );
}
