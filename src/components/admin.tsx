"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Switch } from "radix-ui";
import { LogOut, Trash2, UserPlus } from "lucide-react";
import { api, ApiError, formatDay, formatTime } from "@/lib/client";
import type { AdminView, MemberRole } from "@/lib/types";
import { Loader, Logo } from "./brand";

const messageOf = (error: unknown) => (error instanceof ApiError ? error.message : "Something went wrong.");
const send = <T,>(path: string, method: string, body: unknown) =>
  api<T>(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const field = "h-11 rounded-md border border-line bg-white px-3 text-base";
const ROLE_NAMES: Record<MemberRole, string> = { pending: "Waiting for approval", viewer: "Can view", uploader: "Can view and upload", admin: "Admin", blocked: "Blocked" };

export function Admin() {
  const [view, setView] = useState<AdminView | null>(null);
  const [state, setState] = useState<"loading" | "sign-in" | "ready" | "failed">("loading");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setView(await api<AdminView>("admin"));
      setState("ready");
    } catch (cause) {
      if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) return setState("sign-in");
      setError(messageOf(cause));
      setState("failed");
    }
  }, []);
  useEffect(() => void load(), [load]);

  const change = useCallback(async (run: () => Promise<Partial<AdminView>>) => {
    setError(null);
    try {
      const changed = await run();
      setView((old) => old && { ...old, ...changed });
      return true;
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) setState("sign-in");
      setError(messageOf(cause));
      return false;
    }
  }, []);

  if (state === "loading") return <main className="grid min-h-dvh place-content-center"><Loader label="Opening the admin page" /></main>;
  if (state === "failed") {
    return (
      <main className="mx-auto max-w-md px-5 py-16">
        <Logo />
        <h1 className="mt-10 text-3xl font-bold tracking-tight">The admin page could not be loaded</h1>
        <p className="mt-2 text-muted">{error}</p>
        <button type="button" onClick={load} className="btn mt-5 bg-forest text-white hover:bg-forest-deep">Try again</button>
      </main>
    );
  }
  if (state === "sign-in" || !view) return <SignIn onDone={() => { setError(null); load(); }} />;

  const patch = (body: object) => change(() => send<AdminView>("admin", "PATCH", body));
  const open = !view.passcode.enabled && !view.google.enabled;

  return (
    <main className="mx-auto max-w-3xl px-4 pb-24 pt-6 md:px-6 md:pt-9">
      <div className="flex items-center justify-between gap-4">
        <Link href="/" className="rounded-sm" aria-label="TripShots home"><Logo /></Link>
        <button type="button" className="btn px-3 text-forest hover:bg-moss" onClick={async () => { await api("session", { method: "DELETE" }).catch(() => {}); setView(null); setState("sign-in"); }}><LogOut size={18} aria-hidden /> Sign out</button>
      </div>
      <h1 className="mt-8 text-3xl font-bold tracking-tight md:text-4xl">Admin</h1>
      <p className={`mt-2 ${open ? "text-ochre" : "text-muted"}`}>
        {open
          ? `Anyone with the link can see everything${view.uploads ? " and upload" : ""}.`
          : `Visitors need ${[view.passcode.enabled && "the passcode", view.google.enabled && "an approved Google account"].filter(Boolean).join(" or ")}.`}
      </p>
      {error && <p role="alert" className="mt-4 rounded-md border border-clay bg-surface px-4 py-3 font-semibold text-clay">{error}</p>}

      <div className="mt-8 divide-y divide-line rounded-lg border border-line bg-surface">
        <Setting title="Uploads" text="Turn this off when everyone has added their photos. The gallery stays available." on={view.uploads} onChange={(on) => patch({ uploads: on })} />

        <Setting title="Shared passcode" text="Everyone enters the same passcode once on each device." on={view.passcode.enabled} disabled={!view.passcode.isSet} onChange={(on) => patch({ passcode: on })}>
          <PasscodeForm isSet={view.passcode.isSet} save={(newPasscode) => patch({ newPasscode })} />
          <Choice id="passcode-role" label="People with the passcode" value={view.passcode.role} options={{ uploader: ROLE_NAMES.uploader, viewer: ROLE_NAMES.viewer }} onChange={(role) => patch({ passcodeRole: role })} />
        </Setting>

        <Setting title="Security check" text="Cloudflare Turnstile keeps automated programs from guessing the passcode." on={view.captcha.enabled} disabled={!view.captcha.ready && !view.captcha.enabled} onChange={(on) => patch({ captcha: on })}>
          {!view.captcha.ready && <Missing keys="TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY" />}
        </Setting>

        <Setting title="Google sign-in" text="People sign in with their Google account, and you decide what each one may do." on={view.google.enabled} disabled={!view.google.ready && !view.google.enabled} onChange={(on) => patch({ google: on })}>
          {!view.google.ready && <Missing keys="GOOGLE_WEB_CLIENT_ID, GOOGLE_WEB_CLIENT_SECRET and SITE_URL" />}
          <Choice id="new-accounts" label="New accounts" value={view.google.newAccounts} options={{ pending: ROLE_NAMES.pending, viewer: ROLE_NAMES.viewer, uploader: ROLE_NAMES.uploader }} onChange={(role) => patch({ newAccounts: role })} />
        </Setting>
      </div>

      <Members view={view} change={change} />
    </main>
  );
}

