"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Minus, Pause, Play, Plus } from "lucide-react";

const MAX = 8;
const STEP = 1.5;
const DOUBLE_TAP = 2.5;
/** From here a preview starts to look soft. */
const DETAIL = 1.8;
/** Height of the browser's own video controls. A finger there moves the time, not the picture. */
const CONTROLS = 84;

export type ZoomLevel = "none" | "zoomed" | "detail";
type View = { scale: number; x: number; y: number };
type Point = { x: number; y: number };
const START: View = { scale: 1, x: 0, y: 0 };

/**
 * Zooms what is inside: scroll wheel, trackpad, two fingers, double tap, buttons, or the keys + - 0. Drag to move around.
 * Swiping sideways goes to the next file while nothing is zoomed.
 */
export function Zoom({ video, playing, onTogglePlay, onLevel, onSwipe, children, ...rest }: {
  video: boolean;
  playing: boolean;
  onTogglePlay: () => void;
  onLevel: (level: ZoomLevel) => void;
  onSwipe: (step: number) => void;
} & Pick<React.ComponentProps<"div">, "children" | "style" | "onContextMenu">) {
  const stage = useRef<HTMLDivElement>(null);
  const [view, setView] = useState(START);
  const now = useRef(START);
  const [moving, setMoving] = useState(false);
  const zoomed = view.scale > 1;

  /** Zooms around a point, given from the middle of the stage, and moves by dx and dy. */
  const change = useCallback((ratio: number, at: Point = { x: 0, y: 0 }, dx = 0, dy = 0) => {
    const box = stage.current;
    if (!box) return;
    const old = now.current;
    let scale = Math.min(MAX, Math.max(1, old.scale * ratio));
    if (scale < 1.02) scale = 1;
    const by = scale / old.scale;
    // The picture must not leave the stage, and stays in the middle where it is smaller than the stage.
    const media = box.querySelector<HTMLImageElement | HTMLVideoElement>("img, video");
    const width = media instanceof HTMLVideoElement ? media.videoWidth : (media?.naturalWidth ?? 0);
    const height = media instanceof HTMLVideoElement ? media.videoHeight : (media?.naturalHeight ?? 0);
    const fit = width && height ? Math.min(box.clientWidth / width, box.clientHeight / height) : 0;
    const keep = (value: number, size: number, room: number) => {
      const limit = Math.max(0, ((size ? size * fit : room) * scale - room) / 2);
      return Math.min(limit, Math.max(-limit, value));
    };
    now.current = scale === 1 ? START : {
      scale,
      x: keep(at.x - (at.x - old.x) * by + dx, width, box.clientWidth),
      y: keep(at.y - (at.y - old.y) * by + dy, height, box.clientHeight),
    };
    setView(now.current);
  }, []);

  const level: ZoomLevel = view.scale >= DETAIL ? "detail" : zoomed ? "zoomed" : "none";
  const report = useRef(onLevel);
  useEffect(() => { report.current = onLevel; });
  useEffect(() => report.current(level), [level]);

  const fromMiddle = (e: { clientX: number; clientY: number }): Point => {
    const box = stage.current!.getBoundingClientRect();
    return { x: e.clientX - box.left - box.width / 2, y: e.clientY - box.top - box.height / 2 };
  };

  useEffect(() => {
    const box = stage.current!;
    // React listens to the wheel passively, which would let the whole page zoom along with a trackpad.
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const lines = e.deltaMode === 1 ? 16 : 1;
      const delta = Math.max(-150, Math.min(150, e.deltaY * lines));
      change(Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.002)), fromMiddle(e));
    };
    // Safari on a Mac reports two fingers on the trackpad in its own way. On iPhones it does so on top of the touches.
    let last = 1;
    const gesture = (e: Event) => {
      e.preventDefault();
      const { scale, clientX, clientY } = e as Event & { scale: number; clientX: number; clientY: number };
      if (e.type === "gesturestart") last = 1;
      else if (!fingers.current.size) {
        change(scale / last, fromMiddle({ clientX, clientY }));
        last = scale;
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "+" || e.key === "=") change(STEP);
      if (e.key === "-") change(1 / STEP);
      if (e.key === "0") change(0);
    };
    const size = new ResizeObserver(() => change(1));
    size.observe(box);
    box.addEventListener("wheel", wheel, { passive: false });
    box.addEventListener("gesturestart", gesture);
    box.addEventListener("gesturechange", gesture);
    addEventListener("keydown", key);
    return () => {
      size.disconnect();
      box.removeEventListener("wheel", wheel);
      box.removeEventListener("gesturestart", gesture);
      box.removeEventListener("gesturechange", gesture);
      removeEventListener("keydown", key);
    };
  }, [change]);

  const fingers = useRef(new Map<number, Point>());
  /** What the current touch or click did so far */
  const gestureInfo = useRef({ from: { x: 0, y: 0 }, at: 0, several: false, blocked: false, far: false });
  const lastTap = useRef({ x: 0, y: 0, at: 0 });

  function down(e: React.PointerEvent) {
    if ((e.target as Element).closest("button, a") || (e.pointerType === "mouse" && e.button !== 0)) return;
    const point = fromMiddle(e);
    fingers.current.set(e.pointerId, point);
    if (fingers.current.size === 1) {
      const inControls = video && !zoomed && point.y > stage.current!.clientHeight / 2 - CONTROLS;
      gestureInfo.current = { from: point, at: Date.now(), several: false, blocked: inControls || (window.visualViewport?.scale ?? 1) > 1.05, far: false };
    } else gestureInfo.current.several = true;
    if (zoomed || fingers.current.size > 1) {
      stage.current!.setPointerCapture(e.pointerId);
      setMoving(true);
    }
  }

  function move(e: React.PointerEvent) {
    const before = fingers.current.get(e.pointerId);
    if (!before) return;
    const point = fromMiddle(e);
    const { from } = gestureInfo.current;
    if (Math.hypot(point.x - from.x, point.y - from.y) > 10) gestureInfo.current.far = true;
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    fingers.current.set(e.pointerId, point);
    if (other) {
      const spread = (a: Point) => Math.max(20, Math.hypot(a.x - other.x, a.y - other.y));
      // The middle between two fingers moves half as far as the finger that moved.
      change(spread(point) / spread(before), { x: (before.x + other.x) / 2, y: (before.y + other.y) / 2 }, (point.x - before.x) / 2, (point.y - before.y) / 2);
    } else if (now.current.scale > 1) change(1, undefined, point.x - before.x, point.y - before.y);
  }

  function up(e: React.PointerEvent) {
    if (!fingers.current.delete(e.pointerId) || fingers.current.size) return;
    setMoving(false);
    const { from, at, several, blocked, far } = gestureInfo.current;
    if (several || blocked || e.type === "pointercancel") return;
    const point = fromMiddle(e);
    const dx = point.x - from.x, dy = point.y - from.y;
    if (far) {
      if (now.current.scale === 1 && e.pointerType !== "mouse" && Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) onSwipe(dx < 0 ? 1 : -1);
      return;
    }
    if (Date.now() - at > 400) return;
    const twice = Date.now() - lastTap.current.at < 320 && Math.hypot(point.x - lastTap.current.x, point.y - lastTap.current.y) < 40;
    lastTap.current = twice ? { x: 0, y: 0, at: 0 } : { ...point, at: Date.now() };
    // An unzoomed video has the browser's own controls, which already use taps.
    if (video && !zoomed) return;
    if (video) onTogglePlay();
    if (twice) change(zoomed ? 0 : DOUBLE_TAP, point);
  }

  const button = "grid size-11 place-items-center rounded-md hover:bg-night-soft disabled:opacity-35";
  return (
    <div
      {...rest}
      ref={stage}
      className={`absolute inset-0 touch-none select-none overflow-hidden ${zoomed ? (moving ? "cursor-grabbing" : "cursor-grab") : ""}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDragStart={(e) => e.preventDefault()}
    >
      <div className="absolute inset-0" style={zoomed ? { transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` } : undefined}>{children}</div>
      <div role="group" aria-label="Zoom" className="absolute right-2 top-2 z-[1] flex items-center rounded-md bg-night/75">
        {zoomed && (
          <>
            {video && <button type="button" className={button} onClick={onTogglePlay} aria-label={playing ? "Pause video" : "Play video"}>{playing ? <Pause size="1.1875rem" /> : <Play size="1.1875rem" />}</button>}
            <button type="button" className={button} onClick={() => change(1 / STEP)} aria-label="Zoom out"><Minus size="1.1875rem" /></button>
            <button type="button" className="h-11 min-w-14 rounded-md px-1 text-sm font-semibold tabular-nums hover:bg-night-soft" onClick={() => change(0)} aria-label={`${Math.round(view.scale * 100)}%. Show the whole picture`}>{Math.round(view.scale * 100)}%</button>
          </>
        )}
        <button type="button" className={button} disabled={view.scale >= MAX} onClick={() => change(STEP)} aria-label="Zoom in"><Plus size="1.1875rem" /></button>
      </div>
    </div>
  );
}
