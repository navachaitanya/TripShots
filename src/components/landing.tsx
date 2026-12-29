"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowRight, Pause, Play } from "lucide-react";
import { CREDITS, PHOTOS, type Photo } from "@/lib/landing-photos";
import { Logo } from "./brand";
import { BridgeScene, CameraScene, DamScene, FallsScene, JeepScene } from "./landing-scenes";
import "./landing.css";

const PHOTOS_LINK = "/?view=gallery";
const UPLOAD_LINK = "/?view=upload";
const SLIDE_MS = 6500;

const SLIDES = [
  { photo: PHOTOS.road, name: "Maredumilli", place: "Andhra Pradesh" },
  { photo: PHOTOS.munnar, name: "Munnar", place: "Kerala" },
  { photo: PHOTOS.lambasingi, name: "Lambasingi", place: "Andhra Pradesh" },
  { photo: PHOTOS.pangong, name: "Pangong Lake", place: "Ladakh" },
];

/** Along the Sileru. Places without a free photo have a drawing, marked as one. */
const RIVER: { name: string; text: string; photo?: Photo; Scene?: () => React.ReactNode }[] = [
  { name: "Sileru", photo: PHOTOS.canal, text: "Green water between forest banks, here in the canal at Donkarayi." },
  { name: "Donkarayi Dam", photo: PHOTOS.donkarayi, text: "The gates open, and the river thunders down the wall." },
  { name: "Sileru Power House", photo: PHOTOS.powerhouse, text: "Pipes carry the water down the hill to the turbines at Mothugudem." },
  { name: "Mothugudem Lake", photo: PHOTOS.mothugudem, text: "Tall trees close over the road that takes you there." },
  { name: "Polluru Dam", Scene: DamScene, text: "Still water on one side, a long drop on the other." },
  { name: "Polluru Waterfalls", Scene: FallsScene, text: "You walk through the forest until you hear it." },
  { name: "Pushpa Bridge", Scene: BridgeScene, text: "Stop the car. Everyone wants a photo here." },
];

const HILLS = [
  { photo: PHOTOS.lambasingi, name: "Lambasingi", text: "Get up before the sun. The clouds lie in the valley below you, and by mid-morning they are gone." },
  { photo: PHOTOS.munnar, name: "Munnar", text: "Tea gardens cover hill after hill, with narrow paths running between the rows." },
  { photo: PHOTOS.topstation, name: "Top Station", text: "The tea ends, the ground drops away, and the mountains open up in front of you." },
];

const LAKES = [
  { photo: PHOTOS.pangong, name: "Pangong Lake", place: "Ladakh", text: "Water so clear that you can count the stones." },
  { photo: PHOTOS.kodaikanal, name: "Kodaikanal Lake", place: "Tamil Nadu", text: "A slow boat and a cool afternoon." },
  { photo: PHOTOS.dal, name: "Dal Lake", place: "Srinagar", text: "Char Chinar, a small island named after its chinar trees." },
];

const STEPS = [
  ["Open your trip", "Each trip has its own place, with a folder for every friend."],
  ["Create your folder", "Type your name once. This device remembers it."],
  ["Add your photos and videos", "They are kept in original quality, exactly as you took them."],
];

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Fades in [data-reveal] once, and gives each [data-scroll] its progress through the screen as --p, from 0 to 1. */
function useScrollMotion() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const page = root.current;
    if (!page || calm()) return;
    const seen = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-in"); seen.unobserve(e.target); }
    }, { rootMargin: "0px 0px -12% 0px" });
    page.querySelectorAll("[data-reveal]").forEach((el) => seen.observe(el));
    page.classList.add("has-motion");

    // Rows that slide sideways get the distance they have to travel.
    const measure = () => page.querySelectorAll<HTMLElement>("[data-run]").forEach((row) => {
      row.closest<HTMLElement>("[data-scroll]")!.style.setProperty("--run", `${Math.max(0, row.scrollWidth - row.parentElement!.clientWidth)}px`);
    });
    measure();
    const moving = [...page.querySelectorAll<HTMLElement>("[data-scroll]")];
    let frame = 0;
    const update = () => {
      frame = 0;
      const height = innerHeight;
      const places = moving.map((el) => el.getBoundingClientRect());
      moving.forEach((el, i) => {
        const { top, bottom, height: own } = places[i];
        if (bottom < -height || top > height * 2) return;
        // A pinned section counts from when it sticks, everything else from when it comes into view.
        const p = el.dataset.scroll === "pin" ? -top / (own - height) : (height - top) / (height + own);
        el.style.setProperty("--p", Math.min(1, Math.max(0, p)).toFixed(4));
      });
    };
    const resize = () => { measure(); ask(); };
    const ask = () => { frame ||= requestAnimationFrame(update); };
    update();
    addEventListener("scroll", ask, { passive: true });
    addEventListener("resize", resize);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(frame);
      removeEventListener("scroll", ask);
      removeEventListener("resize", resize);
    };
  }, []);
  return root;
}

