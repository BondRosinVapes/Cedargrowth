'use client';

import { useEffect, useRef } from 'react';
import { BOND_PAIRS, BOND_SECTION_TITLE } from '@/lib/method';
import { onMotionFrame } from '@/components/method/motionBus';

function clamp(v: number, a: number, b: number) {
  return Math.min(b, Math.max(a, v));
}

function range(p: number, a: number, b: number) {
  return clamp((p - a) / (b - a), 0, 1);
}

function ease(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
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
      else stop = setupPinned(sec);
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
            <span className="num pm-no" data-pm-no>No.1</span>
            <span className="pm-dot" aria-hidden="true">·</span>
            <span className="pm-accent pm-a1-text" data-pm-accent>Dialed</span>
          </span>
        </p>
        <div className="pm-scene" id="pm-scene">
          {BOND_PAIRS.map((pair) => (
            <div className="pm-pair" id={`pm-pair-${pair.id}`} key={pair.id}>
              <span className={`pm-glow pm-glow-${pair.id}`} aria-hidden="true" />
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

  const glows = pairs.map((pair) => pair.querySelector<HTMLElement>('.pm-glow'));
  const liveInner = sec.querySelector<HTMLElement>('.pm-live-inner');
  const liveNo = sec.querySelector<HTMLElement>('[data-pm-no]');
  const liveAccent = sec.querySelector<HTMLElement>('[data-pm-accent]');
  const titles = [
    { no: 'No.1', accent: 'Dialed', tone: 'pm-a1-text' },
    { no: 'No.2', accent: 'Unwind', tone: 'pm-a2' },
    { no: 'No.3', accent: 'Peak', tone: 'pm-a3' },
  ];
  let pending = 0;
  let swapTimer = 0;

  const commitTitle = () => {
    const next = titles[pending];
    if (!next || !liveNo || !liveAccent) return;
    liveNo.textContent = next.no;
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
      const span = Math.max(1, pair.offsetWidth * 0.55);
      const amount = reduce ? (dist < pair.offsetWidth / 2 ? 1 : 0) : 1 - clamp(dist / span, 0, 1);
      const glow = glows[i];
      if (glow) {
        glow.style.opacity = amount.toFixed(3);
        if (!reduce) glow.style.transform = `scale(${(0.94 + 0.06 * amount).toFixed(3)})`;
      }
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

type Item = {
  pw: number;
  ph: number;
  cx: number;
  cy: number;
  boxCx: number;
  boxW: number;
  devCx: number;
  devW: number;
  frontW: number;
};

function setupPinned(sec: HTMLElement) {
  const sticky = sec.querySelector<HTMLElement>('.pm-sticky');
  const scene = sec.querySelector<HTMLElement>('#pm-scene');
  const pairs = [1, 2, 3].map((n) => sec.querySelector<HTMLElement>(`#pm-pair-${n}`));
  const box1 = sec.querySelector<HTMLElement>('#pm-box-1');
  const shadowBox1 = sec.querySelector<HTMLElement>('#pm-shadow-box-1');
  const dev1 = sec.querySelector<HTMLElement>('#pm-dev-1');
  const shadowDev1 = sec.querySelector<HTMLElement>('#pm-shadow-dev-1');
  const types = [1, 2, 3].map((n) => sec.querySelector<HTMLElement>(`#pm-type-${n}`));
  const caps = [1, 2, 3].map((n) => sec.querySelector<HTMLElement>(`#pm-cap-${n}`));
  const captions = sec.querySelector<HTMLElement>('#pm-caption');
  const faces = {
    front: dev1?.querySelector<HTMLElement>('.pm-front') ?? null,
    side: dev1?.querySelector<HTMLElement>('.pm-side') ?? null,
    back: dev1?.querySelector<HTMLElement>('.pm-back') ?? null,
  };
  if (!sticky || !scene || pairs.some((pair) => !pair) || !box1 || !shadowBox1 || !dev1 || !shadowDev1 || !captions) {
    return () => {};
  }

  let geometry: { w: number; h: number; items: Item[] } | null = null;
  let sized = { w: 0, h: 0 };
  let target = 0;
  let cur = 0;
  let raf = 0;
  let running = false;

  const measure = () => {
    const items: Item[] = [];
    pairs.forEach((pair) => {
      if (!pair) return;
      const box = pair.querySelector<HTMLElement>('.pm-box');
      const dev = pair.querySelector<HTMLElement>('.pm-dev');
      const front = dev?.querySelector<HTMLElement>('.pm-front');
      if (!box || !dev || !front) return;
      items.push({
        pw: pair.offsetWidth,
        ph: pair.offsetHeight,
        cx: pair.offsetLeft + pair.offsetWidth / 2,
        cy: pair.offsetTop + pair.offsetHeight / 2,
        boxCx: pair.offsetLeft + box.offsetLeft + box.offsetWidth / 2,
        boxW: box.offsetWidth,
        devCx: pair.offsetLeft + dev.offsetLeft + dev.offsetWidth / 2,
        devW: dev.offsetWidth,
        frontW: front.offsetWidth,
      });
    });
    geometry = { w: scene.clientWidth, h: scene.clientHeight, items };
  };

  const render = (p: number) => {
    if (!geometry || geometry.items.length < 3 || geometry.items[0].pw === 0) measure();
    if (!geometry || geometry.items.length < 3 || geometry.items[0].pw === 0) return;
    const g = geometry;
    const mobile = window.innerWidth < 768;
    const g1 = g.items[0];
    const enter = ease(range(p, 0, 0.08));
    const exit = ease(range(p, 0.9, 1));
    scene.style.opacity = String((lerp(0, 1, range(p, 0, 0.06)) * (1 - 0.35 * exit)).toFixed(3));
    scene.style.transform = `translate3d(0,${(lerp(6, 0, enter) + lerp(0, -4, exit)).toFixed(3)}vh,0)`;

    const solo = ease(range(p, 0.34, 0.54));
    const in2 = ease(range(p, 0.54, 0.7));
    const in3 = ease(range(p, 0.64, 0.8));
    const pairSoloDx = g.w / 2 - g1.devCx;
    const sSolo = mobile ? 1.5 : 1.28;

    pairs.forEach((pair, i) => {
      if (!pair) return;
      const item = g.items[i];
      let dx = 0;
      let dy = 0;
      let sc = 1;
      let op = 1;
      if (i === 0) {
        dx = lerp(pairSoloDx, 0, solo);
        sc = lerp(sSolo, 1, solo);
        dy = lerp(mobile ? 2 : 3, 0, solo);
      } else {
        const t = i === 1 ? in2 : in3;
        dx = lerp(window.innerWidth * 0.55 + item.pw, 0, t);
        op = range(t, 0, 0.25);
      }
      pair.style.transform = `translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}vh,0) scale(${sc.toFixed(4)})`;
      pair.style.opacity = op.toFixed(3);
    });

    const boxIn = ease(range(p, 0.38, 0.54));
    box1.style.opacity = boxIn.toFixed(3);
    box1.style.transform = `translate3d(${lerp(-18, 0, boxIn).toFixed(2)}%,0,0)`;
    shadowBox1.style.opacity = (boxIn * 0.9).toFixed(3);

    const turn = range(p, 0.06, 0.34);
    let fFront = 1;
    let fSide = 0;
    let fBack = 0;
    let ry = 0;
    if (turn < 0.5) {
      const t1 = ease(turn / 0.5);
      fSide = range(t1, 0.3, 0.6);
      fFront = 1 - range(t1, 0.3, 0.6);
      ry = lerp(0, 70, t1);
    } else {
      const t2 = ease((turn - 0.5) / 0.5);
      fFront = 0;
      fSide = 1 - range(t2, 0.4, 0.7);
      fBack = range(t2, 0.4, 0.7);
      ry = lerp(110, 180, t2);
    }
    const back2front = ease(range(p, 0.36, 0.5));
    const showBack = fBack * (1 - back2front);
    const showFront = fFront + fBack * back2front;
    if (faces.front) faces.front.style.opacity = showFront.toFixed(3);
    if (faces.side) faces.side.style.opacity = fSide.toFixed(3);
    if (faces.back) faces.back.style.opacity = showBack.toFixed(3);
    const ryShow = ry * (1 - back2front);
    const squeeze = 1 - 0.12 * Math.abs(Math.sin((ryShow * Math.PI) / 180));
    dev1.style.transform = `perspective(1200px) rotateY(${ryShow.toFixed(2)}deg) scaleX(${squeeze.toFixed(4)})`;

    const sw = lerp(1, 0.62, fSide);
    const shift = Math.sin((ryShow * Math.PI) / 180) * g1.frontW * 0.18;
    shadowDev1.style.transform = `translate3d(${shift.toFixed(2)}px,0,0) scaleX(${sw.toFixed(3)})`;
    shadowDev1.style.opacity = '0.9';

    const weights = [
      1 - range(p, 0.52, 0.6),
      range(p, 0.54, 0.62) * (1 - range(p, 0.66, 0.74)),
      range(p, 0.68, 0.76),
    ];
    const dirs = [1, -1, 1];
    types.forEach((el, i) => {
      if (!el) return;
      const x = lerp(14 * dirs[i], -14 * dirs[i], p);
      el.style.transform = `translate3d(${x.toFixed(3)}vw,-50%,0)`;
      el.style.opacity = (weights[i] * (1 - exit)).toFixed(3);
    });

    const captionWeights = [
      range(p, 0.42, 0.5) * (1 - range(p, 0.56, 0.62)),
      range(p, 0.62, 0.68) * (1 - range(p, 0.7, 0.76)),
      range(p, 0.76, 0.82),
    ];
    captions.style.opacity = (1 - exit).toFixed(3);
    caps.forEach((el, i) => {
      if (!el) return;
      el.style.opacity = captionWeights[i].toFixed(3);
      el.style.transform = `translate3d(0,${lerp(16, 0, captionWeights[i]).toFixed(2)}px,0)`;
    });
  };

  const progress = () => {
    const rect = sec.getBoundingClientRect();
    const total = sec.offsetHeight - sticky.offsetHeight;
    return total > 0 ? clamp(-rect.top / total, 0, 1) : 0;
  };

  const tick = () => {
    cur += (target - cur) * 0.12;
    if (Math.abs(target - cur) < 0.0004) {
      cur = target;
      render(cur);
      running = false;
      return;
    }
    render(cur);
    raf = requestAnimationFrame(tick);
  };

  const kick = () => {
    if (window.innerWidth !== sized.w || window.innerHeight !== sized.h) {
      sized.w = window.innerWidth;
      sized.h = window.innerHeight;
      measure();
    }
    target = progress();
    if (!running) {
      running = true;
      raf = requestAnimationFrame(tick);
    }
  };

  const unsub = onMotionFrame(kick);
  const onLoad = () => {
    measure();
    render(cur);
  };
  sec.querySelectorAll('img').forEach((img) => {
    if (!img.complete) img.addEventListener('load', onLoad);
  });
  measure();
  cur = target = progress();
  render(cur);

  return () => {
    unsub();
    cancelAnimationFrame(raf);
    sec.querySelectorAll('img').forEach((img) => img.removeEventListener('load', onLoad));
    clearMotion(sec);
  };
}
