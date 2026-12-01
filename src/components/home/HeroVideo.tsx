'use client';

import { useEffect, useRef, useState } from 'react';

type HeroVideoProps = {
  src: string;
  poster?: string;
  posterWebp?: string;
  posterAvif?: string;
  className?: string;
};

// Full bleed background video. The poster paints immediately and stays the
// only frame when prefers-reduced-motion is set, so the video file is not
// requested and play() is not retried. Otherwise iOS and low power mode can
// pause a background video, and we re-issue play() on pause, focus, and
// visibility. The video is decorative (aria-hidden).
export function HeroVideo({
  src,
  poster,
  posterWebp,
  posterAvif,
  className,
}: HeroVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  // A poster means the first paint must not include the video element.
  // Clips with no poster keep the video mounted so their frame still shows.
  const [mode, setMode] = useState<'pending' | 'reduce' | 'play'>(
    poster ? 'pending' : 'play',
  );

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => {
      setMode(media.matches ? 'reduce' : 'play');
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, []);

  const showVideo = mode === 'play' || (mode === 'reduce' && !poster);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || mode !== 'play') return;

    const tryPlay = () => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      void video.play().catch(() => {});
    };

    tryPlay();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') tryPlay();
    };

    video.addEventListener('pause', tryPlay);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', tryPlay);

    return () => {
      video.removeEventListener('pause', tryPlay);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', tryPlay);
    };
  }, [mode]);

  const fit = `block h-full w-full object-cover object-[50%_50%] ${className ?? ''}`;

  return (
    <>
      {poster ? (
        <picture className="pointer-events-none absolute inset-0 h-full w-full">
          {posterAvif ? <source srcSet={posterAvif} type="image/avif" /> : null}
          {posterWebp ? <source srcSet={posterWebp} type="image/webp" /> : null}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={poster} alt="" className={fit} />
        </picture>
      ) : null}
      {showVideo ? (
        <video
          ref={videoRef}
          className={`absolute inset-0 ${fit}`}
          src={src}
          poster={poster}
          autoPlay={mode === 'play'}
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden="true"
          tabIndex={-1}
        />
      ) : null}
    </>
  );
}
