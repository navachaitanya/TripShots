"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Dialog } from "radix-ui";
import { Activity, ChevronRight, CircleUser, Download, Eye, Images, KeyRound, LayoutDashboard, Link2, LogOut, Map as MapIcon, Menu, MonitorSmartphone, RefreshCw, ShieldCheck, Upload, Users, X } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import type { AdminStats, AdminView, Session, LiveView, SignedIn, VisitorsView } from "@/lib/types";
import { PersonalPasscodes, SharedLinks } from "./admin-access";
import { Downloads } from "./admin-downloads";
import { Trips } from "./admin-trips";
import { Live, LiveTiles } from "./admin-live";
import { Accounts, SignedInNow, RightNow, Totals, UploadsByPerson, Visitors } from "./admin-people";
import { field, messageOf, ROLE_NAMES, send, Toggle, when } from "./admin-parts";
import { Loader, Logo } from "./brand";
import { ScrollTop } from "./scroll-top";
import { CAPTCHA_WAIT, useCaptcha } from "./turnstile";

const SECTIONS = [
  { id: "overview", label: "Overview", Icon: LayoutDashboard },
  { id: "live", label: "Live", Icon: Activity },
  { id: "visitors", label: "Visitors", Icon: Eye },
  { id: "links", label: "Shared links", Icon: Link2 },
  { id: "trips", label: "Trips", Icon: MapIcon },
  { id: "uploads", label: "Uploads", Icon: Upload },
  { id: "downloads", label: "Downloads", Icon: Download },
  { id: "users", label: "Users", Icon: Users },
  { id: "logins", label: "Logged in", Icon: MonitorSmartphone },
  { id: "passcode", label: "Passcode", Icon: KeyRound },
  { id: "google", label: "Google sign-in", Icon: CircleUser },
  { id: "security", label: "Security check", Icon: ShieldCheck },
] as const;
const LIVE_MS = 4000;
type Section = (typeof SECTIONS)[number]["id"];
const card = "divide-y divide-line rounded-lg border border-line bg-surface";

