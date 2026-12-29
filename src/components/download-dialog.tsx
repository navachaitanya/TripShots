"use client";

import { useEffect, useState } from "react";
import { Dialog } from "radix-ui";
import { Check, Download, X } from "lucide-react";
import { api, ApiError, BASE, formatSize } from "@/lib/client";
import type { DownloadPlan } from "@/lib/types";

export type DownloadRequest = { folderId: string; title: string; ids?: string[] };

export function DownloadDialog({ request, onClose }: { request: DownloadRequest | null; onClose: () => void }) {
  return (
    <Dialog.Root open={Boolean(request)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-night/50" />
        <Dialog.Content className="fixed inset-x-4 top-[12dvh] z-50 mx-auto max-h-[80dvh] max-w-md overflow-y-auto rounded-lg bg-sand px-5 pb-6 pt-4 outline-none sm:px-7">
          <div className="flex items-start justify-between gap-3">
            <Dialog.Title className="min-w-0 break-words pt-2 text-xl font-bold tracking-tight">{request?.title}</Dialog.Title>
            <Dialog.Close className="-mr-2 grid size-11 shrink-0 place-items-center rounded-md hover:bg-moss" aria-label="Close"><X size="1.25rem" /></Dialog.Close>
          </div>
          {request && <Parts request={request} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Parts({ request }: { request: DownloadRequest }) {
  const [plan, setPlan] = useState<DownloadPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [started, setStarted] = useState<number[]>([]);

  useEffect(() => {
    let gone = false;
    setError(null);
    api<DownloadPlan>("downloads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ folderId: request.folderId, ids: request.ids }) }).then(
      (result) => { if (!gone) setPlan(result); },
      (cause) => { if (!gone) setError(cause instanceof ApiError ? cause.message : "Something went wrong."); },
    );
    return () => { gone = true; };
  }, [request, round]);

  if (error) {
    return (
      <>
        <Dialog.Description role="alert" className="mt-1 text-clay">{error}</Dialog.Description>
        <button type="button" onClick={() => setRound(round + 1)} className="btn mt-4 border border-line bg-surface hover:bg-moss">Try again</button>
      </>
    );
  }
  if (!plan) return <Dialog.Description role="status" className="mt-1 text-muted">Adding up the files</Dialog.Description>;

  const files = plan.parts.reduce((sum, p) => sum + p.files, 0);
  const bytes = plan.parts.reduce((sum, p) => sum + p.bytes, 0);
  const several = plan.parts.length > 1;
  return (
    <>
      <Dialog.Description className="mt-1 text-muted">
        {files.toLocaleString()} {files === 1 ? "file" : "files"}, {formatSize(bytes)}, in original quality.
        {plan.skipped > 0 && ` ${plan.skipped.toLocaleString()} ${plan.skipped === 1 ? "file is" : "files are"} left out, because downloads are turned off for their folder.`}
        {several && ` Split into ${plan.parts.length} ZIP files. Download them one at a time.`}
      </Dialog.Description>
      <ul className="mt-5 grid gap-2">
        {plan.parts.map((part, i) => {
          const done = started.includes(i);
          return (
            <li key={i}>
              <a href={`${BASE}/api/downloads/${plan.id}?part=${i + 1}`} download onClick={() => setStarted((old) => [...old, i])} className={`btn w-full ${done ? "border border-line bg-surface hover:bg-moss" : "bg-forest text-white hover:bg-forest-deep"}`}>
                {done ? <Check size="1.125rem" aria-hidden /> : <Download size="1.125rem" aria-hidden />}
                {several ? `Part ${i + 1}` : "Download ZIP"} ({formatSize(part.bytes)}){done && ", started"}
              </a>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-sm text-muted">Your browser shows the progress. Open the ZIP file afterwards to see the photos. On an iPhone it is in the Files app, under Downloads.</p>
    </>
  );
}
