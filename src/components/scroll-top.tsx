"use client";

import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";

/** Appears after scrolling down a page or so. `raised` keeps it above the upload box. */
export function ScrollTop({ raised = false }: { raised?: boolean }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const update = () => setShown(scrollY > innerHeight);
    update();
    addEventListener("scroll", update, { passive: true });
    return () => removeEventListener("scroll", update);
  }, []);
  if (!shown) return null;
  const top = () => scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return (
    <button type="button" onClick={top} aria-label="Back to top" className={`fixed right-4 z-20 grid size-12 place-items-center rounded-full border border-line bg-surface text-forest shadow-[0_6px_20px_rgb(28_42_34/0.2)] hover:bg-moss md:right-8 ${raised ? "bottom-[calc(max(16px,env(safe-area-inset-bottom))+116px)]" : "bottom-[max(16px,env(safe-area-inset-bottom))]"}`}>
      <ArrowUp size="1.375rem" aria-hidden />
    </button>
  );
}
