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

/** Leave the last big word up after the lineup settles. */
const KEEP_FINAL_WORD = false;
const SLIDE_MS = 700;
const PAIR_MS = 700;
const FINAL_HOLD_MS = 1200;
const WORD_OUT_MS = 600;
// The word is on screen alone at least this long, then the pair joins once the word has reached it.
const EARLIEST_PAIR_MS = 380;

function layoutTop(el: HTMLElement, ancestor: HTMLElement) {
  let y = 0;
  let node: HTMLElement | null = el;
  while (node && node !== ancestor) {
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return y;
}

function inkCenterFromBorderTop(word: HTMLElement) {
  const height = word.offsetHeight;
  const fallback = height / 2;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx || height < 1) return fallback;
  const text = (word.textContent || '').replace(/\s+/g, ' ').trim();
  if (!text) return fallback;
  ctx.font = getComputedStyle(word).font;
  const metrics = ctx.measureText(text);
  const fontAscent = metrics.fontBoundingBoxAscent;
  const fontDescent = metrics.fontBoundingBoxDescent || 0;
  const ascent = metrics.actualBoundingBoxAscent;
  const descent = metrics.actualBoundingBoxDescent || 0;
  if (!(fontAscent > 0) || !(ascent > 0)) return fallback;
  const emHeight = fontAscent + fontDescent;
  const baseline = fontAscent - (emHeight - height) / 2;
  return baseline - (ascent - descent) / 2;
}

function slideEase(amount: number) {
  const x1 = 0.22;
  const y1 = 1;
  const x2 = 0.36;
  const y2 = 1;
  const curve = (t: number, a: number, b: number) => {
    const u = 1 - t;
    return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t;
  };
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 20; i += 1) {
    const mid = (lo + hi) / 2;
    if (curve(mid, x1, x2) < amount) lo = mid;
    else hi = mid;
  }
  return curve((lo + hi) / 2, y1, y2);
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
            <span className={`pm-type-line pm-word-${pair.id}`} id={`pm-type-${pair.id}`} key={pair.id}>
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
  const words = [1, 2, 3].map((n) => sec.querySelector<HTMLElement>(`#pm-type-${n}`));
  if (pairs.some((pair) => !pair) || words.some((word) => !word)) return () => {};

  sec.classList.add('pm-seq');
  sec.style.setProperty('--pm-slide-ms', `${SLIDE_MS}ms`);
  sec.style.setProperty('--pm-word-out-ms', `${WORD_OUT_MS}ms`);
  const timers: number[] = [];
  let raf = 0;
  let playing = false;

  const clearTimers = () => {
    while (timers.length) window.clearTimeout(timers.pop());
    if (raf) {
      window.cancelAnimationFrame(raf);
      raf = 0;
    }
  };

  const placeWords = () => {
    const sticky = sec.querySelector<HTMLElement>('.pm-sticky');
    const goods = pairs[1]?.querySelector<HTMLElement>('.pm-goods');
    if (!sticky || !goods) return;
    const goodsMid = layoutTop(goods, sticky) + goods.offsetHeight / 2;
    words.forEach((word) => {
      if (!word) return;
      const height = word.offsetHeight;
      const ink = inkCenterFromBorderTop(word);
      word.style.top = `${goodsMid - ink + height / 2}px`;
    });
  };

  const revealPair = (index: number, beatStart: number) => {
    const pair = pairs[index];
    if (!playing || !pair || pair.classList.contains('is-in')) return;
    pair.classList.add('is-in');
    if (index !== pairs.length - 1 || KEEP_FINAL_WORD) return;
    const elapsed = performance.now() - beatStart;
    const wordLeft = Math.max(0, SLIDE_MS - elapsed);
    const wait = Math.max(wordLeft, PAIR_MS) + FINAL_HOLD_MS;
    timers.push(window.setTimeout(() => {
      if (!playing) return;
      words[index]?.classList.add('is-gone');
      timers.push(window.setTimeout(() => {
        if (playing) sec.classList.remove('pm-seq-run');
      }, WORD_OUT_MS));
    }, wait));
  };

  const armPair = (index: number) => {
    const beatStart = performance.now();
    const tick = () => {
      if (!playing) return;
      const goods = pairs[index]?.querySelector<HTMLElement>('.pm-goods');
      const host = sec.querySelector<HTMLElement>('.pm-type');
      if (!goods || !host) return;
      const elapsed = performance.now() - beatStart;
      const g = goods.getBoundingClientRect();
      const h = host.getBoundingClientRect();
      if (g.width < 8) {
        timers.push(window.setTimeout(() => revealPair(index, beatStart), 400));
        return;
      }
      const progress = slideEase(Math.min(1, elapsed / SLIDE_MS));
      const travel = window.innerWidth * 0.3;
      const wordMid = h.left + h.width / 2 + travel * (1 - progress);
      const goodsMid = g.left + g.width / 2;
      const reached = wordMid <= goodsMid + 1 || progress >= 0.96;
      if (elapsed >= EARLIEST_PAIR_MS && reached) {
        revealPair(index, beatStart);
        return;
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
  };

  const playBeat = (index: number) => {
    if (!playing) return;
    if (raf) {
      window.cancelAnimationFrame(raf);
      raf = 0;
    }
    if (index > 0) revealPair(index - 1, performance.now() - SLIDE_MS);
    words.forEach((word, i) => {
      if (!word) return;
      word.classList.remove('is-gone');
      if (i === index) {
        word.classList.remove('is-out');
        word.classList.add('is-on');
      } else if (i < index) {
        word.classList.remove('is-on');
        word.classList.add('is-out');
      }
    });
    armPair(index);
  };

  const reset = () => {
    clearTimers();
    playing = false;
    sec.classList.add('pm-seq-hold');
    sec.classList.remove('pm-seq-run');
    pairs.forEach((pair) => pair?.classList.remove('is-in'));
    words.forEach((word) => word?.classList.remove('is-on', 'is-out', 'is-gone'));
    void sec.offsetWidth;
    sec.classList.remove('pm-seq-hold');
  };

  const start = () => {
    if (playing) return;
    playing = true;
    sec.classList.add('pm-seq-run');
    placeWords();
    playBeat(0);
    timers.push(window.setTimeout(() => playBeat(1), 2000));
    timers.push(window.setTimeout(() => playBeat(2), 4000));
  };

  const onResize = () => placeWords();
  window.addEventListener('resize', onResize);
  placeWords();
  void document.fonts.ready.then(() => {
    if (sec.isConnected) placeWords();
  });

  const fullyGone = () => {
    const box = sec.getBoundingClientRect();
    return box.bottom <= 1 || box.top >= window.innerHeight - 1;
  };

  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (fullyGone() || !entry.isIntersecting || entry.intersectionRatio === 0) {
        if (fullyGone()) reset();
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
    window.removeEventListener('resize', onResize);
    sec.classList.remove('pm-seq', 'pm-seq-hold', 'pm-seq-run');
    sec.style.removeProperty('--pm-slide-ms');
    sec.style.removeProperty('--pm-word-out-ms');
    pairs.forEach((pair) => pair?.classList.remove('is-in'));
    words.forEach((word) => {
      word?.classList.remove('is-on', 'is-out', 'is-gone');
      if (word) word.style.top = '';
    });
  };
}
