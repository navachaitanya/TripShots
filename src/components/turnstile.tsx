"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type TurnstileApi = { render: (el: HTMLElement, options: object) => string; remove: (id: string) => void };
let script: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  script ??= new Promise((resolve, reject) => {
    const tag = document.createElement("script");
    tag.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    tag.onload = () => resolve((window as unknown as { turnstile: TurnstileApi }).turnstile);
    tag.onerror = () => { script = null; reject(new Error("blocked")); };
    document.head.append(tag);
  });
  return script;
}

export const CAPTCHA_WAIT = "Wait for the security check to finish.";

/** The security check of a sign-in page. Without a site key there is nothing to show or wait for. */
export function useCaptcha(siteKey: string | null | undefined) {
  const [answer, setAnswer] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  // Each answer works for one try only.
  const renew = useCallback(() => {
    setAnswer(null);
    setRound((n) => n + 1);
  }, []);
  return { answer, waiting: Boolean(siteKey) && !answer, renew, box: siteKey ? <Turnstile key={round} siteKey={siteKey} onAnswer={setAnswer} /> : null };
}

function Turnstile({ siteKey, onAnswer }: { siteKey: string; onAnswer: (answer: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let id: string | null = null;
    let gone = false;
    loadTurnstile().then((turnstile) => {
      if (gone || !box.current) return;
      id = turnstile.render(box.current, {
        sitekey: siteKey, theme: "light", size: "flexible",
        callback: (answer: string) => { setFailed(false); onAnswer(answer); },
        "expired-callback": () => onAnswer(null),
        "error-callback": () => setFailed(true),
      });
    }, () => setFailed(true));
    return () => {
      gone = true;
      if (id) loadTurnstile().then((turnstile) => turnstile.remove(id!), () => {});
    };
  }, [siteKey, onAnswer]);
  return (
    <div className="mt-4 min-h-[65px]">
      <div ref={box} />
      {failed && <p role="alert" className="text-sm text-clay">The security check could not load. Turn off content blockers for this page and reload it.</p>}
    </div>
  );
}