function Setting({ title, text, on, disabled = false, onChange, children }: { title: string; text: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => Promise<boolean>; children?: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  const id = title.toLowerCase().replace(/\W/g, "-");
  return (
    <section className="px-5 py-5 sm:px-6" aria-labelledby={id}>
      <div className="flex items-start justify-between gap-5">
        <div>
          <h2 id={id} className="text-lg font-bold tracking-tight">{title}</h2>
          <p className="text-[15px] text-muted">{text}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2.5 pt-0.5">
          <span className="text-sm font-semibold text-muted" aria-hidden>{on ? "On" : "Off"}</span>
          <Switch.Root checked={on} disabled={disabled || busy} aria-labelledby={id} onCheckedChange={async (next) => { setBusy(true); await onChange(next); setBusy(false); }} className="relative h-8 w-14 rounded-full bg-[#8f917c] transition-colors after:absolute after:-inset-1.5 disabled:opacity-45 data-[state=checked]:bg-forest">
            <Switch.Thumb className="block size-6 translate-x-1 rounded-full bg-white transition-transform data-[state=checked]:translate-x-7" />
          </Switch.Root>
        </div>
      </div>
      {children && <div className="mt-4 grid gap-4">{children}</div>}
    </section>
  );
}

const Missing = ({ keys }: { keys: string }) => <p className="text-sm text-ochre">Not set up yet. Add {keys} on the server. Steps are in deploy/SETUP.md.</p>;

function Choice<T extends string>({ id, label, value, options, onChange }: { id: string; label: string; value: T; options: Record<T, string>; onChange: (value: T) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <label htmlFor={id} className="font-medium">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)} className={field}>
        {(Object.entries(options) as [T, string][]).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select>
    </div>
  );
}

function PasscodeForm({ isSet, save }: { isSet: boolean; save: (passcode: string) => Promise<boolean> }) {
  const [value, setValue] = useState("");
  const [saved, setSaved] = useState(false);
  return (
    <form onSubmit={async (e) => { e.preventDefault(); if (await save(value)) { setValue(""); setSaved(true); } }}>
      <label htmlFor="new-passcode" className="mb-1.5 block font-medium">{isSet ? "Change the passcode" : "Set a passcode"}</label>
      <div className="flex flex-wrap gap-2">
        <input id="new-passcode" value={value} onChange={(e) => { setValue(e.target.value); setSaved(false); }} minLength={8} maxLength={200} required autoComplete="off" autoCapitalize="none" className={`${field} min-w-0 flex-1 sm:max-w-80`} aria-describedby="passcode-help" />
        <button type="submit" className="btn border border-line hover:bg-moss">Save</button>
      </div>
      <p id="passcode-help" role={saved ? "status" : undefined} className="mt-1.5 text-sm text-muted">
        {saved ? "Saved. Write it down, because it cannot be shown again." : isSet ? "Everyone has to enter the new one." : "At least 8 characters, for example three words. Then turn the switch on."}
      </p>
    </form>
  );
}

