'use client';

import { useEffect, useRef, useState } from 'react';

// Plate video. The poster paints on the first frame. The file is requested
// only after the plate enters the viewport, then it plays. Leaving the
// viewport pauses it. Reduced motion keeps the poster and never requests
// the file. No controls. The clip is decorative; the card heading names it.

export function InputPlateVideo({
  mp4,
  webm,
  poster,
  posterAvif,
}: {
  mp4: string;
  webm?: string;
  poster: string;
  posterAvif?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const armed = useRef(false);
  const [reduce, setReduce] = useState(true);
  const [mounted, setMounted] = useState(false);
  const [inView, setInView] = useState(false);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setReduce(media.matches);
    apply();
    setMounted(true);
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !mounted || reduce) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const visible = Boolean(entry?.isIntersecting && entry.intersectionRatio >= 0.25);
        setInView(visible);
        if (visible) setStarted(true);
      },
      { threshold: [0, 0.25] },
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, [mounted, reduce]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || reduce) return;
    if (!inView) {
      video.pause();
      return;
    }
    const play = () => {
      void video.play().catch(() => {});
    };
    if (video.readyState >= 2) {
      play();
      return;
    }
    video.addEventListener('canplay', play, { once: true });
    if (!armed.current) {
      armed.current = true;
      video.load();
    }
    return () => video.removeEventListener('canplay', play);
  }, [inView, reduce, started]);

  const showVideo = mounted && !reduce;

  return (
    <div ref={rootRef} className="absolute inset-0">
      <picture className="pointer-events-none absolute inset-0">
        {posterAvif ? <source srcSet={posterAvif} type="image/avif" /> : null}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={poster} alt="" className="h-full w-full object-cover" />
      </picture>
      {showVideo ? (
        <video
          ref={videoRef}
          className="absolute inset-0 h-full w-full object-cover"
          poster={poster}
          muted
          loop
          playsInline
          preload="none"
          aria-hidden="true"
          tabIndex={-1}
        >
          {started && webm ? <source src={webm} type="video/webm" /> : null}
          {started ? <source src={mp4} type="video/mp4" /> : null}
        </video>
      ) : null}
    </div>
  );
}
