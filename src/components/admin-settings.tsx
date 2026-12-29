"use client";

import { useState } from "react";
import { Check, CircleAlert, CircleCheck, Copy } from "lucide-react";
import type { AdminView } from "@/lib/types";
import { PersonalPasscodes } from "./admin-access";
import { field, Line, Options, ROLE_NAMES, Toggle, type Change } from "./admin-parts";
import { useCaptcha } from "./turnstile";

type Patch = (body: object) => Promise<boolean>;
const box = "rounded-lg border border-line bg-surface";

/** The main switch of a page, with what it means right now. */
function Status({ title, on, now, disabled = false, onChange }: { title: string; on: boolean; now: string; disabled?: boolean; onChange: (on: boolean) => Promise<boolean> }) {
  return (
    <section aria-labelledby="status" className={`flex items-center justify-between gap-5 rounded-lg border px-5 py-5 sm:px-6 ${on ? "border-forest bg-moss" : "border-line bg-surface"}`}>
      <div className="min-w-0">
        <h2 id="status" className="text-xl font-bold tracking-tight">{title}</h2>
        <p className="mt-0.5 max-w-prose text-muted">{now}</p>
      </div>
      <Toggle on={on} disabled={disabled} labelledBy="status" onChange={onChange} />
    </section>
  );
}

function Group({ title, text, children }: { title: string; text?: string; children: React.ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="text-xl font-bold tracking-tight">{title}</h2>
      {text && <p className="mt-1 max-w-prose text-muted">{text}</p>}
      <div className={`mt-4 grid gap-5 px-5 py-5 sm:px-6 ${box}`}>{children}</div>
    </section>
  );
}

const Step = ({ done, name, children }: { done: boolean; name: string; children: React.ReactNode }) => (
  <li className="flex gap-3.5 px-5 py-4 sm:px-6">
    {done ? <CircleCheck size="1.375rem" className="mt-px shrink-0 text-forest" aria-label="Done" /> : <CircleAlert size="1.375rem" className="mt-px shrink-0 text-ochre" aria-label="To do" />}
    <div className="min-w-0 flex-1"><p className="font-semibold">{name}</p><div className="text-[0.9375rem] text-muted">{children}</div></div>
  </li>
);
const Steps = ({ children }: { children: React.ReactNode }) => (
  <section className="mt-9"><h2 className="text-xl font-bold tracking-tight">Setup</h2><ul className={`mt-4 divide-y divide-line ${box}`}>{children}</ul></section>
);
const Key = ({ children }: { children: string }) => <code className="break-all font-mono text-[0.875rem] text-ink">{children}</code>;

const closes = "Turning it on closes the site for everyone who is not signed in.";

export function PasscodePage({ view, patch, change }: { view: AdminView; patch: Patch; change: Change }) {
  const { enabled, isSet, role } = view.passcode;
  const usable = isSet || view.people.length > 0;
  return (
    <>
      <Status
        title="Ask for a passcode"
        on={enabled}
        disabled={!enabled && !usable}
        now={enabled ? "Visitors enter a passcode once on each device." : usable ? `Off. ${closes}` : "Off. Set a shared passcode or create a personal one first."}
        onChange={(on) => patch({ passcode: on })}
      />
      <Group title="Shared passcode" text="One passcode for the whole group. You cannot tell who used it.">
        <Line name="Passcode"><PasscodeForm isSet={isSet} save={(newPasscode) => patch({ newPasscode })} /></Line>
        <Line name="Access"><Options label="People with the shared passcode" value={role} options={[["viewer", ROLE_NAMES.viewer], ["uploader", ROLE_NAMES.uploader]]} onChange={(passcodeRole) => void patch({ passcodeRole })} /></Line>
      </Group>
      <PersonalPasscodes people={view.people} change={change} />
    </>
  );
}

function PasscodeForm({ isSet, save }: { isSet: boolean; save: (passcode: string | null) => Promise<boolean> }) {
  const [value, setValue] = useState("");
  const [saved, setSaved] = useState(false);
  return (
    <form onSubmit={async (e) => { e.preventDefault(); if (await save(value)) { setValue(""); setSaved(true); } }}>
      <div className="flex flex-wrap gap-2">
        <input aria-label={isSet ? "Change the shared passcode" : "Set a shared passcode"} placeholder={isSet ? "New passcode" : "At least 8 characters"} value={value} onChange={(e) => { setValue(e.target.value); setSaved(false); }} minLength={8} maxLength={200} required autoComplete="off" autoCapitalize="none" className={`${field} min-w-0 flex-1 basis-52 sm:max-w-96`} aria-describedby="passcode-help" />
        <button type="submit" className="btn bg-forest text-white hover:bg-forest-deep">{isSet ? "Change" : "Save"}</button>
        {isSet && <button type="button" onClick={() => { setSaved(false); save(null); }} className="btn border border-line px-4 text-clay hover:bg-moss">Remove</button>}
      </div>
      <p id="passcode-help" role={saved ? "status" : undefined} className={`mt-2 text-sm ${saved ? "font-semibold text-forest" : "text-muted"}`}>
        {saved ? "Saved. Write it down, because it cannot be shown again." : isSet ? "A passcode is set. After a change, everyone who uses it has to enter the new one." : "Not set. Three words are easy to remember."}
      </p>
    </form>
  );
}

