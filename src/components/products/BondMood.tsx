'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

const FADE_MS = 600;

type Clip = { poster: string; webm: string; mp4: string };

// Decorative mood behind a Bond device. Two copies of the same clip crossfade
// for the last 600ms so a one way sunrise or sunset does not jump when it
// restarts. The still stays underneath for reduced motion, a blocked autoplay,
// or a video error. Sources are attached only after the card is on screen.
export function BondMood({ poster, webm, mp4 }: Clip) {
  const root = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLVideoElement>(null);
  const second = useRef<HTMLVideoElement>(null);
  const clips = useRef([first, second]);
  const frontRef = useRef<0 | 1>(0);
  const fading = useRef(false);
  const [allow, setAllow] = useState(false);
  const [inView, setInView] = useState(false);
  const [armed, setArmed] = useState(false);
  const [failed, setFailed] = useState(false);
  const [front, setFront] = useState<0 | 1>(0);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setAllow(!mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.2 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (allow && inView) setArmed(true);
  }, [allow, inView]);

  useEffect(() => {
    const nodes = [first.current, second.current];
    if (!armed || failed) return;
    if (!inView) {
      nodes.forEach((node) => node?.pause());
      return;
    }
    nodes[front]?.play().catch(() => setFailed(true));
  }, [armed, failed, inView, front]);

  function onTime(index: 0 | 1) {
    if (!allow || failed || index !== frontRef.current || fading.current) return;
    const outgoing = clips.current[index].current;
    const incoming = clips.current[1 - index].current;
    if (!outgoing || !incoming || !Number.isFinite(outgoing.duration)) return;
    if (outgoing.duration - outgoing.currentTime > FADE_MS / 1000) return;
    fading.current = true;
    const next = (1 - index) as 0 | 1;
    incoming.currentTime = 0;
    incoming.play().catch(() => setFailed(true));
    frontRef.current = next;
    setFront(next);
    window.setTimeout(() => {
      outgoing.pause();
      try {
        outgoing.currentTime = 0;
      } catch {
        // A detached clip can reject a seek. The next play starts at zero.
      }
      fading.current = false;
    }, FADE_MS);
  }

  const showVideo = armed && allow && !failed;

  return (
    <div ref={root} aria-hidden="true" className="absolute inset-0">
      <Image
        src={poster}
        alt=""
        fill
        sizes="(min-width: 768px) 33vw, 100vw"
        className="object-cover motion-safe:transition-transform motion-safe:duration-hover motion-safe:group-hover:scale-105"
      />
      {showVideo
        ? ([0, 1] as const).map((index) => (
            <video
              key={index}
              ref={index === 0 ? first : second}
              muted
              playsInline
              autoPlay={index === front}
              loop
              preload="metadata"
              poster={poster}
              onTimeUpdate={() => onTime(index)}
              onError={() => setFailed(true)}
              className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-[600ms] ease-linear motion-safe:group-hover:scale-105 ${
                front === index ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <source src={webm} type="video/webm" />
              <source src={mp4} type="video/mp4" />
            </video>
          ))
        : null}
    </div>
  );
}
