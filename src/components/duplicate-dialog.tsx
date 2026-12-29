"use client";

import { useState } from "react";
import { Dialog } from "radix-ui";
import { formatSize } from "@/lib/client";
import { answerDuplicate, type DuplicateChoice, type Upload } from "@/lib/uploads";

const CHOICES: { id: DuplicateChoice; label: string; text: string }[] = [
  { id: "skip", label: "Skip", text: "Keep the file that is there. Nothing is uploaded." },
  { id: "replace", label: "Replace", text: "Keep one copy, with the name of the new file." },
  { id: "keep", label: "Keep both", text: "Upload it too. If the name is taken, a number such as -1 is added." },
];

/** Asks what to do with files whose contents are already in the folder. Other uploads go on meanwhile. */
export function DuplicateDialog({ uploads }: { uploads: Upload[] }) {
  const [all, setAll] = useState(true);
  const asking = uploads.filter((u) => u.status === "asking");
  const u = asking[0];
  return (
    <Dialog.Root open={Boolean(u)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-night/50" />
        <Dialog.Content onEscapeKeyDown={(e) => e.preventDefault()} className="fixed inset-x-4 top-[10dvh] z-50 mx-auto max-h-[84dvh] max-w-md overflow-y-auto rounded-lg bg-sand px-5 pb-5 pt-5 outline-none sm:px-7">
          {u && (
            <>
              <Dialog.Title className="text-xl font-bold tracking-tight">This file is already there</Dialog.Title>
              <Dialog.Description className="mt-1 break-words text-muted">
                <strong className="text-ink">{u.name}</strong> ({formatSize(u.size)}) is identical to {u.existing === u.name ? "a file with the same name" : <strong className="text-ink">{u.existing}</strong>} in {u.folder.name}&apos;s folder.
              </Dialog.Description>
              <div className="mt-5 grid gap-2">
                {CHOICES.map(({ id, label, text }) => (
                  <button key={id} type="button" onClick={() => answerDuplicate(u.key, id, all)} className="rounded-md border border-line bg-surface px-4 py-3 text-left hover:border-forest hover:bg-moss">
                    <span className="block font-semibold">{label}</span>
                    <span className="block text-[0.9375rem] text-muted">{text}</span>
                  </button>
                ))}
              </div>
              <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 font-medium">
                <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} className="size-5 accent-forest" />
                Do this for all duplicates{asking.length > 1 && ` (${asking.length} so far)`}
              </label>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
