'use client';

import { Play } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

// Plays once when a solid portion of the frame is on screen, then holds the
// final frame. Scrolling it away pauses it. Scrolling it back, from above or
// below, starts it again from the first frame. Reduced motion does not
// autoplay: the end frame stays up, with a play control. The box is 16:9
// and the picture is contained, so the end card on the right is never cropped.
// Paths come only from the film prop (home.bondFilm).
//
// Below 1024 the frame runs edge to edge. From 1024 it insets with the same
// page margin as the neighboring sections.

const ENTER = 0.4;
const EXIT = 0.1;
// 1024 and up: page margin (64px) inside the 1280 content cap. Below that
// the frame is the viewport width.
const POSTER_SIZES = '(min-width: 1024px) min(1152px, calc(100vw - 128px)), 100vw';

export type BondFilmMedia = {
  label: string;
  playLabel: string;
  mp4: string;
  webm: string;
  poster: string;
  avifSrcSet: string;
  webpSrcSet: string;
};

type Phase = 'idle' | 'playing' | 'ended';

export function BondNo1Film({ film }: { film: BondFilmMedia }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const reduceRef = useRef(false);
  const awayRef = useRef(true);
  const mountedRef = useRef(true);
  const [phase, setPhase] = useState<Phase>('idle');
  const [needsPlay, setNeedsPlay] = useState(false);

  const playFromStart = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.loop = false;

    const start = () => {
      const attempt = video.play();
      if (!attempt) return;
      void attempt.catch(() => {
        if (!mountedRef.current) return;
        setPhase('idle');
        setNeedsPlay(true);
      });
    };

    const seekThenStart = () => {
      if (video.currentTime <= 0.05) {
        start();
        return;
      }
      const onSeeked = () => start();
      video.addEventListener('seeked', onSeeked, { once: true });
      try {
        video.currentTime = 0;
      } catch {
        video.removeEventListener('seeked', onSeeked);
        start();
      }
    };

    if (video.readyState >= 1) {
      seekThenStart();
      return;
    }
    video.addEventListener('loadedmetadata', () => seekThenStart(), { once: true });
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => {
      const reduce = media.matches;
      reduceRef.current = reduce;
      if (!mountedRef.current) return;
      if (reduce) {
        videoRef.current?.pause();
        setPhase('idle');
        setNeedsPlay(true);
        return;
      }
      setNeedsPlay(false);
    };
    apply();
    media.addEventListener('change', apply);
    return () => {
      mountedRef.current = false;
      media.removeEventListener('change', apply);
    };
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    const video = videoRef.current;
    if (!root || !video) return;

    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.loop = false;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        const ratio = entry.intersectionRatio;
        const inView = entry.isIntersecting && ratio >= ENTER;
        const outOfView = !entry.isIntersecting || ratio <= EXIT;

        if (outOfView) {
          awayRef.current = true;
          video.pause();
          return;
        }
        if (!inView || !awayRef.current) return;
        awayRef.current = false;

        if (reduceRef.current) {
          try {
            video.currentTime = 0;
          } catch {
            // Seek can reject before metadata. The play control seeks again.
          }
          video.pause();
          setPhase('idle');
          setNeedsPlay(true);
          return;
        }

        playFromStart();
      },
      { threshold: [0, EXIT, ENTER, 1] },
    );

    observer.observe(root);
    return () => observer.disconnect();
  }, [playFromStart]);

  const showPoster = phase !== 'playing';
  const controlClass =
    phase === 'playing'
      ? '!hidden'
      : needsPlay
        ? 'absolute inset-0 flex items-center justify-center'
        : 'absolute inset-0 hidden items-center justify-center motion-reduce:flex';

  return (
    <section className="bg-ink pb-16 md:pb-24" aria-label={film.label}>
      <div className="mx-auto w-full max-w-content lg:px-page-margin">
        <div ref={rootRef} data-bond-film="" className="relative aspect-video w-full bg-ink">
          <p className="sr-only">{film.label}</p>
          <video
            ref={videoRef}
            className="absolute inset-0 h-full w-full object-contain"
            muted
            playsInline
            preload="metadata"
            poster={film.poster}
            aria-label={film.label}
            onPlaying={() => {
              setPhase('playing');
              setNeedsPlay(false);
            }}
            onEnded={() => {
              setPhase('ended');
              if (reduceRef.current) setNeedsPlay(true);
            }}
          >
            <source src={film.webm} type="video/webm" />
            <source src={film.mp4} type="video/mp4" />
          </video>
          <picture
            className={
              showPoster
                ? 'pointer-events-none absolute inset-0 h-full w-full'
                : 'hidden'
            }
          >
            <source
              srcSet={film.avifSrcSet}
              type="image/avif"
              sizes={POSTER_SIZES}
            />
            <source
              srcSet={film.webpSrcSet}
              type="image/webp"
              sizes={POSTER_SIZES}
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={film.poster}
              alt=""
              className="h-full w-full object-contain"
              decoding="async"
            />
          </picture>
          <button
            type="button"
            className={controlClass}
            aria-label={film.playLabel}
            onClick={playFromStart}
          >
            <span className="flex h-11 w-11 items-center justify-center border border-inverse bg-ink text-inverse">
              <Play size={20} strokeWidth={1.5} aria-hidden="true" />
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
