"use client";

import { useEffect, useState } from "react";
import { Check, Share2 } from "lucide-react";
import { BASE } from "@/lib/client";

/** Opens the phone's share menu, or copies the link where there is none. */
export function ShareButton({ trip, person, view }: { trip: { id: string; name: string }; person: { id: string; name: string } | null; view: "gallery" | "upload" }) {
  const [result, setResult] = useState<"copied" | "manual" | null>(null);
  const query = new URLSearchParams({ trip: trip.id, ...(view === "gallery" && person && { person: person.id }), ...(view === "upload" && { view }) });
  const path = `${BASE}/?${query}`;
  useEffect(() => setResult(null), [path]);

  async function share() {
    const url = new URL(path, location.origin).href;
    const text = view === "upload" ? `Add your photos and videos from ${trip.name}` : `Photos and videos from ${trip.name}`;
    // Computers have share menus too, but copying is what people expect there.
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      try {
        return await navigator.share({ title: `TripShots: ${trip.name}`, text, url });
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setResult("copied");
      setTimeout(() => setResult(null), 2500);
    } catch {
      setResult("manual");
    }
  }

  return (
    <div className="relative shrink-0">
      <button type="button" onClick={share} className="btn border border-line bg-surface px-3.5 hover:bg-moss" aria-label={view === "upload" ? "Share the upload link" : "Share this gallery"}>
        {result === "copied" ? <Check size={18} className="text-forest" aria-hidden /> : <Share2 size={18} aria-hidden />}
        <span className="hidden sm:inline">{result === "copied" ? "Link copied" : "Share"}</span>
      </button>
      <span role="status" className="sr-only">{result === "copied" ? "Link copied" : ""}</span>
      {result === "manual" && (
        <input readOnly autoFocus aria-label="Link to copy" value={new URL(path, location.origin).href} onFocus={(e) => e.target.select()} onBlur={() => setResult(null)} className="absolute right-0 top-12 z-10 h-11 w-[min(320px,80vw)] rounded-md border border-line bg-white px-3 text-base" />
      )}
    </div>
  );
}
