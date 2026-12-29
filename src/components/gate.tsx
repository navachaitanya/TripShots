"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/client";
import type { Session } from "@/lib/types";
import { Logo } from "./brand";
import { CAPTCHA_WAIT, useCaptcha } from "./turnstile";

const RETURN_KEY = "tripshots.return";

/** After Google sign-in, brings back the trip that a shared link pointed to. */
export function restoreAddress() {
  try {
    const saved = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    if (saved && !new URLSearchParams(location.search).has("signin")) history.replaceState(null, "", saved);
  } catch {}
}

export function Gate({ session, onEnter }: { session: Session; onEnter: () => void }) {
  const [passcode, setPasscode] = useState("");
  const captcha = useCaptcha(session.waiting ? null : session.captchaKey);
  const { renew } = captcha;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const query = new URLSearchParams(location.search);
    if (query.get("signin") !== "failed") return;
    setError("Google sign-in did not finish. Try again.");
    query.delete("signin");
    history.replaceState(null, "", query.size ? `?${query}` : "?view=gallery");
  }, []);

  // Coming back from Google with the back button shows this page as it was left.
  useEffect(() => {
    const back = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setBusy(false);
      renew();
    };
    addEventListener("pageshow", back);
    return () => removeEventListener("pageshow", back);
  }, [renew]);

  function failed(cause: unknown) {
    setError(cause instanceof ApiError ? cause.message : "Something went wrong.");
    setBusy(false);
    renew();
    // The check was turned on after this page was opened, so load it now.
    if (cause instanceof ApiError && cause.code === "captcha" && !session.captchaKey) onEnter();
  }

  async function google() {
    if (captcha.waiting) return setError(CAPTCHA_WAIT);
    setBusy(true);
    setError(null);
    try {
      const { url } = await api<{ url: string }>("auth/google", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ captcha: captcha.answer }) });
      try { sessionStorage.setItem(RETURN_KEY, location.search); } catch {}
      location.assign(url);
    } catch (cause) {
      failed(cause);
    }
  }

  async function enter(event: React.FormEvent) {
    event.preventDefault();
    if (!passcode.trim()) return setError("Enter the passcode.");
    if (captcha.waiting) return setError(CAPTCHA_WAIT);
    setBusy(true);
    setError(null);
    try {
      await api("session/passcode", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passcode, captcha: captcha.answer }) });
      onEnter();
    } catch (cause) {
      failed(cause);
    }
  }

  async function signOut() {
    await api("session", { method: "DELETE" }).catch(() => {});
    onEnter();
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <Logo />
      {session.waiting ? (
        <>
          <h1 className="mt-10 text-3xl font-bold tracking-tight">Waiting for approval</h1>
          <p className="mt-2 text-muted">You are signed in as {session.email}. The owner of this site has to let you in. Ask them, then check again.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" onClick={onEnter} className="btn bg-forest text-white hover:bg-forest-deep">Check again</button>
            <button type="button" onClick={signOut} className="btn border border-line bg-surface hover:bg-moss">Use another account</button>
          </div>
        </>
      ) : (
        <>
          <h1 className="mt-10 text-3xl font-bold tracking-tight">{session.passcode ? "Enter your passcode" : "Sign in to see the trips"}</h1>
          <p className="mt-2 text-muted">{session.passcode ? "Use your own passcode or the one shared with your group. This device will remember it." : "Use the Google account you told the owner about."}</p>
          {error && !session.passcode && <p role="alert" className="mt-4 font-semibold text-clay">{error}</p>}
        </>
      )}

      {session.passcode && (
        <form onSubmit={enter} className="mt-6">
          <label htmlFor="passcode" className="mb-1.5 block font-semibold">Passcode</label>
          <input
            id="passcode"
            type="password"
            value={passcode}
            maxLength={200}
            autoComplete="current-password"
            autoCapitalize="none"
            autoCorrect="off"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "gate-error" : undefined}
            onChange={(e) => { setPasscode(e.target.value); setError(null); }}
            className={`h-12 w-full rounded-md border bg-surface px-3.5 text-base ${error ? "border-clay" : "border-line"}`}
          />
          {error && <p id="gate-error" role="alert" className="mt-1.5 text-sm font-semibold text-clay">{error}</p>}
          {captcha.box}
          <button type="submit" disabled={busy} className="btn mt-4 w-full bg-forest text-white hover:bg-forest-deep disabled:opacity-60">{busy ? "Checking" : "Open TripShots"}</button>
        </form>
      )}

      {session.google && !session.waiting && (
        <>
          {session.passcode ? <p className="my-5 text-center text-sm text-muted">or</p> : captcha.box}
          <button type="button" onClick={google} disabled={busy} className={`btn w-full border border-line bg-white hover:bg-moss disabled:opacity-60 ${session.passcode ? "" : "mt-6"}`}>
            <GoogleMark /> Sign in with Google
          </button>
        </>
      )}
      {!session.passcode && !session.google && !session.waiting && <p className="mt-4 font-semibold text-clay">Sign-in is not available right now. Ask the owner of this site.</p>}
      <div className="mt-8 flex flex-wrap gap-x-6 text-sm text-muted">
        <Link href="/privacy" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-ink">Privacy policy</Link>
        <Link href="/admin" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-ink">Admin sign-in</Link>
      </div>
    </main>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.500c3.540 0 6.710 1.220 9.210 3.600l6.850-6.850C35.900 2.380 30.470 0 24 0 14.620 0 6.510 5.380 2.560 13.220l7.980 6.190C12.430 13.720 17.740 9.500 24 9.500z" />
      <path fill="#4285F4" d="M46.980 24.550c0-1.570-.15-3.090-.38-4.550H24v9.020h12.940c-.58 2.960-2.260 5.480-4.780 7.180l7.730 6c4.510-4.180 7.090-10.360 7.090-17.650z" />
      <path fill="#FBBC05" d="M10.530 28.590c-.48-1.450-.76-2.990-.76-4.590s.27-3.140.76-4.590l-7.980-6.190C.92 16.460 0 20.120 0 24c0 3.880.92 7.540 2.560 10.780l7.970-6.190z" />
      <path fill="#34A853" d="M24 48c6.480 0 11.930-2.130 15.890-5.810l-7.730-6c-2.150 1.450-4.920 2.300-8.160 2.300-6.260 0-11.570-4.220-13.470-9.910l-7.980 6.190C6.510 42.620 14.620 48 24 48z" />
    </svg>
  );
}