export function GooglePage({ view, patch, onUsers }: { view: AdminView; patch: Patch; onUsers: () => void }) {
  const { enabled, ready, keys, newAccounts, redirectUri } = view.google;
  const waiting = view.members.filter((m) => m.role === "pending").length;
  const MEANS = { pending: "You approve each new person under Users.", viewer: "Anyone with the link and a Google account gets in and can view.", uploader: "Anyone with the link and a Google account gets in and can upload." };
  return (
    <>
      <Status
        title="Sign in with Google"
        on={enabled}
        disabled={!enabled && !ready}
        now={enabled ? "Friends sign in with their Google account." : ready ? `Off. ${closes}` : "Off. Finish the setup below to unlock the switch."}
        onChange={(on) => patch({ google: on })}
      />
      <Group title="New accounts" text="What happens when someone signs in for the first time.">
        <Line name="They get">
          <Options label="New accounts" value={newAccounts} options={[["pending", ROLE_NAMES.pending], ["viewer", ROLE_NAMES.viewer], ["uploader", ROLE_NAMES.uploader]]} onChange={(role) => void patch({ newAccounts: role })} />
          <p className={`mt-2 text-sm ${newAccounts === "pending" ? "text-muted" : "font-semibold text-ochre"}`}>{MEANS[newAccounts]}</p>
        </Line>
        <Line name="Users">
          <button type="button" onClick={onUsers} className="btn border border-line bg-surface hover:bg-moss">{waiting ? `${waiting} waiting for approval` : view.members.length ? `Manage ${view.members.length} ${view.members.length === 1 ? "user" : "users"}` : "Add users"}</button>
        </Line>
      </Group>
      <Steps>
        <Step done={Boolean(redirectUri)} name="Address of the site">{redirectUri ? "Set on the server." : <>Set <Key>SITE_URL</Key> in .env.local on the server.</>}</Step>
        <Step done={keys} name="Google keys">{keys ? "Set on the server." : <>Create a client of type Web application in Google Cloud. Put its values in <Key>GOOGLE_WEB_CLIENT_ID</Key> and <Key>GOOGLE_WEB_CLIENT_SECRET</Key> on the server.</>}</Step>
        {redirectUri && <li className="px-5 py-4 sm:px-6"><p className="font-semibold">Redirect address</p><p className="text-[0.9375rem] text-muted">Add exactly this to the Google client.</p><Copyable text={redirectUri} /></li>}
      </Steps>
    </>
  );
}

function Copyable({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <p className="min-w-0 flex-1 basis-60 select-all break-all rounded-md bg-sand px-3 py-2.5 font-mono text-sm">{text}</p>
      <button type="button" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})} className="btn border border-line bg-surface hover:bg-moss">{copied ? <Check size="1.125rem" aria-hidden /> : <Copy size="1.125rem" aria-hidden />} {copied ? "Copied" : "Copy"}</button>
    </div>
  );
}

/** The check has to work here before it can be turned on, because the admin sign-in uses it too. */
export function SecurityPage({ view, patch }: { view: AdminView; patch: Patch }) {
  const { enabled, ready, siteKey } = view.captcha;
  const trial = useCaptcha(enabled || !ready ? null : siteKey);
  const places = [["Admin sign-in", true], ["Passcode", view.passcode.enabled], ["Google sign-in", view.google.enabled]] as const;
  return (
    <>
      <Status
        title="Check that visitors are people"
        on={enabled}
        disabled={!enabled && (!ready || trial.waiting)}
        now={enabled ? "Cloudflare Turnstile runs on every sign-in and keeps automated programs out." : !ready ? "Off. Finish the setup below to unlock the switch." : trial.waiting ? "Off. The switch unlocks when the test below succeeds." : "Off. The test worked, so you can turn it on."}
        onChange={async (on) => {
          const done = await patch(on ? { captcha: true, captchaAnswer: trial.answer } : { captcha: false });
          if (!done || !on) trial.renew();
          return done;
        }}
      />
      {trial.box && <Group title="Test" text="This proves that your keys work, so you cannot lock yourself out."><div className="-mt-4 max-w-sm">{trial.box}</div></Group>}
      <section className="mt-9">
        <h2 className="text-xl font-bold tracking-tight">Where it runs</h2>
        <ul className={`mt-4 divide-y divide-line ${box}`}>
          {places.map(([name, used]) => (
            <li key={name} className="flex min-h-14 items-center justify-between gap-4 px-5 py-2.5 sm:px-6">
              <span className="font-medium">{name}</span>
              <span className={`text-right font-semibold ${enabled && used ? "text-forest" : "text-muted"}`}>{!used ? "This sign-in is off" : enabled ? "Protected" : "Not protected"}</span>
            </li>
          ))}
        </ul>
      </section>
      <Steps>
        <Step done={ready} name="Cloudflare keys">{ready ? "Set on the server." : <>Add a Turnstile widget in Cloudflare. Put its values in <Key>TURNSTILE_SITE_KEY</Key> and <Key>TURNSTILE_SECRET_KEY</Key> on the server.</>}</Step>
        {ready && <li className="px-5 py-4 text-[0.9375rem] text-muted sm:px-6">If you ever cannot get past the check, empty <Key>TURNSTILE_SITE_KEY</Key> in .env.local on the server and run <Key>./setup-deploy-run.sh</Key>. That turns it off.</li>}
      </Steps>
    </>
  );
}
