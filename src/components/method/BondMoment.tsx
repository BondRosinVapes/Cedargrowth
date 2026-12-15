'use client';

import { useEffect, useRef } from 'react';
import { BOND_PAIRS, BOND_SECTION_TITLE } from '@/lib/method';

function clamp(v: number, a: number, b: number) {
  return Math.min(b, Math.max(a, v));
}

function pairInk(id: string) {
  if (id === '1') return 'pm-a1-text';
  if (id === '2') return 'pm-a2';
  return 'pm-a3';
}

function clearMotion(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('.pm-scene, .pm-pair, .pm-box, .pm-shadow, .pm-dev, .pm-face, .pm-type-line, .pm-caption, .pm-captions').forEach((el) => {
    el.style.transform = '';
    el.style.opacity = '';
  });
}

export function BondMoment() {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const sec = ref.current;
    if (!sec) return;
    const mobileMq = window.matchMedia('(max-width: 767px)');
    const reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    let stop = () => {};

    const apply = () => {
      stop();
      clearMotion(sec);
      sec.classList.remove('pm-static', 'pm-mpop');
      if (mobileMq.matches) stop = setupMobile(sec, reduceMq.matches);
      else if (reduceMq.matches) stop = setupStatic(sec);
      else stop = setupSequence(sec);
    };

    apply();
    mobileMq.addEventListener('change', apply);
    reduceMq.addEventListener('change', apply);
    return () => {
      stop();
      mobileMq.removeEventListener('change', apply);
      reduceMq.removeEventListener('change', apply);
    };
  }, []);

  return (
    <section className="pm" id="lines-motion" ref={ref} aria-labelledby="pm-title">
      <div className="pm-sticky">
        <div className="pm-type" aria-hidden="true">
          {BOND_PAIRS.map((pair) => (
            <span className="pm-type-line" id={`pm-type-${pair.id}`} key={pair.id}>
              {pair.typeName}
            </span>
          ))}
        </div>
        <p className="pm-live" aria-live="polite">
          <span className="pm-live-inner">
            <span className="num pm-no pm-no-1" data-pm-no>No.1</span>
            <span className="pm-dot" aria-hidden="true">·</span>
            <span className="pm-accent pm-a1-text" data-pm-accent>Dialed</span>
          </span>
        </p>
        <div className="pm-scene" id="pm-scene">
          {BOND_PAIRS.map((pair) => (
            <div className="pm-pair" id={`pm-pair-${pair.id}`} key={pair.id}>
              <div className="pm-goods">
                <span className="pm-shadow pm-shadow-box" id={`pm-shadow-box-${pair.id}`} aria-hidden="true" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  className="pm-box"
                  id={`pm-box-${pair.id}`}
                  src={pair.box.src}
                  alt={pair.box.alt}
                  width={pair.box.width}
                  height={pair.box.height}
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                />
                <span className="pm-shadow pm-shadow-dev" id={`pm-shadow-dev-${pair.id}`} aria-hidden="true" />
                <div className="pm-dev" id={`pm-dev-${pair.id}`}>
                  {pair.faces.map((face) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={face.kind}
                      className={`pm-face pm-${face.kind}`}
                      src={face.src}
                      alt={face.alt}
                      width={face.width}
                      height={face.height}
                      loading="lazy"
                      decoding="async"
                      draggable={false}
                    />
                  ))}
                </div>
              </div>
              <div className="pm-under">
                <p className="pm-name">
                  <span className={`num pm-no pm-no-${pair.id}`}>{pair.no}</span>
                  {pair.dot ? <span className="pm-dot" aria-hidden="true">·</span> : null}
                  <span className={`pm-accent ${pairInk(pair.id)}`}>{pair.accent}</span>
                </p>
                <p className="pm-line">{pair.line}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="pm-captions" id="pm-caption">
          <h2 className="sr-only" id="pm-title">{BOND_SECTION_TITLE}</h2>
          {BOND_PAIRS.map((pair, index) => (
            <div className={`pm-caption${index === 0 ? '' : ' pm-away'}`} id={`pm-cap-${pair.id}`} key={pair.id}>
              <p className="pm-name">
                <span className="num pm-no">{pair.no}</span>
                {pair.dot ? <span className="pm-dot" aria-hidden="true">·</span> : null}
                <span className={`pm-accent ${pair.accentClass}`}>{pair.accent}</span>
              </p>
              <p className="pm-line">{pair.line}</p>
            </div>
          ))}
        </div>
        <div className="pm-dots" aria-hidden="true">
          {BOND_PAIRS.map((pair, index) => (
            <i key={pair.id} className={index === 0 ? 'is-on' : undefined} />
          ))}
        </div>
      </div>
    </section>
  );
}

function setupStatic(sec: HTMLElement) {
  sec.classList.add('pm-static');
  return () => sec.classList.remove('pm-static');
}

function setupMobile(sec: HTMLElement, reduce: boolean) {
  const scene = sec.querySelector<HTMLElement>('.pm-scene');
  const pairs = [...sec.querySelectorAll<HTMLElement>('.pm-pair')];
  const caps = [...sec.querySelectorAll<HTMLElement>('.pm-caption')];
  const dots = [...sec.querySelectorAll<HTMLElement>('.pm-dots i')];
  if (!scene) return () => {};

  pairs.forEach((pair, i) => {
    pair.setAttribute('tabindex', '0');
    pair.setAttribute('role', 'group');
    pair.setAttribute('aria-label', `${i + 1} / 03`);
  });

  const liveInner = sec.querySelector<HTMLElement>('.pm-live-inner');
  const liveNo = sec.querySelector<HTMLElement>('[data-pm-no]');
  const liveAccent = sec.querySelector<HTMLElement>('[data-pm-accent]');
  const titles = [
    { no: 'No.1', accent: 'Dialed', tone: 'pm-a1-text', noTone: 'pm-no-1' },
    { no: 'No.2', accent: 'Unwind', tone: 'pm-a2', noTone: 'pm-no-2' },
    { no: 'No.3', accent: 'Peak', tone: 'pm-a3', noTone: 'pm-no-3' },
  ];
  let pending = 0;
  let swapTimer = 0;

  const commitTitle = () => {
    const next = titles[pending];
    if (!next || !liveNo || !liveAccent) return;
    liveNo.textContent = next.no;
    liveNo.className = `num pm-no ${next.noTone}`;
    liveAccent.textContent = next.accent;
    liveAccent.className = `pm-accent ${next.tone}`;
    liveInner?.classList.remove('is-swap');
    swapTimer = 0;
  };

  const requestTitle = (index: number) => {
    if (!liveNo || !liveAccent) return;
    if (index === pending) return;
    pending = index;
    if (reduce || !liveInner) {
      window.clearTimeout(swapTimer);
      commitTitle();
      return;
    }
    if (swapTimer) return;
    liveInner.classList.add('is-swap');
    swapTimer = window.setTimeout(commitTitle, 120);
  };

  const paint = () => {
    const mid = scene.scrollLeft + scene.clientWidth / 2;
    let best = 0;
    let bestDist = Infinity;
    pairs.forEach((pair, i) => {
      if (pair.offsetWidth < 8) return;
      const center = pair.offsetLeft + pair.offsetWidth / 2;
      const dist = Math.abs(center - mid);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    });
    caps.forEach((cap, k) => cap.classList.toggle('pm-away', k !== best));
    dots.forEach((dot, k) => dot.classList.toggle('is-on', k === best));
    requestTitle(best);
  };
  scene.addEventListener('scroll', paint, { passive: true });
  paint();

  const onKey = (event: KeyboardEvent) => {
    const i = pairs.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    const next = event.key === 'ArrowRight' ? i + 1 : event.key === 'ArrowLeft' ? i - 1 : -1;
    if (next < 0) return;
    event.preventDefault();
    const j = clamp(next, 0, pairs.length - 1);
    pairs[j].scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', inline: 'center', block: 'nearest' });
    pairs[j].focus({ preventScroll: true });
  };
  scene.addEventListener('keydown', onKey);

  let pop: IntersectionObserver | null = null;
  if (!reduce) {
    sec.classList.add('pm-mpop');
    pop = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting || !pop) return;
          entry.target.classList.add('is-popped');
          pop.unobserve(entry.target);
        });
      },
      { threshold: 0.35 },
    );
    pairs.forEach((pair) => pop?.observe(pair));
  }

  return () => {
    window.clearTimeout(swapTimer);
    scene.removeEventListener('scroll', paint);
    scene.removeEventListener('keydown', onKey);
    pop?.disconnect();
    sec.classList.remove('pm-mpop');
    pairs.forEach((pair) => {
      pair.classList.remove('is-popped');
      pair.removeAttribute('tabindex');
      pair.removeAttribute('role');
      pair.removeAttribute('aria-label');
    });
  };
}