export function Admin() {
  const [view, setView] = useState<AdminView | null>(null);
  const [visitor, setVisitor] = useState<Session | null>(null);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<SignedIn[]>([]);
  const [visitors, setVisitors] = useState<VisitorsView | null>(null);
  const [live, setLive] = useState<LiveView | null>(null);
  const [liveOld, setLiveOld] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [section, setSection] = useState<Section>("overview");
  const [menuOpen, setMenuOpen] = useState(false);
  const [state, setState] = useState<"loading" | "sign-in" | "ready" | "failed">("loading");
  const [error, setError] = useState<string | null>(null);

  // Counting asks Google Drive, so it must not hold up the rest of the page.
  const loadStats = useCallback(async (fresh: boolean) => {
    setStatsError(null);
    try {
      setStats(await api<AdminStats>(`admin/stats${fresh ? "?fresh" : ""}`));
    } catch (cause) {
      setStatsError(messageOf(cause));
    }
  }, []);

  const loadVisitors = useCallback(() => {
    api<VisitorsView>("admin/visitors").then(setVisitors, () => {});
  }, []);
  const loadLive = useCallback(() => api<LiveView>("admin/live").then((next) => { setLive(next); setLiveOld(false); }, () => setLiveOld(true)), []);
  const showsLive = state === "ready" && (section === "live" || section === "overview");
  useEffect(() => {
    if (!showsLive) return;
    let timer: ReturnType<typeof setTimeout>, gone = false;
    // The next request starts after the last one ended, so a slow connection does not pile them up.
    const next = async () => {
      if (document.visibilityState === "visible") await loadLive();
      if (!gone) timer = setTimeout(next, LIVE_MS);
    };
    next();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [showsLive, loadLive]);
  // Keeps "right now" up to date while the page is open.
  useEffect(() => {
    if (state !== "ready") return;
    loadVisitors();
    const timer = setInterval(() => document.visibilityState === "visible" && loadVisitors(), 15_000);
    return () => clearInterval(timer);
  }, [state, loadVisitors]);

  const load = useCallback(async () => {
    try {
      const [settings, session, signedIn] = await Promise.all([api<AdminView>("admin"), api<Session>("session"), api<{ sessions: SignedIn[] }>("admin/sessions")]);
      setView(settings);
      setVisitor(session);
      setSessions(signedIn.sessions);
      setState("ready");
      return true;
    } catch (cause) {
      if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) setState("sign-in");
      else {
        setError(messageOf(cause));
        setState((old) => (old === "ready" ? old : "failed"));
      }
      return false;
    }
  }, []);

  const open = useCallback(async () => { if (await load()) loadStats(false); }, [load, loadStats]);
  useEffect(() => {
    const wanted = SECTIONS.find(({ id }) => id === location.hash.slice(1));
    if (wanted) setSection(wanted.id);
    open();
  }, [open]);

  async function refresh() {
    setRefreshing(true);
    setError(null);
    loadVisitors();
    loadLive();
    if (await load()) await loadStats(true);
    setRefreshing(false);
  }

  /** Runs a change, and shows why when it is refused. */
  const attempt = useCallback(async (run: () => Promise<void>) => {
    setError(null);
    try {
      await run();
      return true;
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) setState("sign-in");
      setError(messageOf(cause));
      return false;
    }
  }, []);

  // Settings decide who still counts as signed in, so the list is read again after each change.
  const change = useCallback((run: () => Promise<Partial<AdminView>>) => attempt(async () => {
    const changed = await run();
    setView((old) => old && { ...old, ...changed });
    api<{ sessions: SignedIn[] }>("admin/sessions").then((result) => setSessions(result.sessions), () => {});
  }), [attempt]);

  if (state === "loading") return <main className="grid min-h-dvh place-content-center"><Loader label="Opening the admin page" /></main>;
  if (state === "failed") {
    return (
      <main className="mx-auto max-w-md px-5 py-16">
        <Logo />
        <h1 className="mt-10 text-3xl font-bold tracking-tight">The admin page could not be loaded</h1>
        <p className="mt-2 text-muted">{error}</p>
        <button type="button" onClick={open} className="btn mt-5 bg-forest text-white hover:bg-forest-deep">Try again</button>
      </main>
    );
  }
  if (state === "sign-in" || !view || !visitor) return <SignIn onDone={() => { setError(null); open(); }} />;

  const patch = (body: object) => change(() => send<AdminView>("admin", "PATCH", body));
  const isOpen = !view.passcode.enabled && !view.google.enabled;
  const waiting = view.members.filter((m) => m.role === "pending").length;
  const { superadmin } = visitor;
  const title = SECTIONS.find(({ id }) => id === section)!.label;

  function go(next: Section) {
    setSection(next);
    setMenuOpen(false);
    setError(null);
    history.replaceState(null, "", `#${next}`);
    scrollTo(0, 0);
  }

  async function signOut() {
    await api("session", { method: "DELETE" }).catch(() => {});
    setMenuOpen(false);
    setView(null);
    setStats(null);
    setState("sign-in");
  }

  const signOutButton = <button type="button" onClick={signOut} className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-md px-2.5 text-[15px] font-semibold text-forest hover:bg-moss"><LogOut size={17} aria-hidden /> Sign out</button>;

  const menu = (
    <>
      <nav aria-label="Admin sections">
        <ul className="grid gap-1">
          {SECTIONS.map(({ id, label, Icon }) => (
            <li key={id}>
              <button type="button" aria-current={id === section ? "page" : undefined} onClick={() => go(id)} className={`flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-2 text-left ${id === section ? "bg-moss font-semibold text-forest-deep" : "hover:bg-[#ebe4d4]"}`}>
                <Icon size={19} className={`shrink-0 ${id === section ? "text-forest" : "text-muted"}`} aria-hidden />
                <span className="flex-1">{label}</span>
                {id === "users" && waiting > 0 && <span className="text-sm font-semibold text-ochre">{waiting} waiting</span>}
                {id === "visitors" && visitors && visitors.online > 0 && <span className="text-sm font-semibold tabular-nums text-forest">{visitors.online} now</span>}
                {id === "logins" && <span className="text-sm tabular-nums text-muted">{sessions.length}</span>}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-auto grid gap-1 border-t border-line pt-3">
        <Link href="/" className="flex min-h-11 items-center gap-3 rounded-md px-3 hover:bg-[#ebe4d4]"><Images size={19} className="shrink-0 text-muted" aria-hidden /> View the trips</Link>
        <p className="truncate px-3 pt-1 text-sm text-muted">Signed in as {superadmin ? "superadmin" : visitor.name ?? visitor.email}</p>
      </div>
    </>
  );

  const counting = statsError ? (
    <div role="alert" className="flex flex-wrap items-center gap-4 rounded-md border border-line bg-surface px-4 py-3">
      <p className="text-clay">The uploads could not be counted. {statsError}</p>
      <button type="button" onClick={() => loadStats(true)} className="btn border border-line hover:bg-moss">Try again</button>
    </div>
  ) : <div className="grid justify-center py-12"><Loader label="Counting the uploads" /></div>;

  const switches: { to: Section; label: string; on: boolean }[] = [
    { to: "uploads", label: "Uploads", on: view.uploads },
    { to: "passcode", label: "Passcode", on: view.passcode.enabled },
    { to: "security", label: "Security check", on: view.captcha.enabled },
    { to: "google", label: "Google sign-in", on: view.google.enabled },
  ];

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[256px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-8 overflow-y-auto border-r border-line px-4 py-6 md:flex">
        <Link href="/" className="self-start rounded-sm px-2" aria-label="TripShots home"><Logo /></Link>
        {menu}
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-sand px-4 pb-2 pt-[max(8px,env(safe-area-inset-top))] md:hidden">
        <Link href="/" className="rounded-sm" aria-label="TripShots home"><Logo /></Link>
        <div className="flex items-center gap-1">
        {signOutButton}
        <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
          <Dialog.Trigger className="btn border border-line bg-surface px-3.5"><Menu size={18} aria-hidden /> Menu</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-night/50" />
            <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 flex w-[min(320px,86vw)] flex-col gap-5 overflow-y-auto bg-sand px-4 pb-6 pt-[max(12px,env(safe-area-inset-top))] outline-none">
              <div className="flex items-center justify-between pl-3">
                <Dialog.Title className="text-xl font-bold tracking-tight">Admin</Dialog.Title>
                <Dialog.Close className="grid size-11 place-items-center rounded-md hover:bg-moss" aria-label="Close"><X size={20} /></Dialog.Close>
              </div>
              {menu}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        </div>
      </header>

      <main className="min-w-0 px-4 pb-24 pt-6 md:px-10 md:pt-9">
        <div className="mb-7 flex items-center justify-between gap-4">
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">{title}</h1>
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={refresh} disabled={refreshing} className="btn shrink-0 border border-line bg-surface px-3.5 hover:bg-moss disabled:opacity-60"><RefreshCw size={18} aria-hidden className={refreshing ? "motion-safe:animate-spin" : ""} /> Refresh</button>
            <div className="hidden md:block">{signOutButton}</div>
          </div>
        </div>
        {error && <p role="alert" className="mb-6 rounded-md border border-clay bg-surface px-4 py-3 font-semibold text-clay">{error}</p>}

        {section === "overview" && (
          <>
            {live && (
              <section aria-labelledby="now" className="mb-10">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h2 id="now" className="text-xl font-bold tracking-tight">Right now</h2>
                  <button type="button" onClick={() => go("live")} className="inline-flex min-h-11 items-center gap-1 rounded-md px-2.5 text-[15px] font-semibold text-forest hover:bg-moss">See details <ChevronRight size={17} aria-hidden /></button>
                </div>
                <LiveTiles live={live} />
              </section>
            )}
            <h2 className="mb-4 text-xl font-bold tracking-tight">In Google Drive</h2>
            {stats && !statsError ? (
              <>
                <Totals stats={stats} />
                <p className="mt-2 text-sm text-muted">In {stats.trips} {stats.trips === 1 ? "trip" : "trips"}. Counted in Google Drive {when(stats.at)}.</p>
              </>
            ) : counting}
            <h2 className="mt-10 text-xl font-bold tracking-tight">Who can get in</h2>
            <p className={`mt-1 ${isOpen ? "text-ochre" : "text-muted"}`}>
              {isOpen
                ? `Anyone with the link can see everything${view.uploads ? " and upload" : ""}.`
                : `Visitors need ${[view.passcode.enabled && "a passcode", view.google.enabled && "an approved Google account"].filter(Boolean).join(" or ")}.`}
            </p>
            <ul className={`mt-4 ${card}`}>
              {switches.map(({ to, label, on }) => (
                <li key={label}>
                  <button type="button" onClick={() => go(to)} className="flex min-h-12 w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-moss">
                    <span className="flex-1 font-medium">{label}</span>
                    <span className={`font-semibold ${on ? "text-forest" : "text-muted"}`}>{on ? "On" : "Off"}</span>
                    <ChevronRight size={18} className="text-muted" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        {section === "live" && (live ? (
          <>
            {liveOld && <p role="alert" className="mb-4 font-semibold text-ochre">The connection was interrupted. These numbers may be old.</p>}
            <Live live={live} />
            <p className="mt-6 text-sm text-muted">Updates every few seconds. Speeds are an average of the last 30 seconds.</p>
          </>
        ) : <div className="grid justify-center py-12"><Loader label="Looking at the site" /></div>)}

        {section === "visitors" && visitors && (
          <>
            <RightNow visitors={visitors} />
            <h2 className="text-xl font-bold tracking-tight">Everyone who has visited</h2>
            <Visitors visitors={visitors} />
            <p className="mt-2 max-w-prose text-sm text-muted">One row is one browser, so a friend with a phone and a laptop appears twice. The name comes from their login, the folder they upload to, or the link you shared with them. This updates by itself.</p>
          </>
        )}

        {section === "links" && visitors && (
          <>
            <p className="max-w-prose text-muted">Links that were shared with a name. The numbers cover everything done in the browsers that opened the link. If a friend passes the link on, that counts here too.</p>
            <SharedLinks links={visitors.links} onRemove={(id) => attempt(async () => setVisitors(await send<VisitorsView>("admin/links", "DELETE", { id })))} />
          </>
        )}

        {section === "trips" && (
          <>
            <p className="max-w-prose text-muted">Each trip is a folder in your Google Drive. Friends create their own folder in it when they upload. To rename or remove a trip, use Google Drive.</p>
            <Trips attempt={attempt} />
          </>
        )}

        {section === "uploads" && (
          <>
            <div className={card}>
              <Setting title="Allow uploads" text="Turn this off when everyone has added their photos. The gallery stays available." on={view.uploads} onChange={(on) => patch({ uploads: on })} />
            </div>
            <h2 className="mt-10 text-xl font-bold tracking-tight">Uploads by person</h2>
            {stats && !statsError ? (
              <>
                <UploadsByPerson people={stats.people} />
                <p className="mt-2 text-sm text-muted">A person is a folder name. The last login is known once someone has logged in and uploaded to that folder.</p>
              </>
            ) : <div className="mt-4">{counting}</div>}
          </>
        )}

        {section === "downloads" && (
          <>
            <p className="max-w-prose text-muted">When downloads are off, friends can still open and play everything, but the buttons to download and share files are gone. Admins can always download.</p>
            <Downloads attempt={attempt} />
            <p className="mt-3 max-w-prose text-sm text-muted">This cannot stop screenshots, and someone with technical knowledge can still save a video while it plays.</p>
          </>
        )}

        {section === "users" && (
          <>
            <p className="max-w-prose text-muted">People who sign in with Google. {view.google.enabled ? "Decide what each person may do." : "You can add them now. The roles apply once Google sign-in is on."} Link a friend who has already uploaded to their folder, and it is chosen for them when they sign in.</p>
            <Accounts view={view} superadmin={superadmin} change={change} />
          </>
        )}

        {section === "logins" && (
          <>
            <p className="max-w-prose text-muted">
              {isOpen
                ? "Friends do not log in while the site is open, so only admins appear here. Turn on the passcode or Google sign-in to see who is logged in."
                : "Every device that is logged in, latest activity first."}
            </p>
            <SignedInNow sessions={sessions} superadmin={superadmin} onEnd={(id) => attempt(async () => setSessions((await send<{ sessions: SignedIn[] }>("admin/sessions", "DELETE", { id })).sessions))} />
            {view.passcode.enabled && <p className="mt-2 max-w-prose text-sm text-muted">People with a personal passcode show by name. Others are named after the folder they upload to. To keep someone out after signing them out, change or remove their passcode.</p>}
          </>
        )}

        {section === "passcode" && (
          <>
          <div className={card}>
            <Setting title="Ask for a passcode" text="People enter their own passcode, or the shared one, once on each device." on={view.passcode.enabled} disabled={!view.passcode.enabled && !view.passcode.isSet && !view.people.length} onChange={(on) => patch({ passcode: on })}>
              <PasscodeForm isSet={view.passcode.isSet} save={(newPasscode) => patch({ newPasscode })} />
              <Choice id="passcode-role" label="People with the shared passcode" value={view.passcode.role} options={{ uploader: ROLE_NAMES.uploader, viewer: ROLE_NAMES.viewer }} onChange={(role) => patch({ passcodeRole: role })} />
            </Setting>
          </div>
          <PersonalPasscodes people={view.people} change={change} />
          </>
        )}

        {section === "google" && (
          <div className={card}>
            <Setting title="Sign in with Google" text="People use their Google account, and you decide under Users what each one may do." on={view.google.enabled} disabled={!view.google.ready && !view.google.enabled} onChange={(on) => patch({ google: on })}>
              {!view.google.ready && <Missing keys="GOOGLE_WEB_CLIENT_ID, GOOGLE_WEB_CLIENT_SECRET and SITE_URL" />}
              <Choice id="new-accounts" label="New accounts" value={view.google.newAccounts} options={{ pending: ROLE_NAMES.pending, viewer: ROLE_NAMES.viewer, uploader: ROLE_NAMES.uploader }} onChange={(role) => patch({ newAccounts: role })} />
              {view.google.redirectUri && (
                <div>
                  <p className="font-medium">Redirect address for the Google client</p>
                  <p className="mt-1 select-all break-all rounded-md bg-sand px-3 py-2 font-mono text-sm">{view.google.redirectUri}</p>
                </div>
              )}
            </Setting>
          </div>
        )}

        {section === "security" && <div className={card}><SecurityCheck captcha={view.captcha} patch={patch} /></div>}
        <ScrollTop />
      </main>
    </div>
  );
}

function Setting({ title, text, on, disabled = false, onChange, children }: { title: string; text: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => Promise<boolean>; children?: React.ReactNode }) {
  const id = title.toLowerCase().replace(/\W/g, "-");
  return (
    <section className="px-5 py-5 sm:px-6" aria-labelledby={id}>
      <div className="flex items-start justify-between gap-5">
        <div>
          <h2 id={id} className="text-lg font-bold tracking-tight">{title}</h2>
          <p className="text-[15px] text-muted">{text}</p>
        </div>
        <Toggle on={on} disabled={disabled} labelledBy={id} onChange={onChange} />
      </div>
      {children && <div className="mt-4 grid gap-4">{children}</div>}
    </section>
  );
}

/** The check has to work here before it can be turned on, because the admin sign-in uses it too. */
function SecurityCheck({ captcha: { enabled, ready, siteKey }, patch }: { captcha: AdminView["captcha"]; patch: (body: object) => Promise<boolean> }) {
  const trial = useCaptcha(enabled || !ready ? null : siteKey);
  return (
    <Setting
      title="Check that visitors are people"
      text="Cloudflare Turnstile runs on every sign-in: passcodes, Google and the admin page. It keeps automated programs out."
      on={enabled}
      disabled={!enabled && (!ready || trial.waiting)}
      onChange={async (on) => {
        const done = await patch(on ? { captcha: true, captchaAnswer: trial.answer } : { captcha: false });
        if (!done || !on) trial.renew();
        return done;
      }}
    >
      {!ready && <Missing keys="TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY" />}
      {trial.box && (
        <div className="max-w-sm">
          <p className="text-sm text-muted">{trial.waiting ? "The switch unlocks when the check below succeeds. This proves that your keys work." : "The check works. You can turn it on."}</p>
          {trial.box}
        </div>
      )}
      {enabled && <p className="max-w-prose text-sm text-muted">If you ever cannot get past the check, empty TURNSTILE_SITE_KEY in .env.local on the server and run ./setup-deploy-run.sh. That turns it off.</p>}
    </Setting>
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

function PasscodeForm({ isSet, save }: { isSet: boolean; save: (passcode: string | null) => Promise<boolean> }) {
  const [value, setValue] = useState("");
  const [saved, setSaved] = useState(false);
  return (
    <form onSubmit={async (e) => { e.preventDefault(); if (await save(value)) { setValue(""); setSaved(true); } }}>
      <label htmlFor="new-passcode" className="mb-1.5 block font-medium">{isSet ? "Change the shared passcode" : "Set a shared passcode"}</label>
      <div className="flex flex-wrap gap-2">
        <input id="new-passcode" value={value} onChange={(e) => { setValue(e.target.value); setSaved(false); }} minLength={8} maxLength={200} required autoComplete="off" autoCapitalize="none" className={`${field} min-w-0 flex-1 sm:max-w-80`} aria-describedby="passcode-help" />
        <button type="submit" className="btn border border-line hover:bg-moss">Save</button>
        {isSet && <button type="button" onClick={() => { setSaved(false); save(null); }} className="btn px-3 text-clay hover:bg-moss">Remove</button>}
      </div>
      <p id="passcode-help" role={saved ? "status" : undefined} className="mt-1.5 text-sm text-muted">
        {saved ? "Saved. Write it down, because it cannot be shown again." : isSet ? "Everyone who uses it has to enter the new one. Remove it to let in only people with a personal passcode." : "Optional when everyone has a personal passcode. At least 8 characters, for example three words."}
      </p>
    </form>
  );
}

function SignIn({ onDone }: { onDone: () => void }) {
  const [session, setSession] = useState<Session | null>(null);
  const loadSession = useCallback(() => { api<Session>("session").then(setSession, () => {}); }, []);
  useEffect(loadSession, [loadSession]);
  const friends = session && (session.open ? "open" : "sign-in");
  const captcha = useCaptcha(session?.captchaKey);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <Logo />
      <h1 className="mt-10 text-3xl font-bold tracking-tight">Admin sign-in</h1>
      <p className="mt-2 text-muted">{friends === "open" ? "This is for the admin. Friends can open the trips without signing in." : "This is for the admin."}</p>
      <form className="mt-6" onSubmit={async (e) => {
        e.preventDefault();
        if (captcha.waiting) return setError(CAPTCHA_WAIT);
        setBusy(true);
        setError(null);
        try {
          await send("admin/session", "POST", { username, password, captcha: captcha.answer });
          onDone();
        } catch (cause) {
          setError(messageOf(cause));
          captcha.renew();
          // The check may have been turned on after this page was opened.
          if (!session?.captchaKey) loadSession();
        }
        setBusy(false);
      }}>
        <label htmlFor="admin-username" className="mb-1.5 block font-semibold">Username</label>
        <input id="admin-username" required value={username} onChange={(e) => { setUsername(e.target.value); setError(null); }} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="h-12 w-full rounded-md border border-line bg-surface px-3.5 text-base" />
        <label htmlFor="admin-password" className="mb-1.5 mt-4 block font-semibold">Password</label>
        <input id="admin-password" type="password" required value={password} onChange={(e) => { setPassword(e.target.value); setError(null); }} autoComplete="current-password" aria-invalid={Boolean(error)} aria-describedby={error ? "admin-error" : undefined} className={`h-12 w-full rounded-md border bg-surface px-3.5 text-base ${error ? "border-clay" : "border-line"}`} />
        {error && <p id="admin-error" role="alert" className="mt-1.5 text-sm font-semibold text-clay">{error}</p>}
        {captcha.box}
        <button type="submit" disabled={busy} className="btn mt-4 w-full bg-forest text-white hover:bg-forest-deep disabled:opacity-60">{busy ? "Checking" : "Sign in"}</button>
      </form>
      <Link href="/" className="mt-6 inline-flex min-h-11 items-center self-start text-sm text-muted underline underline-offset-4 hover:text-ink">{friends === "sign-in" ? "Friends sign in here" : "Back to the trips"}</Link>
    </main>
  );
}
