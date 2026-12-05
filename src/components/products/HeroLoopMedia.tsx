'use client';

import { useEffect, useRef, useState } from 'react';

// Products hero pour. Reuses the Home hero rule that reduced motion shows
// the poster only and does not request the video. Play starts in view and
// pauses offscreen. The Home hero is a different component and is not changed.

const BASE = '/media/products-hero';

type NetInfo = {
  saveData?: boolean;
  addEventListener?: (type: string, fn: () => void) => void;
  removeEventListener?: (type: string, fn: () => void) => void;
};

function readSaveData(): boolean {
  const connection = (navigator as Navigator & { connection?: NetInfo }).connection;
  return connection?.saveData === true;
}

export function HeroLoopMedia() {
  const boxRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [motion, setMotion] = useState<'pending' | 'reduce' | 'play'>('pending');
  const [saveData, setSaveData] = useState(false);
  const [seen, setSeen] = useState(false);
  const [inView, setInView] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [playFailed, setPlayFailed] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setMotion(media.matches ? 'reduce' : 'play');
    apply();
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

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting);
        if (entry.isIntersecting) setSeen(true);
      },
      { threshold: 0.25 },
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const allowVideo = motion === 'play' && !saveData && !playFailed;
  const mountVideo = allowVideo && seen;

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !mountVideo) return;
    if (inView) {
      void video.play().catch(() => setPlayFailed(true));
    } else {
      video.pause();
    }
  }, [mountVideo, inView]);

  return (
    <>
    <div className="cg-hero-loop-in order-1 w-full lg:absolute lg:inset-y-0 lg:right-0 lg:w-[58%]">
      <div
        ref={boxRef}
        className="relative -mb-8 aspect-[4/3] w-full md:aspect-video lg:absolute lg:inset-0 lg:mb-0 lg:aspect-auto"
      >
        <div className="cg-hero-loop-mask pointer-events-none absolute inset-0" aria-hidden="true">
          <picture className="absolute inset-0 block h-full w-full">
            <source
              media="(max-width: 767px)"
              srcSet={`${BASE}/poster-720.avif`}
              type="image/avif"
            />
            <source
              media="(max-width: 767px)"
              srcSet={`${BASE}/poster-720.webp`}
              type="image/webp"
            />
            <source srcSet={`${BASE}/poster-1080.avif`} type="image/avif" />
            <source srcSet={`${BASE}/poster-1080.webp`} type="image/webp" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`${BASE}/poster-1080.jpg`}
              alt=""
              width={1080}
              height={810}
              fetchPriority="high"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover max-lg:object-[72%_40%] lg:object-[70%_50%]"
            />
          </picture>
          {mountVideo ? (
            <video
              ref={videoRef}
              className={`absolute inset-0 h-full w-full object-cover max-lg:object-[72%_40%] lg:object-[70%_50%] motion-safe:transition-opacity motion-safe:duration-[240ms] motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)] ${playing ? 'opacity-100' : 'opacity-0'}`}
              width={1080}
              height={810}
              poster={`${BASE}/poster-1080.jpg`}
              autoPlay
              muted
              loop
              playsInline
              preload="none"
              aria-hidden="true"
              tabIndex={-1}
              onPlaying={() => setPlaying(true)}
            >
              <source
                src={`${BASE}/pour-loop-720.webm`}
                type="video/webm"
                media="(max-width: 767px)"
              />
              <source src={`${BASE}/pour-loop-1080.webm`} type="video/webm" />
              <source
                src={`${BASE}/pour-loop-720.mp4`}
                type="video/mp4"
                media="(max-width: 767px)"
              />
              <source src={`${BASE}/pour-loop-1080.mp4`} type="video/mp4" />
            </video>
          ) : null}
        </div>
      </div>
      </div>
      <style>{`
        .cg-hero-loop-mask {
          -webkit-mask-image: linear-gradient(to bottom, #000 45%, transparent 92%), linear-gradient(to right, transparent 0%, #000 38%);
          mask-image: linear-gradient(to bottom, #000 45%, transparent 92%), linear-gradient(to right, transparent 0%, #000 38%);
          -webkit-mask-composite: source-in;
          mask-composite: intersect;
        }
        @media (min-width: 1024px) {
          .cg-hero-loop-mask {
            -webkit-mask-image: linear-gradient(to right, transparent 0%, #000 38%);
            mask-image: linear-gradient(to right, transparent 0%, #000 38%);
            -webkit-mask-composite: source-over;
            mask-composite: add;
          }
        }
        @keyframes cg-hero-loop-in {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @media (prefers-reduced-motion: no-preference) {
          .cg-hero-loop-in {
            animation: cg-hero-loop-in 500ms cubic-bezier(0.22, 1, 0.36, 1) both;
          }
        }
      `}</style>
    </>
  );
}
