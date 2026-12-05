'use client';

import { useEffect, useRef, useState } from 'react';

// The five "The same standard." spec cards. Copy is passed in and rendered
// verbatim. Each card is a tall portrait: the clip fills the upper portion and
// fades, through a mask, into the card's solid ink. The label and spec sit on
// that solid area. Clips are decorative.
//
// Footage, so a later swap is obvious:
//   Extract      public/media/standard/extract.*
//                Crop of public/media/products-hero/pour-loop-1080.mp4
//                (the products hero pour). Portrait 540x720, muted grade.
//   Ingredients  public/media/standard/ingredients.*
//                Copy of public/inputs/stage-01-fresh-frozen (botanical macro).
//   Device       public/media/standard/device.*
//                Crop of https://www.bondvapes.com/ref/media/no1-sku-film.mp4
//                onto the device, box slogans excluded.
//   Settings     public/media/standard/settings.*
//                Tighter crop of that same Bond film, on the chamber window.
//   Testing      public/media/standard/testing.*
//                Copy of public/inputs/stage-04-tested (lab-glass drip).
//                No QR clip is in the repo or on bondvapes.com.

type Spec = { label: string; value: string };

type Clip = {
  mp4: string;
  webm: string;
  poster: string;
  posterWebp: string;
  rate: number;
  tint: string;
  // Keeps the subject in the upper part of the frame. The bottom of the
  // frame fades into the solid text area.
  focus: string;
};

const CLIPS: Record<string, Clip> = {
  Extract: {
    mp4: '/media/standard/extract.mp4',
    webm: '/media/standard/extract.webm',
    poster: '/media/standard/extract.jpg',
    posterWebp: '/media/standard/extract.webp',
    rate: 1,
    tint: 'bg-cedar/25',
    focus: '50% 50%',
  },
  Ingredients: {
    mp4: '/media/standard/ingredients.mp4',
    webm: '/media/standard/ingredients.webm',
    poster: '/media/standard/ingredients.jpg',
    posterWebp: '/media/standard/ingredients.webp',
    rate: 0.85,
    tint: 'bg-verdant/30',
    focus: '50% 42%',
  },
  Device: {
    mp4: '/media/standard/device.mp4',
    webm: '/media/standard/device.webm',
    poster: '/media/standard/device.jpg',
    posterWebp: '/media/standard/device.webp',
    rate: 1,
    tint: 'bg-ink/20',
    focus: '32% 82%',
  },
  Settings: {
    mp4: '/media/standard/settings.mp4',
    webm: '/media/standard/settings.webm',
    poster: '/media/standard/settings.jpg',
    posterWebp: '/media/standard/settings.webp',
    rate: 0.8,
    tint: 'bg-attention/25',
    focus: '50% 90%',
  },
  Testing: {
    mp4: '/media/standard/testing.mp4',
    webm: '/media/standard/testing.webm',
    poster: '/media/standard/testing.jpg',
    posterWebp: '/media/standard/testing.webp',
    rate: 0.9,
    tint: 'bg-verdant/20',
    focus: '50% 46%',
  },
};

// 3 + 2 on large screens: three cards, then two centered on the next row.
const PLACEMENT = [
  'lg:col-span-2',
  'lg:col-span-2',
  'lg:col-span-2',
  'lg:col-span-2 lg:col-start-2',
  'lg:col-span-2 lg:col-start-4',
];

const FILM =
  'pointer-events-none absolute inset-0 h-full w-full object-cover motion-safe:duration-image motion-safe:ease-cedar motion-safe:group-hover:scale-105';

type NetInfo = {
  saveData?: boolean;
  addEventListener?: (type: string, fn: () => void) => void;
  removeEventListener?: (type: string, fn: () => void) => void;
};

function readSaveData(): boolean {
  const connection = (navigator as Navigator & { connection?: NetInfo }).connection;
  return connection?.saveData === true;
}