function setupSequence(sec: HTMLElement) {
  const pairs = [1, 2, 3].map((n) => sec.querySelector<HTMLElement>(`#pm-pair-${n}`));
  if (pairs.some((pair) => !pair)) return () => {};

  sec.classList.add('pm-seq');
  const timers: number[] = [];
  let playing = false;

  const clearTimers = () => {
    while (timers.length) window.clearTimeout(timers.pop());
  };

  const show = (index: number) => {
    if (!playing) return;
    pairs[index]?.classList.add('is-in');
  };

  const reset = () => {
    clearTimers();
    playing = false;
    // Off screen. Kill the entrance transition for this paint so pairs do not slide back.
    sec.classList.add('pm-seq-hold');
    pairs.forEach((pair) => pair?.classList.remove('is-in'));
    void sec.offsetWidth;
    sec.classList.remove('pm-seq-hold');
  };

  const start = () => {
    if (playing) return;
    playing = true;
    show(0);
    timers.push(window.setTimeout(() => show(1), 2000));
    timers.push(window.setTimeout(() => show(2), 4000));
  };

  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting || entry.intersectionRatio === 0) {
        reset();
        return;
      }
      if (entry.intersectionRatio >= 0.35) start();
    });
  }, { threshold: [0, 0.35, 0.6] });
  io.observe(sec);

  return () => {
    io.disconnect();
    clearTimers();
    playing = false;
    sec.classList.remove('pm-seq', 'pm-seq-hold');
    pairs.forEach((pair) => pair?.classList.remove('is-in'));
  };
}