function Picture({ photo, sizes, className = "", first = false, alt = photo.alt }: { photo: Photo; sizes: string; className?: string; first?: boolean; alt?: string }) {
  const { small, large } = photo;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={(large ?? small).src}
      srcSet={large && `${small.src} ${small.width}w, ${large.src} ${large.width}w`}
      sizes={sizes}
      width={small.width}
      height={small.height}
      alt={alt}
      loading={first ? "eager" : "lazy"}
      fetchPriority={first ? "high" : "auto"}
      decoding="async"
      className={`object-cover ${className}`}
    />
  );
}

export function Landing() {
  const root = useScrollMotion();
  return (
    <div ref={root} className="landing bg-night text-night-text">
      <Hero />
      <main>
        <Forest />
        <River />
        <Hills />
        <Lakes />
        <Steps />
        <Closing />
      </main>
    </div>
  );
}

function Hero() {
  const [slide, setSlide] = useState(0);
  const [playing, setPlaying] = useState(false);
  /** The other photos load after the first one is on the screen. */
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
    setPlaying(!calm());
  }, []);
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => setSlide((slide + 1) % SLIDES.length), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [playing, slide]);

  return (
    <header className="relative isolate flex min-h-svh flex-col overflow-hidden">
      <div className="absolute inset-0 -z-10" data-scroll="hero">
        <div className="hero-drift absolute inset-0">
          {SLIDES.map(({ photo, name }, i) => (i === 0 || ready) && (
            <div key={name} aria-hidden={i !== slide} className={`hero-slide absolute inset-0 ${i === slide ? "is-on" : ""}`}>
              <Picture photo={photo} sizes="(orientation: portrait) 130vh, 100vw" first={i === 0} className="size-full" />
            </div>
          ))}
        </div>
        <div className="hero-shade absolute inset-0" />
        <div className="mist mist-a" /><div className="mist mist-b" />
        <Birds />
      </div>

      <div className="flex items-center justify-between gap-4 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] md:px-12 md:pt-7">
        <Logo />
        <nav aria-label="On this page" className="flex items-center gap-1 font-semibold">
          {[["#forest", "Forest"], ["#sileru", "Sileru"], ["#hills", "Hills"], ["#lakes", "Lakes"]].map(([to, name]) => <a key={to} href={to} className="hidden min-h-11 items-center rounded-md px-3.5 hover:bg-white/15 sm:inline-flex">{name}</a>)}
          <Link href={PHOTOS_LINK} className="btn ml-1 border border-white/50 text-white hover:bg-white/15">Photos</Link>
        </nav>
      </div>

      <div className="mt-auto grid gap-9 px-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-24 md:px-12 md:pb-10 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end">
        <div className="max-w-3xl">
          <h1 className="hero-title font-bold text-white">
            {["Every trip,", "every photo,", "together."].map((line, i) => <span key={line} className="hero-line"><span style={{ animationDelay: `${0.15 + i * 0.13}s` }}>{line} </span></span>)}
          </h1>
          <p className="hero-late mt-5 max-w-lg text-lg text-white/90">Add your trip photos and videos in original quality, and see everyone&apos;s in one gallery.</p>
          <div className="hero-late mt-7 flex flex-wrap gap-3" style={{ animationDelay: "0.85s" }}>
            <TripButtons />
          </div>
        </div>

        <div className="hero-late flex items-center gap-2.5" style={{ animationDelay: "1.1s" }}>
          <div role="group" aria-label="Places" className="grid flex-1 grid-cols-4 gap-2.5 xl:flex">
            {SLIDES.map(({ photo, name, place }, i) => (
              <button key={name} type="button" aria-pressed={i === slide} onClick={() => { setSlide(i); setPlaying(false); }} className={`hero-card relative overflow-hidden rounded-md text-left text-white ${i === slide ? "is-on" : ""}`}>
                {ready && <Picture photo={{ ...photo, large: undefined }} sizes="10rem" alt="" className="absolute inset-0 size-full" />}
                <span className="absolute inset-0 bg-gradient-to-t from-night/90 via-night/25 to-transparent" />
                <span className="absolute inset-x-1.5 bottom-2.5 md:inset-x-3">
                  <span className="block text-[0.6875rem] font-semibold leading-tight tracking-tight sm:text-sm">{name}</span>
                  <span className="hidden text-xs text-white/80 md:block">{place}</span>
                </span>
                {i === slide && playing && <span key={slide} className="hero-timer" style={{ animationDuration: `${SLIDE_MS}ms` }} />}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause the slideshow" : "Play the slideshow"} className="grid size-11 shrink-0 place-items-center rounded-full border border-white/50 bg-night/30 text-white hover:bg-white/20">
            {playing ? <Pause size="1.125rem" aria-hidden /> : <Play size="1.125rem" aria-hidden />}
          </button>
        </div>
      </div>
      <a href="#forest" aria-label="Scroll to the forest" className="hero-down absolute bottom-4 left-1/2 hidden size-11 place-items-center rounded-full text-white hover:bg-white/15 xl:grid"><ArrowDown size="1.375rem" aria-hidden /></a>
    </header>
  );
}

const Birds = () => (
  <svg viewBox="0 0 120 50" className="birds" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
    {[[20, 22, 1], [42, 12, 0.8], [58, 28, 0.9], [80, 16, 0.65], [96, 32, 0.7]].map(([x, y, s], i) => (
      <g key={i} transform={`translate(${x} ${y}) scale(${s})`}><path className="bird" style={{ animationDelay: `${-i * 0.23}s` }} d="M-9-3Q-4-7 0 0Q4-7 9-3" /></g>
    ))}
  </svg>
);

/** The waterfall grows from a print to the whole screen, then more prints land on it. */
function Forest() {
  const prints = [[PHOTOS.forest, "The forest"], [PHOTOS.jalatarangini, "Jala Tarangini falls"], [PHOTOS.river, "The river"]] as const;
  return (
    <section id="forest" aria-labelledby="forest-title" className="forest" data-scroll="pin">
      <div className="sticky top-0 h-svh overflow-hidden">
        <div className="forest-photo absolute inset-0"><Picture photo={PHOTOS.falls} sizes="(orientation: portrait) 190vh, 100vw" className="size-full" /><div className="absolute inset-0 bg-gradient-to-b from-night/75 via-night/25 to-night/60" /></div>
        <div className="forest-text absolute inset-x-0 px-5 text-center text-white">
          <h2 id="forest-title" className="forest-title font-bold">Maredumilli</h2>
          <p className="mx-auto mt-3 max-w-md text-lg text-white/90">Deep forest in the Eastern Ghats, where you hear the water before you see it.</p>
        </div>
        <div className="forest-prints">
          {prints.map(([photo, name], i) => (
            <figure key={name} className="print" style={{ "--i": i, "--tilt": `${[-6, 2, 7][i]}deg` } as React.CSSProperties}>
              <Picture photo={photo} sizes="(min-width: 60rem) 18rem, 40vw" className="aspect-[4/5] w-full rounded-[3px]" />
              <figcaption>{name}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

/** The two ways into the app: a jeep on its way, and a camera that prints. */
function TripButtons() {
  return (
    <>
      <Link href={PHOTOS_LINK} className="trip-btn bg-sand text-forest-deep hover:bg-white"><JeepScene /><span>See the photos</span><ArrowRight size="1.375rem" className="trip-arrow" aria-hidden /></Link>
      <Link href={UPLOAD_LINK} className="trip-btn bg-night/55 text-white outline-1 -outline-offset-1 outline-white/60 hover:bg-night/75"><CameraScene /><span>Add yours</span></Link>
    </>
  );
}

/** Seven stops that slide past along the river while the page is scrolled. */
function River() {
  return (
    <section id="sileru" aria-labelledby="sileru-title" className="river" data-scroll="pin">
      <div className="river-view">
        <div className="px-5 md:px-12">
          <h2 id="sileru-title" className="landing-title font-bold text-white">Follow the Sileru</h2>
          <p className="mt-2 max-w-lg text-lg text-white/85">Dams, power houses and waterfalls, deep in the same forest.</p>
        </div>
        <div className="river-window" tabIndex={-1}>
          <ol className="river-row" data-run>
            {RIVER.map(({ name, text, photo, Scene }) => (
              <li key={name} className="river-stop">
                <div className="river-card">
                  {photo && <Picture photo={photo} sizes="(min-width: 60rem) 26rem, 72vw" className="absolute inset-0 size-full" />}
                  {Scene && <><Scene /><span className="absolute right-3 top-3 rounded-sm bg-night/65 px-2 py-0.5 text-xs font-semibold text-white">Drawing</span></>}
                </div>
                <span className="river-buoy" aria-hidden />
                <h3 className="text-2xl font-bold tracking-tight text-white">{name}</h3>
                <p className="mt-1 text-white/80">{text}</p>
              </li>
            ))}
            <li aria-hidden className="river-water"><svg viewBox="0 0 2400 40" preserveAspectRatio="none"><path d="M0 20C50 4 100 4 150 20S250 36 300 20 400 4 450 20 550 36 600 20 700 4 750 20 850 36 900 20 1000 4 1050 20 1150 36 1200 20 1300 4 1350 20 1450 36 1500 20 1600 4 1650 20 1750 36 1800 20 1900 4 1950 20 2050 36 2100 20 2200 4 2250 20 2350 36 2400 20" vectorEffect="non-scaling-stroke" /></svg></li>
          </ol>
        </div>
      </div>
    </section>
  );
}

function Hills() {
  return (
    <section id="hills" aria-labelledby="hills-title" className="bg-sand px-5 py-20 text-ink md:px-12 md:py-32">
      <div className="mx-auto max-w-7xl">
        <h2 id="hills-title" data-reveal className="landing-title max-w-2xl font-bold">Then the road climbs to the hill stations</h2>
        <div className="relative mt-12 md:mt-20" data-scroll="route">
          <svg viewBox="0 0 100 300" preserveAspectRatio="none" className="hill-route" aria-hidden="true"><path d="M50 0C38 15 38 35 50 50C68 72 72 82 72 100S64 132 50 150S28 180 28 200S38 235 50 250C62 265 62 285 50 300" vectorEffect="non-scaling-stroke" /></svg>
          <ol className="grid gap-16 md:gap-28">
            {HILLS.map(({ photo, name, text }, i) => (
              <li key={name} className="relative grid items-center gap-5 pl-9 md:grid-cols-2 md:gap-28 md:pl-0">
                <div data-reveal={i % 2 ? "right" : "left"} className={i % 2 ? "md:order-2" : ""}>
                  <div data-scroll="photo" className="aspect-[4/3] overflow-hidden rounded-lg"><Picture photo={photo} sizes="(min-width: 60rem) 34rem, 90vw" className="slow size-full" /></div>
                </div>
                <span className="hill-stop" aria-hidden />
                <div data-reveal className={i % 2 ? "md:text-right" : ""}>
                  <h3 className="text-3xl font-bold tracking-tight md:text-5xl">{name}</h3>
                  <p className={`mt-3 max-w-sm text-lg text-muted ${i % 2 ? "md:ml-auto" : ""}`}>{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function Lakes() {
  const [open, setOpen] = useState(0);
  return (
    <section id="lakes" aria-labelledby="lakes-title" className="relative bg-forest-deep pb-20 text-white md:pb-32">
      <div className="waves" aria-hidden="true">
        {[0, 1, 2].map((i) => <svg key={i} viewBox="0 0 2400 120" preserveAspectRatio="none"><path d="M0 60C150 20 450 20 600 60S1050 100 1200 60S1650 20 1800 60S2250 100 2400 60V120H0Z" /></svg>)}
      </div>
      <div className="px-5 pt-16 md:px-12 md:pt-24">
        <h2 id="lakes-title" data-reveal className="landing-title mx-auto max-w-7xl font-bold">And comes to rest by the water</h2>
        <div data-reveal className="lakes mx-auto mt-10 max-w-7xl md:mt-14">
          {LAKES.map(({ photo, name, place, text }, i) => (
            <button key={name} type="button" aria-expanded={i === open} onClick={() => setOpen(i)} onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(i)} className={`lake ${i === open ? "is-open" : ""}`}>
              <Picture photo={photo} sizes="(min-width: 60rem) 60rem, 100vw" alt="" className="lake-photo absolute inset-0 size-full" />
              <span className="absolute inset-0 bg-gradient-to-t from-night/85 via-night/10 to-transparent" />
              <span className="absolute inset-x-5 bottom-5 md:inset-x-7 md:bottom-7">
                <span className="block font-display text-2xl font-bold tracking-tight md:text-3xl">{name}</span>
                <span className="block text-white/85">{place}</span>
                <span className="lake-text" aria-hidden={i !== open}>{text}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function Steps() {
  return (
    <section aria-labelledby="steps-title" className="bg-sand px-5 py-20 text-ink md:px-12 md:py-32">
      <div className="mx-auto max-w-7xl">
        <h2 id="steps-title" data-reveal className="landing-title max-w-2xl font-bold">Back home, put your photos with everyone else&apos;s</h2>
        <ol className="steps mt-12 grid gap-9 md:mt-16 md:grid-cols-3 md:gap-10" data-reveal="steps">
          {STEPS.map(([name, text], i) => (
            <li key={name} className="relative pl-14 md:pl-0 md:pt-16" style={{ "--i": i } as React.CSSProperties}>
              <span className="step-dot" aria-hidden>{i + 1}</span>
              <h3 className="text-xl font-bold tracking-tight">{name}</h3>
              <p className="mt-1.5 max-w-xs text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Closing() {
  return (
    <section aria-labelledby="closing-title" className="relative isolate overflow-hidden" data-scroll="photo">
      <Picture photo={PHOTOS.pines} sizes="(orientation: portrait) 100vh, 100vw" className="slow absolute inset-0 -z-10 size-full" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-night/55 via-night/45 to-night" />
      <div className="mist mist-a -z-10" /><div className="mist mist-b -z-10" />
      <div className="px-5 py-32 text-center text-white md:py-48">
        <h2 id="closing-title" data-reveal className="landing-title mx-auto max-w-3xl font-bold">Your friends&apos; photos are waiting</h2>
        <div data-reveal className="mt-8 flex flex-wrap justify-center gap-3">
          <TripButtons />
        </div>
      </div>
      <footer className="px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-sm text-night-text/85 md:px-12">
        <div className="flex flex-wrap items-start gap-x-7 border-t border-white/20 pt-3">
          <Link href="/privacy" className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">Privacy policy</Link>
          <Link href="/admin" className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">Admin sign-in</Link>
          <details className="open:basis-full">
            <summary className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">Photo credits</summary>
            <p className="pb-2">The photos on this page come from Wikimedia Commons. They were resized, are partly cropped, and one was brightened.</p>
            <ul className="grid gap-x-8 pb-4 md:grid-cols-2">
              {CREDITS.map((c) => <li key={c.page} className="py-1.5"><a href={c.page} target="_blank" rel="noreferrer" className="break-words underline underline-offset-4">{c.title}</a> by {c.by}, <a href={c.licenceUrl} target="_blank" rel="noreferrer" className="underline underline-offset-4">{c.licence}</a></li>)}
            </ul>
          </details>
        </div>
      </footer>
    </section>
  );
}