function SpecCard({ spec, clip }: { spec: Spec; clip: Clip | undefined }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [reduce, setReduce] = useState(true);
  const [saveData, setSaveData] = useState(false);
  const [ready, setReady] = useState(false);
  const [inView, setInView] = useState(false);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setReduce(media.matches);
    apply();
    setReady(true);
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    const apply = () => setSaveData(readSaveData());
    apply();
    const connection = (navigator as Navigator & { connection?: NetInfo }).connection;
    connection?.addEventListener?.('change', apply);
    return () => connection?.removeEventListener?.('change', apply);
  }, []);

  const holdStill = !ready || reduce || saveData || !clip;

  useEffect(() => {
    const root = rootRef.current;
    if (!root || holdStill) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const ratio = entry?.intersectionRatio ?? 0;
        setInView(ratio >= 0.55);
        if (ratio >= 0.08) setStarted(true);
      },
      { rootMargin: '48px 0px', threshold: [0, 0.08, 0.55] },
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, [holdStill]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !clip || holdStill) return;
    if (!inView || document.hidden) {
      video.pause();
      return;
    }
    const rate = clip.rate;
    const play = () => {
      video.playbackRate = rate;
      void video.play().catch(() => {});
    };
    const sync = () => {
      if (document.hidden || !inView) {
        video.pause();
        return;
      }
      play();
    };
    // preload="none" leaves Chrome at NETWORK_IDLE, not NETWORK_EMPTY, so
    // the file is never requested until load() runs.
    if (video.readyState >= 2) play();
    else {
      video.addEventListener('canplay', play, { once: true });
      video.load();
    }
    document.addEventListener('visibilitychange', sync);
    return () => {
      video.removeEventListener('canplay', play);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [holdStill, inView, started, clip]);

  const showVideo = Boolean(clip) && started && !holdStill;

  return (
    <div
      ref={rootRef}
      className="group relative flex aspect-[3/4] w-full flex-col overflow-hidden rounded-card border border-inverse/10 bg-ink shadow-card motion-safe:transition motion-safe:duration-hover motion-safe:ease-cedar motion-safe:hover:-translate-y-1 motion-safe:hover:scale-[1.015] hover:shadow-lift"
    >
      <div className="cg-spec-film pointer-events-none absolute inset-x-0 top-0 h-[72%] overflow-hidden">
        {clip ? (
          <picture>
            <source srcSet={clip.posterWebp} type="image/webp" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={clip.poster}
              alt=""
              width={540}
              height={720}
              loading="lazy"
              decoding="async"
              className={`${FILM} motion-safe:transition-transform`}
              style={{ objectPosition: clip.focus }}
            />
          </picture>
        ) : null}
        {showVideo && clip ? (
          <video
            ref={videoRef}
            className={`${FILM} motion-safe:transition-[transform,opacity] ${playing ? 'opacity-100' : 'opacity-0'}`}
            style={{ objectPosition: clip.focus }}
            muted
            loop
            playsInline
            preload="none"
            aria-hidden="true"
            tabIndex={-1}
            disablePictureInPicture
            onPlaying={() => setPlaying(true)}
          >
            <source src={clip.webm} type="video/webm" />
            <source src={clip.mp4} type="video/mp4" />
          </video>
        ) : null}
        {clip ? <div aria-hidden="true" className={`absolute inset-0 mix-blend-soft-light ${clip.tint}`} /> : null}
        <div aria-hidden="true" className="cg-spec-grain pointer-events-none absolute inset-0 opacity-25 mix-blend-overlay" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_50%_at_50%_0%,rgb(var(--text-inverse)/0.14),transparent_70%)]"
        />
      </div>
      <div className="relative z-10 mt-auto flex min-h-[34%] flex-col justify-end gap-2 px-4 pb-5 pt-6 sm:px-5">
        <dt className="font-display text-heading-m-m font-medium leading-none text-inverse md:text-heading-m">
          {spec.label}
        </dt>
        <dd className="text-body-m-m font-medium text-inverse md:text-body-m" style={{ lineHeight: 1.35 }}>
          {spec.value}
        </dd>
      </div>
    </div>
  );
}

export function StandardSpecs({
  specs,
  labelledBy,
}: {
  specs: readonly Spec[];
  labelledBy: string;
}) {
  return (
    <dl
      aria-labelledby={labelledBy}
      className="mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:grid lg:grid-cols-6 lg:overflow-visible lg:py-2"
    >
      {specs.map((spec, index) => (
        <div
          key={spec.label}
          className={`w-[80%] max-w-[300px] shrink-0 snap-start sm:w-[46%] lg:w-auto lg:max-w-none lg:min-w-0 ${PLACEMENT[index] ?? 'lg:col-span-2'}`}
        >
          <SpecCard spec={spec} clip={CLIPS[spec.label]} />
        </div>
      ))}
    </dl>
  );
}
