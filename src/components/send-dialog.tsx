"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { Download, Share2, X } from "lucide-react";
import { ApiError, formatSize, mediaUrl } from "@/lib/client";
import { canSendFiles, hasShareMenu, prepareFile, roundLimits, saveFiles, type SendSize } from "@/lib/send-files";
import type { Item } from "@/lib/types";

export const MAX_SEND = 100;
const files = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;

/** Passes photos and videos themselves, not a link, to WhatsApp, email, AirDrop and other apps. */
export function SendDialog({ items, onClose }: { items: Item[] | null; onClose: () => void }) {
  return (
    <Dialog.Root open={Boolean(items)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        {/* Above the viewer, which can be open underneath. */}
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-night/60" />
        <Dialog.Content className="fixed inset-x-4 top-[10dvh] z-[61] mx-auto max-h-[82dvh] max-w-md overflow-y-auto rounded-lg bg-sand px-5 pb-6 pt-4 text-ink outline-none sm:px-7">
          <div className="flex items-center justify-between gap-3">
            <Dialog.Title className="text-xl font-bold tracking-tight">Share {items?.length === 1 ? (items[0].kind === "video" ? "this video" : "this photo") : files(items?.length ?? 0)}</Dialog.Title>
            <Dialog.Close className="-mr-2 grid size-11 shrink-0 place-items-center rounded-md hover:bg-moss" aria-label="Close"><X size="1.25rem" /></Dialog.Close>
          </div>
          {items && <Send items={items} onClose={onClose} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

type Problem = { item: Item; text: string };
type Step =
  | { name: "choose" }
  | { name: "preparing"; at: number; percent: number }
  | { name: "ready"; files: File[]; next: number }
  | { name: "done" };

function Send({ items, onClose }: { items: Item[]; onClose: () => void }) {
  const [step, setStep] = useState<Step>({ name: "choose" });
  const [size, setSize] = useState<SendSize>("optimized");
  const [problems, setProblems] = useState<Problem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [menu] = useState(hasShareMenu);
  const stop = useRef<AbortController>(null);
  /** A file that did not fit in the last round */
  const spare = useRef<{ index: number; file: File } | null>(null);
  useEffect(() => () => stop.current?.abort(), []);

  const hasVideo = items.some((i) => i.kind === "video");
  const hasPhoto = items.some((i) => i.kind === "photo");
  const total = items.reduce((sum, i) => sum + i.size, 0);
  const choices: { id: SendSize; label: string; text: string }[] = [
    { id: "optimized", label: "Optimized", text: `Looks good everywhere and is much smaller.${hasPhoto ? " Photos up to 2048 pixels." : ""}${hasVideo ? " Videos in 1080p." : ""}` },
    { id: "compressed", label: "Compressed", text: `Fastest to send.${hasPhoto ? " Photos up to 1280 pixels." : ""}${hasVideo ? " Videos in 720p." : ""}` },
    { id: "original", label: "Original", text: `Full quality, unchanged. ${formatSize(total)}${items.length > 1 ? " together" : ""}.` },
  ];

  /** Gets the files of one round. The share menu needs a fresh tap, so it opens only after this. */
  async function prepare(wanted: SendSize, from: number) {
    const control = (stop.current = new AbortController());
    const limits = roundLimits();
    const round: File[] = [];
    let bytes = 0, index = from;
    setError(null);
    for (; index < items.length && round.length < limits.files; index++) {
      const item = items[index];
      setStep({ name: "preparing", at: index, percent: 0 });
      try {
        const file = spare.current?.index === index ? spare.current.file : await prepareFile(item, wanted, control.signal, (percent) => setStep({ name: "preparing", at: index, percent }));
        spare.current = null;
        if (menu && !canSendFiles([file])) {
          setProblems((old) => [...old, { item, text: "This browser cannot share this format. Choose Optimized, or save it." }]);
          continue;
        }
        if (round.length && bytes + file.size > limits.bytes) {
          spare.current = { index, file };
          break;
        }
        round.push(file);
        bytes += file.size;
      } catch (cause) {
        if (control.signal.aborted) return;
        setProblems((old) => [...old, { item, text: cause instanceof ApiError ? cause.message : "This file could not be prepared." }]);
      }
    }
    if (control.signal.aborted) return;
    setStep(round.length ? { name: "ready", files: round, next: index } : { name: "done" });
  }

  function choose(wanted: SendSize) {
    setSize(wanted);
    setProblems([]);
    spare.current = null;
    prepare(wanted, 0);
  }

  const goOn = (next: number) => (next < items.length ? prepare(size, next) : problems.length ? setStep({ name: "done" }) : onClose());

  async function share(round: File[], next: number) {
    setError(null);
    try {
      await navigator.share({ files: round });
      goOn(next);
    } catch (cause) {
      if ((cause as Error).name !== "AbortError") setError("This browser refused to share these files. Try Compressed, or save them and share them from your gallery.");
    }
  }

  const back = <button type="button" onClick={() => { stop.current?.abort(); setStep({ name: "choose" }); setProblems([]); setError(null); }} className="btn px-3 text-forest hover:bg-moss">Choose another size</button>;

  return (
    <>
      {step.name === "choose" && (
        <>
          <Dialog.Description className="text-muted">{menu ? "Send it with WhatsApp, Telegram, email, AirDrop, Quick Share or any other app. Choose a size first." : "This browser cannot pass files to other apps. Choose a size to save, then share it from your device."}</Dialog.Description>
          <div className="mt-5 grid gap-2">
            {choices.map(({ id, label, text }) => (
              <button key={id} type="button" onClick={() => choose(id)} className="rounded-md border border-line bg-surface px-4 py-3 text-left hover:border-forest hover:bg-moss">
                <span className="block font-semibold">{label}</span>
                <span className="block text-[0.9375rem] text-muted">{text}</span>
              </button>
            ))}
          </div>
          {hasVideo && <p className="mt-3 text-sm text-muted">The first time a long video is made smaller, it can take several minutes.</p>}
        </>
      )}

      {step.name === "preparing" && (
        <>
          <Dialog.Description role="status" className="mt-1 text-muted">
            {items.length > 1 ? `Preparing file ${step.at + 1} of ${items.length}` : "Preparing the file"}{step.percent > 0 && `, video ${step.percent}%`}
          </Dialog.Description>
          <div role="progressbar" aria-label="Preparing" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(((step.at + step.percent / 100) / items.length) * 100)} className="mt-4 h-1.5 overflow-hidden rounded-sm bg-line">
            <div className="h-full min-w-[8%] bg-forest transition-[width] duration-300 motion-safe:animate-pulse" style={{ width: `${((step.at + step.percent / 100) / items.length) * 100}%` }} />
          </div>
          <div className="mt-4">{back}</div>
        </>
      )}

      {step.name === "ready" && (
        <>
          <Dialog.Description role="status" className="mt-1 text-muted">
            {files(step.files.length)} ready, {formatSize(step.files.reduce((sum, f) => sum + f.size, 0))}.{step.next < items.length && ` Apps accept a limited number at a time, so the other ${items.length - step.next} follow after this.`}
          </Dialog.Description>
          <div className="mt-5 flex flex-wrap gap-2">
            {menu && <button type="button" onClick={() => share(step.files, step.next)} className="btn flex-1 bg-forest text-white hover:bg-forest-deep"><Share2 size="1.125rem" aria-hidden /> Share</button>}
            <button type="button" onClick={() => saveFiles(step.files).then(() => goOn(step.next))} className={`btn flex-1 ${menu ? "border border-line bg-surface hover:bg-moss" : "bg-forest text-white hover:bg-forest-deep"}`}><Download size="1.125rem" aria-hidden /> Save</button>
          </div>
          <div className="mt-2">{back}</div>
        </>
      )}

      {step.name === "done" && <><Dialog.Description className="mt-1 text-muted">{problems.length === items.length ? "Nothing could be shared this way." : "The other files were shared."}</Dialog.Description><div className="mt-3">{back}</div></>}

      {error && <p role="alert" className="mt-3 text-sm font-semibold text-clay">{error}</p>}
      {problems.length > 0 && step.name !== "choose" && (
        <ul className="mt-4 divide-y divide-line rounded-md border border-line bg-surface">
          {problems.map(({ item, text }) => (
            <li key={item.id} className="flex items-center gap-2 px-4 py-2.5">
              <div className="min-w-0 flex-1"><p className="truncate font-medium">{item.name}</p><p className="text-sm text-clay">{text}</p></div>
              <a href={`${mediaUrl(item.id)}?download`} download={item.name} className="grid size-11 shrink-0 place-items-center rounded-md text-forest hover:bg-moss" aria-label={`Save the original of ${item.name}`}><Download size="1.1875rem" /></a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
