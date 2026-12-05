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

function SpecCard({
  spec,
  clip,
  playVideos,
  duplicate = false,
}: {
  spec: Spec;
  clip: Clip | undefined;
  playVideos: boolean;
  duplicate?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [reduce, setReduce] = useState(true);
  const [saveData, setSaveData] = useState(false);
  const [ready, setReady] = useState(false);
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
    const video = videoRef.current;
    if (!video || !clip || holdStill) return;
    if (!playVideos || document.hidden) {
      video.pause();
      return;
    }
    const rate = clip.rate;
    const play = () => {
      video.playbackRate = rate;
      void video.play().catch(() => {});
    };
    const sync = () => {
      if (document.hidden || !playVideos) {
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
  }, [holdStill, playVideos, clip]);

  const showVideo = Boolean(clip) && playVideos && !holdStill;

  return (
    <div
      className="group relative flex h-full w-full flex-col overflow-hidden rounded-card border border-inverse/10 bg-ink shadow-card motion-safe:transition motion-safe:duration-hover motion-safe:ease-cedar motion-safe:hover:-translate-y-1 motion-safe:hover:scale-[1.015] hover:shadow-lift"
      tabIndex={duplicate ? -1 : undefined}
    >
      <div className="cg-spec-film pointer-events-none relative aspect-[5/3] w-full overflow-hidden">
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
      <div className="relative z-10 flex flex-1 flex-col gap-1 px-2 pb-2 pt-2 lg:px-2.5 lg:pb-2.5 lg:pt-2.5">
        <dt className="font-display text-[13px] font-medium leading-none text-inverse lg:text-[15px]">
          {spec.label}
        </dt>
        <dd className="text-[12px] font-medium leading-snug text-inverse">{spec.value}</dd>
      </div>
    </div>
  );
}

function SpecSet({
  specs,
  labelledBy,
  playVideos,
  duplicate = false,
}: {
  specs: readonly Spec[];
  labelledBy?: string;
  playVideos: boolean;
  duplicate?: boolean;
}) {
  const cards = specs.map((spec) => (
    <div key={duplicate ? `${spec.label}-loop` : spec.label} className="cg-spec-slot">
      <SpecCard spec={spec} clip={CLIPS[spec.label]} playVideos={playVideos} duplicate={duplicate} />
    </div>
  ));
  if (duplicate) {
    return (
      <div className="cg-spec-half cg-spec-duplicate" aria-hidden="true">
        {cards}
      </div>
    );
  }
  return (
    <dl aria-labelledby={labelledBy} className="cg-spec-half">
      {cards}
    </dl>
  );
}

export function StandardSpecs({
  specs,
  labelledBy,
}: {
  specs: readonly Spec[];
  labelledBy: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      ([entry]) => setNear(Boolean(entry?.isIntersecting)),
      { rootMargin: '240px 0px', threshold: 0 },
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={rootRef} className="cg-spec-marquee mt-4">
      <div className="cg-spec-track">
        <SpecSet specs={specs} labelledBy={labelledBy} playVideos={near} />
        <SpecSet specs={specs} playVideos={near} duplicate />
      </div>
    </div>
  );
}
