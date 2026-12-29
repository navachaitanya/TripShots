"use client";

import { useEffect, useState } from "react";
import { Dialog } from "radix-ui";
import { Check, Copy, Share2, X } from "lucide-react";
import { api, ApiError, BASE } from "@/lib/client";

type ShareProps = { trip: { id: string; name: string }; person: { id: string; name: string } | null; view: "gallery" | "upload" };

export function ShareButton(props: ShareProps) {
  const { view } = props;
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className="btn shrink-0 border border-line bg-surface px-3.5 hover:bg-moss" aria-label={view === "upload" ? "Share the upload link" : "Share this gallery"}>
        <Share2 size="1.125rem" aria-hidden /><span className="hidden sm:inline">Share</span>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-night/50" />
        <Dialog.Content className="fixed inset-x-4 top-[12dvh] z-50 mx-auto max-h-[80dvh] max-w-md overflow-y-auto rounded-lg bg-sand px-5 pb-6 pt-4 outline-none sm:px-7">
          <div className="flex items-center justify-between gap-3">
            <Dialog.Title className="text-xl font-bold tracking-tight">{view === "upload" ? "Share the upload link" : "Share this gallery"}</Dialog.Title>
            <Dialog.Close className="-mr-2 grid size-11 shrink-0 place-items-center rounded-md hover:bg-moss" aria-label="Close"><X size="1.25rem" /></Dialog.Close>
          </div>
          <ShareForm {...props} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Sharing twice with the same person gives the same link. */
const made = new Map<string, string>();

function ShareForm({ trip, person, view }: ShareProps) {
  const [name, setName] = useState("");
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phone, setPhone] = useState(false);
  // Computers have share menus too, but copying is what people expect there.
  useEffect(() => setPhone(Boolean(navigator.share) && matchMedia("(pointer: coarse)").matches), []);

  /** Browsers only share or copy right after a tap, so the link is ready at once and saved meanwhile. */
  function makeLink(): string {
    const who = name.trim();
    const key = who.toLowerCase();
    let id = who ? made.get(key) : undefined;
    if (who && !id) {
      id = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(9)))).replaceAll("+", "-").replaceAll("/", "_");
      made.set(key, id);
      api("links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, name: who }) }).catch((cause) => {
        made.delete(key);
        setError(`The link works, but the name could not be saved. ${cause instanceof ApiError ? cause.message : ""}`);
      });
    }
    const query = new URLSearchParams({ trip: trip.id, ...(view === "gallery" && person && { person: person.id }), ...(view === "upload" && { view }), ...(id && { via: id }) });
    return new URL(`${BASE}/?${query}`, location.origin).href;
  }

  async function copy() {
    setError(null);
    const url = makeLink();
    try {
      await navigator.clipboard.writeText(url);
      setManual(null);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setManual(url);
    }
  }

  /** Opens another site or the mail app with the link filled in. */
  function openIn(app: "whatsapp" | "telegram" | "email") {
    const url = makeLink();
    const text = view === "upload" ? `Add your photos and videos from ${trip.name}` : `Photos and videos from ${trip.name}`;
    const both = encodeURIComponent(`${text}: ${url}`);
    if (app === "email") location.href = `mailto:?subject=${encodeURIComponent(text)}&body=${both}`;
    else window.open(app === "whatsapp" ? `https://wa.me/?text=${both}` : `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  async function share() {
    setError(null);
    const url = makeLink();
    const text = view === "upload" ? `Add your photos and videos from ${trip.name}` : `Photos and videos from ${trip.name}`;
    try {
      await navigator.share({ title: `TripShots: ${trip.name}`, text, url });
    } catch (cause) {
      if ((cause as Error).name !== "AbortError") setManual(url);
    }
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (phone) share(); else copy(); }}>
      <Dialog.Description className="break-words text-muted">
        {view === "upload" ? `Opens the upload page of ${trip.name}.` : person ? `Opens ${person.name}'s photos and videos from ${trip.name}.` : `Opens all photos and videos from ${trip.name}.`}
      </Dialog.Description>
      <label htmlFor="share-name" className="mb-1.5 mt-5 block font-semibold">Who is it for? <span className="font-normal text-muted">(optional)</span></label>
      <input id="share-name" value={name} maxLength={40} autoComplete="off" aria-describedby="share-help" onChange={(e) => { setName(e.target.value); setManual(null); setCopied(false); }} className="h-12 w-full rounded-md border border-line bg-white px-3.5 text-base" />
      <p id="share-help" className="mt-1.5 text-sm text-muted">With a name, the link is tracked under that name. The owner sees what is viewed, downloaded, uploaded and created through it, and the name can show next to views and reactions. Make one link for each person.</p>
      <div className="mt-5 flex flex-wrap gap-2">
        {phone && <button type="submit" className="btn flex-1 bg-forest text-white hover:bg-forest-deep"><Share2 size="1.125rem" aria-hidden /> Share</button>}
        <button type={phone ? "button" : "submit"} onClick={phone ? copy : undefined} className={`btn flex-1 ${phone ? "border border-line bg-surface hover:bg-moss" : "bg-forest text-white hover:bg-forest-deep"}`}>{copied ? <Check size="1.125rem" aria-hidden /> : <Copy size="1.125rem" aria-hidden />} {copied ? "Link copied" : "Copy link"}</button>
      </div>
      {!phone && (
        <div className="mt-2 flex flex-wrap gap-2">
          {([["whatsapp", "WhatsApp"], ["telegram", "Telegram"], ["email", "Email"]] as const).map(([app, label]) => <button key={app} type="button" onClick={() => openIn(app)} className="btn flex-1 border border-line bg-surface px-3 hover:bg-moss">{label}</button>)}
        </div>
      )}
      {view === "gallery" && <p className="mt-4 text-sm text-muted">To send the photos themselves, close this, choose Select and then Share.</p>}
      <span role="status" className="sr-only">{copied ? "Link copied" : ""}</span>
      {error && <p role="alert" className="mt-3 text-sm font-semibold text-clay">{error}</p>}
      {manual && <input readOnly autoFocus aria-label="Link to copy" value={manual} onFocus={(e) => e.target.select()} className="mt-3 h-11 w-full rounded-md border border-line bg-white px-3 text-base" />}
    </form>
  );
}
