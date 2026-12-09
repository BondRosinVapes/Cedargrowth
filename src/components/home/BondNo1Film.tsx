'use client';

import { Play } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

// Plays once when a solid portion of the frame is on screen, then holds the
// final frame. Scrolling it away pauses it. Scrolling it back, from above or
// below, starts it again from the first frame. Returning from the back or
// forward cache, or returning to this tab, does the same when the frame is
// on screen. Reduced motion does not autoplay: the poster stays up, with a
// play control. The box is 16:9 and the picture is contained, so the end
// card on the right is never cropped. Paths come only from the film prop
// (home.bondFilm).
//
// The section is full bleed at every width. Its ground is bone, the
// surface-bone token rgb(232, 225, 215), the same ground the film is
// encoded on. On a very wide screen the height caps at the viewport and
// the 16:9 frame stays centered on that same bone.

const ENTER = 0.4;
const EXIT = 0.1;
const DESKTOP_QUERY = '(min-width: 1024px)';
const MOBILE_QUERY = '(max-width: 1023px)';
const POSTER_SIZES = 'min(100vw, calc(100vh * 16 / 9))';

export type BondFilmCut = {
  mp4: string;
  webm: string;
  poster: string;
  avifSrcSet: string;
  webpSrcSet: string;
};

export type BondFilmMedia = {
  label: string;
  playLabel: string;
  desktop: BondFilmCut;
  mobile: BondFilmCut;
};

type Phase = 'idle' | 'playing' | 'ended';

export function BondNo1Film({ film }: { film: BondFilmMedia }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const reduceRef = useRef(false);
  const awayRef = useRef(true);
  const mountedRef = useRef(true);
  const phaseRef = useRef<Phase>('idle');
  const [phase, setPhase] = useState<Phase>('idle');
  const [needsPlay, setNeedsPlay] = useState(false);
  // null until matchMedia runs, so the first load attaches only one cut.
  const [wide, setWide] = useState<boolean | null>(null);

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
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    const apply = () => setWide(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    if (wide === null) return;
    const video = videoRef.current;
    if (!video) return;
    let alive = true;
    const ended = phaseRef.current === 'ended';
    const playing = phaseRef.current === 'playing';
    const inView = !awayRef.current;
    video.load();
    const settle = () => {
      if (!alive || !mountedRef.current) return;
      if (reduceRef.current) {
        setPhase('idle');
        setNeedsPlay(true);
        return;
      }
      if (!inView) return;
      if (ended) {
        try {
          if (Number.isFinite(video.duration)) {
            video.currentTime = Math.max(0, video.duration - 0.05);
          }
        } catch {
          // Seek can reject before the new cut has metadata.
        }
        setPhase('ended');
        return;
      }
      if (playing) playFromStart();
    };
    if (video.readyState >= 1) settle();
    else video.addEventListener('loadedmetadata', settle, { once: true });
    return () => {
      alive = false;
      video.removeEventListener('loadedmetadata', settle);
    };
  }, [wide, playFromStart]);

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

  useEffect(() => {
    // pageshow with persisted covers the back/forward cache. visibilitychange
    // covers a tab or app switch. Both start the film again from the first
    // frame when it is on screen. A short guard keeps the two events from
    // seeking twice. Reduced motion keeps the poster and the play control.
    let lastReturn = 0;

    const restartIfOnScreen = () => {
      if (!mountedRef.current) return;
      const now = performance.now();
      if (now - lastReturn < 400) return;
      lastReturn = now;

      const root = rootRef.current;
      const video = videoRef.current;
      if (!root || !video) return;

      const rect = root.getBoundingClientRect();
      const viewport = window.innerHeight || document.documentElement.clientHeight;
      const visible = Math.min(rect.bottom, viewport) - Math.max(rect.top, 0);
      const ratio = rect.height > 0 ? visible / rect.height : 0;
      const inView = ratio >= ENTER;

      if (!inView) {
        awayRef.current = true;
        video.pause();
        return;
      }

      awayRef.current = false;

      if (reduceRef.current) {
        video.pause();
        try {
          video.currentTime = 0;
        } catch {
          // Seek can reject before metadata. The play control seeks again.
        }
        setPhase('idle');
        setNeedsPlay(true);
        return;
      }

      playFromStart();
    };

    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      requestAnimationFrame(() => restartIfOnScreen());
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        videoRef.current?.pause();
        return;
      }
      if (document.visibilityState !== 'visible') return;
      restartIfOnScreen();
    };

    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [playFromStart]);

  const cut = wide ? film.desktop : film.mobile;
  const showPoster = phase !== 'playing';
  const controlClass =
    phase === 'playing'
      ? '!hidden'
      : needsPlay
        ? 'absolute inset-0 flex items-center justify-center'
        : 'absolute inset-0 hidden items-center justify-center motion-reduce:flex';

  return (
    <section aria-label={film.label} className="w-full bg-bone">
      <div
        ref={rootRef}
        data-bond-film=""
        className="relative h-[min(56.25vw,100vh)] w-full bg-bone"
      >
        <p className="sr-only">{film.label}</p>
        <video
          ref={videoRef}
          className="absolute inset-0 h-full w-full bg-bone object-contain"
          muted
          playsInline
          preload="metadata"
          poster={cut.poster}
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
          {wide === null ? null : (
            <>
              <source
                src={cut.webm}
                type="video/webm"
                media={wide ? DESKTOP_QUERY : MOBILE_QUERY}
              />
              <source
                src={cut.mp4}
                type="video/mp4"
                media={wide ? DESKTOP_QUERY : MOBILE_QUERY}
              />
            </>
          )}
        </video>
        <picture
          className={
            showPoster
              ? 'pointer-events-none absolute inset-0 h-full w-full bg-bone'
              : 'hidden'
          }
        >
          <source
            media={DESKTOP_QUERY}
            srcSet={film.desktop.avifSrcSet}
            type="image/avif"
            sizes={POSTER_SIZES}
          />
          <source
            media={DESKTOP_QUERY}
            srcSet={film.desktop.webpSrcSet}
            type="image/webp"
            sizes={POSTER_SIZES}
          />
          <source srcSet={film.mobile.avifSrcSet} type="image/avif" sizes={POSTER_SIZES} />
          <source srcSet={film.mobile.webpSrcSet} type="image/webp" sizes={POSTER_SIZES} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={cut.poster}
            alt=""
            className="h-full w-full bg-bone object-contain"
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
    </section>
  );
}
