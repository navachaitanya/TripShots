"use client";

import { useEffect, useState } from "react";
import { Dialog } from "radix-ui";
import { Eye, X } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import type { Item, SocialPeople } from "@/lib/types";
import { LOOK } from "./reactions";

/** Who opened a photo or video, and who reacted. */
export function PeopleDialog({ item, onClose }: { item: Item | null; onClose: () => void }) {
  return (
    <Dialog.Root open={Boolean(item)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        {/* Above the viewer, which can be open underneath. */}
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-night/60" />
        <Dialog.Content className="fixed inset-x-4 top-[12dvh] z-[61] mx-auto max-h-[76dvh] max-w-md overflow-y-auto rounded-lg bg-sand px-5 pb-5 pt-4 text-ink outline-none sm:px-7">
          <div className="flex items-center justify-between gap-3">
            <Dialog.Title className="text-xl font-bold tracking-tight">Views and reactions</Dialog.Title>
            <Dialog.Close className="-mr-2 grid size-11 shrink-0 place-items-center rounded-md hover:bg-moss" aria-label="Close"><X size="1.25rem" /></Dialog.Close>
          </div>
          <Dialog.Description className="truncate text-muted">{item?.name}</Dialog.Description>
          {item && <People key={item.id} id={item.id} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function People({ id }: { id: string }) {
  const [result, setResult] = useState<SocialPeople | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    api<SocialPeople>(`social/${id}`).then(
      (people) => { if (!gone) setResult(people); },
      (cause) => { if (!gone) setError(cause instanceof ApiError ? cause.message : "Something went wrong."); },
    );
    return () => { gone = true; };
  }, [id]);

  if (error) return <p role="alert" className="mt-4 text-clay">{error}</p>;
  if (!result) return <p role="status" className="mt-4 text-muted">Loading</p>;
  const { people, others } = result;
  if (!people.length && !others) return <p className="mt-4 text-muted">Nobody has opened this yet.</p>;
  return (
    <>
      {people.length > 0 && (
        <ul className="mt-4 divide-y divide-line rounded-md border border-line bg-surface">
          {people.map((p, i) => (
            <li key={i} className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="break-words font-medium">{p.name ?? p.device}{p.own && <span className="font-normal text-muted"> (you)</span>}</p>
                <p className="text-sm text-muted">{p.name ? p.device : "No name yet"}</p>
              </div>
              {p.reaction
                ? <span role="img" aria-label={LOOK[p.reaction].name} className="text-2xl leading-none">{LOOK[p.reaction].emoji}</span>
                : <Eye size="1.125rem" className="text-muted" aria-label="Viewed" />}
            </li>
          ))}
        </ul>
      )}
      {others > 0 && <p className="mt-3 text-sm text-muted">{people.length ? "And " : ""}{others} from earlier, no longer known.</p>}
      <p className="mt-3 text-sm text-muted">Names come from a login, an upload folder or a personal link.</p>
    </>
  );
}
