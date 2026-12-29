"use client";

import { Eye } from "lucide-react";
import { api } from "@/lib/client";
import { REACTIONS, type Item, type Reaction, type Social } from "@/lib/types";

export const LOOK: Record<Reaction, { emoji: string; name: string }> = {
  like: { emoji: "👍", name: "Like" },
  heart: { emoji: "❤️", name: "Heart" },
  celebrate: { emoji: "🎉", name: "Celebrate" },
  smile: { emoji: "😊", name: "Smile" },
  laugh: { emoji: "😂", name: "Laugh" },
  wow: { emoji: "😮", name: "Wow" },
};
export const NO_SOCIAL: Social = { views: 0, reactions: {}, mine: null };
const total = (social: Social) => Object.values(social.reactions).reduce((sum, n) => sum + n, 0);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export const sendSocial = (id: string, change: { view: true } | { reaction: Reaction | null }) =>
  api<Social>(`social/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) });

export const socialText = (item: Item) => {
  const social = item.social ?? NO_SOCIAL;
  return `${plural(social.views, "view")}, ${plural(total(social), "reaction")}`;
};

/** Views and the most used reactions, for under a photo. Opens the list of who it was. */
export function SocialLine({ item, onPeople }: { item: Item; onPeople: ((item: Item) => void) | null }) {
  const social = item.social ?? NO_SOCIAL;
  const count = total(social);
  const top = REACTIONS.filter((r) => social.reactions[r]).sort((a, b) => social.reactions[b]! - social.reactions[a]!).slice(0, 3);
  const line = (
    <>
      <span className="flex items-center gap-1"><Eye size="0.9375rem" aria-hidden /> {social.views.toLocaleString()}</span>
      {count > 0 && <span className="flex items-center gap-1"><span aria-hidden>{top.map((r) => LOOK[r].emoji).join("")}</span> {count.toLocaleString()}</span>}
    </>
  );
  const look = "flex min-h-9 items-center gap-3 px-0.5 text-sm tabular-nums text-muted";
  if (!onPeople || (!social.views && !count)) return <span className={look}>{line}</span>;
  return <button type="button" onClick={() => onPeople(item)} aria-label={`${socialText(item)} on ${item.name}. See who`} className={`${look} rounded-sm hover:text-forest`}>{line}</button>;
}

export function ReactionBar({ item, onSocial, onPeople }: { item: Item; onSocial: (id: string, social: Social) => void; onPeople: () => void }) {
  const social = item.social ?? NO_SOCIAL;

  async function react(kind: Reaction) {
    const next = social.mine === kind ? null : kind;
    // Shown at once, and put back if it could not be saved.
    const reactions = { ...social.reactions };
    if (social.mine) reactions[social.mine] = Math.max(0, (reactions[social.mine] ?? 1) - 1);
    if (next) reactions[next] = (reactions[next] ?? 0) + 1;
    onSocial(item.id, { ...social, reactions, mine: next });
    try {
      onSocial(item.id, await sendSocial(item.id, { reaction: next }));
    } catch {
      onSocial(item.id, social);
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-1 text-night-text">
      <button type="button" onClick={onPeople} aria-label={`${socialText(item)}. See who`} className="mr-2 flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm tabular-nums text-[#c3cdc4] underline underline-offset-4 hover:bg-night-soft"><Eye size="1.0625rem" aria-hidden /> {socialText(item)}</button>
      <div role="group" aria-label="Reactions" className="flex">
        {REACTIONS.map((kind) => {
          const n = social.reactions[kind] ?? 0;
          return (
            <button key={kind} type="button" aria-pressed={social.mine === kind} aria-label={`${LOOK[kind].name}, ${n}`} title={LOOK[kind].name} onClick={() => react(kind)} className={`flex h-11 min-w-11 items-center justify-center gap-1 rounded-md px-1.5 text-sm tabular-nums ${social.mine === kind ? "bg-forest" : "hover:bg-night-soft"}`}>
              <span className="text-xl leading-none" aria-hidden>{LOOK[kind].emoji}</span>{n > 0 && n.toLocaleString()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
