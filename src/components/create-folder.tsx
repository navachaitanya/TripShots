"use client";

import { useState } from "react";
import { Dialog } from "radix-ui";
import { FolderPlus, X } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import type { Folder, Trip } from "@/lib/types";

export function CreateFolder({ trip, suggestedName, open, onOpenChange, onCreated }: { trip: Trip; suggestedName: string; open: boolean; onOpenChange: (open: boolean) => void; onCreated: (tripId: string, folder: Folder) => void }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-night/50" />
        {/* Near the top on phones, so the keyboard does not cover it. */}
        <Dialog.Content className="fixed inset-x-4 top-[12dvh] z-50 mx-auto max-h-[80dvh] max-w-md overflow-y-auto rounded-lg bg-sand px-5 pb-6 pt-4 outline-none sm:px-7">
          <div className="flex items-center justify-between gap-3">
            <Dialog.Title className="text-xl font-bold tracking-tight">Create your folder</Dialog.Title>
            <Dialog.Close className="-mr-2 grid size-11 shrink-0 place-items-center rounded-md hover:bg-moss" aria-label="Close"><X size="1.25rem" /></Dialog.Close>
          </div>
          <Dialog.Description className="break-words text-muted">Your photos and videos from {trip.name} will be kept in it.</Dialog.Description>
          <CreateForm trip={trip} suggestedName={suggestedName} onCreated={onCreated} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function CreateForm({ trip, suggestedName, onCreated }: { trip: Trip; suggestedName: string; onCreated: (tripId: string, folder: Folder) => void }) {
  const [name, setName] = useState(suggestedName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return setError("Enter your name first.");
    setBusy(true);
    setError(null);
    try {
      const { folder } = await api<{ folder: Folder }>("folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tripId: trip.id, name }),
      });
      onCreated(trip.id, folder);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The folder could not be created.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={create} className="mt-5">
      <label htmlFor="folder-name" className="mb-1.5 block font-semibold">Your name</label>
      <input
        id="folder-name"
        value={name}
        maxLength={40}
        autoComplete="name"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? "folder-error" : undefined}
        onChange={(e) => { setName(e.target.value); setError(null); }}
        className={`h-12 w-full rounded-md border bg-white px-3.5 text-base ${error ? "border-clay" : "border-line"}`}
      />
      {error && <p id="folder-error" role="alert" className="mt-1.5 text-sm font-semibold text-clay">{error}</p>}
      <button type="submit" disabled={busy} className="btn mt-4 h-12 w-full bg-forest text-white hover:bg-forest-deep disabled:opacity-60"><FolderPlus size="1.1875rem" aria-hidden /> {busy ? "Creating" : "Create my folder"}</button>
    </form>
  );
}