function Members({ view, change }: { view: AdminView; change: (run: () => Promise<Partial<AdminView>>) => Promise<boolean> }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MemberRole>("uploader");
  const put = (body: { email: string; role: MemberRole }) => change(() => send("admin/members", "PUT", body));
  const order = { pending: 0, admin: 1, uploader: 2, viewer: 3, blocked: 4 };
  const members = [...view.members].sort((a, b) => order[a.role] - order[b.role] || a.email.localeCompare(b.email));

  return (
    <section className="mt-12" aria-labelledby="people">
      <h2 id="people" className="text-2xl font-bold tracking-tight">People</h2>
      <p className="mt-1 text-muted">These rules apply while Google sign-in is on. You can add people before that.</p>
      <form className="mt-5 flex flex-wrap items-end gap-2" onSubmit={async (e) => { e.preventDefault(); if (await put({ email, role })) setEmail(""); }}>
        <div className="min-w-0 flex-1 basis-60">
          <label htmlFor="member-email" className="mb-1.5 block font-medium">Google account email</label>
          <input id="member-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" className={`${field} w-full`} />
        </div>
        <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as MemberRole)} className={field}>
          {(["viewer", "uploader", "admin"] as const).map((r) => <option key={r} value={r}>{ROLE_NAMES[r]}</option>)}
        </select>
        <button type="submit" className="btn bg-forest text-white hover:bg-forest-deep"><UserPlus size={18} aria-hidden /> Add</button>
      </form>
      {members.length > 0 && (
        <ul className="mt-5 divide-y divide-line rounded-lg border border-line bg-surface">
          {members.map((m) => (
            <li key={m.email} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1 basis-56">
                <p className="truncate font-medium">{m.name || m.email}</p>
                <p className="truncate text-sm text-muted">{m.name && `${m.email} · `}{m.lastSignIn ? `Signed in ${formatDay(m.lastSignIn)}, ${formatTime(m.lastSignIn)}` : "Has not signed in yet"}</p>
              </div>
              <select aria-label={`Role of ${m.name || m.email}`} value={m.role} onChange={(e) => put({ email: m.email, role: e.target.value as MemberRole })} className={`${field} ${m.role === "pending" ? "border-ochre text-ochre" : ""}`}>
                {(Object.keys(ROLE_NAMES) as MemberRole[]).map((r) => <option key={r} value={r}>{ROLE_NAMES[r]}</option>)}
              </select>
              <button type="button" onClick={() => change(() => send("admin/members", "DELETE", { email: m.email }))} className="grid size-11 place-items-center rounded-md text-clay hover:bg-moss" aria-label={`Remove ${m.name || m.email}`}><Trash2 size={18} /></button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SignIn({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <Logo />
      <h1 className="mt-10 text-3xl font-bold tracking-tight">Admin sign-in</h1>
      <p className="mt-2 text-muted">Enter the admin password that is set on the server.</p>
      <form className="mt-6" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await send("admin/session", "POST", { password });
          onDone();
        } catch (cause) {
          setError(messageOf(cause));
        }
        setBusy(false);
      }}>
        <label htmlFor="admin-password" className="mb-1.5 block font-semibold">Admin password</label>
        <input id="admin-password" type="password" required value={password} onChange={(e) => { setPassword(e.target.value); setError(null); }} autoComplete="current-password" aria-invalid={Boolean(error)} aria-describedby={error ? "admin-error" : undefined} className={`h-12 w-full rounded-md border bg-surface px-3.5 text-base ${error ? "border-clay" : "border-line"}`} />
        {error && <p id="admin-error" role="alert" className="mt-1.5 text-sm font-semibold text-clay">{error}</p>}
        <button type="submit" disabled={busy} className="btn mt-4 w-full bg-forest text-white hover:bg-forest-deep disabled:opacity-60">{busy ? "Checking" : "Sign in"}</button>
      </form>
      <Link href="/" className="mt-6 inline-flex min-h-11 items-center self-start text-sm text-muted underline underline-offset-4 hover:text-ink">Back to the trips</Link>
    </main>
  );
}
