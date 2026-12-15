'use client';

import { useEffect, type RefObject } from 'react';
import { METHOD_STEPS, SCRUB_FRAMES, scrubFrameSrc } from '@/lib/method';
import { onMotionFrame } from '@/components/method/motionBus';

function pad(n: number) {
  return n < 10 ? `0${n}` : String(n);
}

function clamp(v: number, a: number, b: number) {
  return Math.min(b, Math.max(a, v));
}

const TITLES = ['', ...METHOD_STEPS.map((step) => step.title)];

function setupScroll(root: HTMLElement, reduce: boolean) {
  const steps = [...root.querySelectorAll<HTMLElement>('.steps > .step')];
  const stageMedia = [...root.querySelectorAll<HTMLElement>('.stage-media')];
  const thumbs = [...root.querySelectorAll<HTMLElement>('.thumb')];
  const railLinks = [...root.querySelectorAll<HTMLElement>('.rail-list a')];
  const rail = root.querySelector<HTMLElement>('.rail');
  const spine = root.querySelector<HTMLElement>('.spine-fill');
  const bar = root.querySelector<HTMLElement>('.rail-progress > span');
  const stepsCol = root.querySelector<HTMLElement>('.steps-col');
  const badge = root.querySelector<HTMLElement>('.stage-badge');
  const railNum = root.querySelector<HTMLElement>('#rail-num');
  const railTitle = root.querySelector<HTMLElement>('#rail-title');
  const pm = root.querySelector<HTMLElement>('#lines-motion');
  let active = -1;

  const frames: HTMLImageElement[] = [];
  let loaded = false;
  let lastScrub = 0;
  let drawnIdx = -1;
  let scrubTarget = 0;
  let scrubCur = 0;
  let scrubRunning = false;
  let scrubRaf = 0;
  const canvases = [...root.querySelectorAll<HTMLCanvasElement>('canvas.scrub')];
  const meters = [...root.querySelectorAll<HTMLElement>('.scrub-meter i')];

  function drawScrub(p: number, force = false) {
    lastScrub = p;
    const idx = Math.round(clamp(p, 0, 1) * (SCRUB_FRAMES - 1));
    const img = frames[idx];
    if (!img || !img.complete || !img.naturalWidth) return;
    if (idx === drawnIdx && !force) return;
    drawnIdx = idx;
    canvases.forEach((canvas) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.classList.add('ready');
    });
    meters.forEach((meter) => {
      meter.style.transform = `scaleX(${clamp(p, 0, 1).toFixed(4)})`;
    });
  }

  function scrubTick() {
    scrubCur += (scrubTarget - scrubCur) * 0.18;
    if (Math.abs(scrubTarget - scrubCur) < 0.001) {
      scrubCur = scrubTarget;
      drawScrub(scrubCur);
      scrubRunning = false;
      return;
    }
    drawScrub(scrubCur);
    scrubRaf = requestAnimationFrame(scrubTick);
  }

  function loadFrames() {
    if (loaded || reduce) return;
    loaded = true;
    for (let i = 1; i <= SCRUB_FRAMES; i += 1) {
      const img = new Image();
      img.src = scrubFrameSrc(i);
      img.onload = () => drawScrub(lastScrub, true);
      frames.push(img);
    }
  }

  function setActive(n: number) {
    if (n === active) return;
    active = n;
    const shown = n || 1;
    steps.forEach((step) => {
      const k = Number(step.dataset.step);
      step.classList.toggle('is-active', k === n);
      step.classList.toggle('is-past', n > 0 && k < n);
      if (k === n) step.setAttribute('aria-current', 'step');
      else step.removeAttribute('aria-current');
    });
    stageMedia.forEach((media) => {
      media.classList.toggle('is-shown', Number(media.dataset.step) === shown);
    });
    thumbs.forEach((thumb) => {
      thumb.classList.toggle('is-current', Number(thumb.dataset.step) === shown);
    });
    railLinks.forEach((link) => {
      const k = Number(link.dataset.step);
      link.classList.toggle('is-current', k === n);
      link.classList.toggle('is-past', n > 0 && k < n);
      if (k === n) link.setAttribute('aria-current', 'step');
      else link.removeAttribute('aria-current');
    });
    if (badge) badge.textContent = pad(shown);
    if (railNum) railNum.textContent = pad(shown);
    if (railTitle) railTitle.textContent = TITLES[shown] || '';
  }

  let reveal: IntersectionObserver | null = null;
  if (!reduce && window.innerWidth < 1024) {
    reveal = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting || !reveal) return;
          entry.target.classList.add('revealed');
          reveal.unobserve(entry.target);
        });
      },
      { rootMargin: '0px 0px -12% 0px', threshold: 0.2 },
    );
    root.querySelectorAll('.m-inline').forEach((el) => {
      el.classList.add('clip-reveal');
      reveal?.observe(el);
    });
  }

  const clipVideos = [...root.querySelectorAll<HTMLVideoElement>('video.stage-video, video.car-video')];
  const onClipPlaying = (event: Event) => {
    (event.currentTarget as HTMLVideoElement).classList.add('is-ready');
  };
  clipVideos.forEach((video) => video.addEventListener('playing', onClipPlaying));

  function inView(el: HTMLElement) {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
  }

  function syncClips(activeStep: number) {
    const pauseAll = () => {
      clipVideos.forEach((video) => {
        if (!video.paused) video.pause();
      });
    };
    if (reduce || document.hidden || window.innerWidth < 768) {
      pauseAll();
      return;
    }
    const wide = window.innerWidth >= 1024;
    const step = activeStep || 1;
    const playsClip = step === 1 || step === 2 || step === 3;
    const host = wide
      ? stageMedia.find((media) => Number(media.dataset.step) === step) ?? null
      : steps.find((item) => Number(item.dataset.step) === step)?.querySelector<HTMLElement>('.m-inline') ?? null;
    const want = playsClip && host && inView(host)
      ? host.querySelector<HTMLVideoElement>('video.stage-video, video.car-video')
      : null;
    clipVideos.forEach((video) => {
      if (video !== want && !video.paused) video.pause();
    });
    if (!want) return;
    const src = want.dataset.src;
    if (src && !want.getAttribute('src')) {
      want.muted = true;
      want.playsInline = true;
      want.src = src;
      want.load();
    }
    if (want.paused) void want.play().catch(() => {});
  }

  function update() {
    const vh = window.innerHeight;
    const line = vh * 0.5;
    let best = 0;
    const first = steps[0]?.getBoundingClientRect();
    if (first && first.top < line) {
      best = 1;
      steps.forEach((step) => {
        if (step.getBoundingClientRect().top <= line) best = Number(step.dataset.step);
      });
    }
    if (pm && rail) {
      const pr = pm.getBoundingClientRect();
      if (pr.top <= rail.offsetHeight + 1 && pr.bottom > line) best = 7;
    }
    setActive(best);

    if (stepsCol && spine && bar) {
      const col = stepsCol.getBoundingClientRect();
      const prog = col.height > 0 ? clamp((line - col.top) / col.height, 0, 1) : 0;
      const shown = best ? prog : 0;
      spine.style.setProperty('--spine-y', prog.toFixed(4));
      bar.style.setProperty('--rail-x', shown.toFixed(4));
      spine.style.transform = `scaleY(${prog.toFixed(4)})`;
      bar.style.transform = `scaleX(${shown.toFixed(4)})`;
    }

    const step5 = root.querySelector('#step-05');
    if (!reduce && step5) {
      const r = step5.getBoundingClientRect();
      if (r.top < vh * 2 && r.bottom > -vh) loadFrames();
    }
    syncClips(best);
    if (reduce) return;

    const wide = window.innerWidth >= 1024;
    steps.forEach((step, i) => {
      const rect = step.getBoundingClientRect();
      const t = clamp((vh - rect.top) / (vh + rect.height), 0, 1);
      const media = stageMedia[i];
      if (media && wide) {
        const scale = 1 + 0.22 * t;
        const ty = (t - 0.5) * -3;
        const tf = `scale(${scale.toFixed(4)}) translate3d(0,${ty.toFixed(3)}%,0)`;
        media.querySelectorAll('img, canvas, video').forEach((node) => {
          (node as HTMLElement).style.transform = tf;
        });
      }
      const k = Number(step.dataset.step);
      if (k === 5 && wide) {
        scrubTarget = clamp((t - 0.15) / 0.7, 0, 1);
        if (!scrubRunning) {
          scrubRunning = true;
          scrubRaf = requestAnimationFrame(scrubTick);
        }
      }
      if (!wide) {
        const fig = step.querySelector<HTMLElement>('.m-inline');
        const inline = fig?.querySelector<HTMLElement>('video.car-video.is-ready')
          || fig?.querySelector<HTMLElement>('canvas.scrub.ready')
          || fig?.querySelector<HTMLElement>('img');
        if (inline && fig) {
          const ir = fig.getBoundingClientRect();
          const it = clamp((vh - ir.top) / (vh + ir.height), 0, 1);
          inline.style.transform = `scale(${(1 + 0.14 * it).toFixed(4)})`;
          if (k === 5) {
            scrubTarget = clamp((it - 0.15) / 0.7, 0, 1);
            if (!scrubRunning) {
              scrubRunning = true;
              scrubRaf = requestAnimationFrame(scrubTick);
            }
          }
        }
      }
    });
  }

  const unsub = onMotionFrame(update);
  const onVis = () => update();
  document.addEventListener('visibilitychange', onVis);
  return () => {
    unsub();
    document.removeEventListener('visibilitychange', onVis);
    reveal?.disconnect();
    cancelAnimationFrame(scrubRaf);
    clipVideos.forEach((video) => {
      video.removeEventListener('playing', onClipPlaying);
      video.pause();
    });
    steps.forEach((step) => {
      step.classList.remove('is-active', 'is-past');
      step.removeAttribute('aria-current');
    });
  };
}

function setupCarousel(root: HTMLElement, reduce: boolean) {
  const protocol = root.querySelector<HTMLElement>('.protocol');
  const track = root.querySelector<HTMLElement>('.steps');
  const numEl = root.querySelector<HTMLElement>('#car-num');
  const countEl = root.querySelector<HTMLElement>('.car-count');
  if (!protocol || !track || !numEl) return () => {};

  protocol.classList.add('carousel');
  const cards = [...track.querySelectorAll<HTMLElement>(':scope > .step')];
  cards.forEach((card, i) => {
    card.setAttribute('tabindex', '0');
    card.setAttribute('role', 'group');
    card.setAttribute('aria-roledescription', 'slide');
    card.setAttribute('aria-label', `${pad(i + 1)} / 08`);
  });
  track.setAttribute('role', 'region');
  track.setAttribute('aria-roledescription', 'carousel');
  track.setAttribute('aria-label', 'The eight step protocol');

  const videos = cards.map((card) => card.querySelector<HTMLVideoElement>('video.car-video'));
  const onPlaying = (event: Event) => {
    (event.currentTarget as HTMLVideoElement).classList.add('is-ready');
  };
  videos.forEach((video) => video?.addEventListener('playing', onPlaying));

  let riseObserver: IntersectionObserver | null = null;
  if (!reduce) {
    riseObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          protocol.classList.add('car-in');
          riseObserver?.disconnect();
        });
      },
      { threshold: 0.15 },
    );
    riseObserver.observe(track);
  }

  const cleanups: Array<() => void> = [];

  if (reduce) {
    videos.forEach((video) => video?.pause());
    const onScroll = () => {
      const x = track.scrollLeft;
      const inset = parseFloat(getComputedStyle(track).scrollPaddingLeft || '0') || 0;
      let best = 0;
      let bestDist = Infinity;
      const max = track.scrollWidth - track.clientWidth;
      if (x >= max - 2) best = cards.length - 1;
      else {
        cards.forEach((card, i) => {
          const d = Math.abs(card.offsetLeft - track.offsetLeft - inset - x);
          if (d < bestDist) {
            bestDist = d;
            best = i;
          }
        });
      }
      cards.forEach((card, i) => card.classList.toggle('is-current', i === best));
      numEl.textContent = pad(best + 1);
    };
    track.addEventListener('scroll', onScroll, { passive: true });
    const onKey = (event: KeyboardEvent) => {
      const i = cards.indexOf(document.activeElement as HTMLElement);
      if (i < 0) return;
      let next = -1;
      if (event.key === 'ArrowRight') next = Math.min(cards.length - 1, i + 1);
      else if (event.key === 'ArrowLeft') next = Math.max(0, i - 1);
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = cards.length - 1;
      if (next < 0) return;
      event.preventDefault();
      cards[next].scrollIntoView({ behavior: 'auto', inline: 'start', block: 'nearest' });
      cards[next].focus({ preventScroll: true });
    };
    track.addEventListener('keydown', onKey);
    cards[0]?.classList.add('is-current');
    cleanups.push(() => {
      track.removeEventListener('scroll', onScroll);
      track.removeEventListener('keydown', onKey);
    });
  } else {
    track.classList.add('is-continuous');
    const clones: HTMLElement[] = [];
    cards.forEach((card) => {
      const clone = card.cloneNode(true) as HTMLElement;
      clone.classList.add('car-clone');
      clone.removeAttribute('id');
      clone.removeAttribute('tabindex');
      clone.setAttribute('aria-hidden', 'true');
      clone.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
      clone.querySelectorAll('[tabindex]').forEach((node) => node.setAttribute('tabindex', '-1'));
      clone.querySelectorAll('video').forEach((node) => {
        node.removeAttribute('src');
        node.removeAttribute('autoplay');
      });
      track.appendChild(clone);
      clones.push(clone);
    });
    const all = cards.concat(clones);
    const cloneVideos = clones.map((clone) => clone.querySelector<HTMLVideoElement>('video.car-video'));
    all.forEach((card) => {
      card.querySelector('video.car-video')?.addEventListener('playing', onPlaying);
    });

    let pitch = 0;
    let loopW = 0;
    const measure = () => {
      pitch = cards[1].offsetLeft - cards[0].offsetLeft;
      loopW = clones[0].offsetLeft - cards[0].offsetLeft;
    };
    measure();
    const speed = () => pitch / 2.5;
    const mod = (x: number) => {
      if (!loopW) return 0;
      const wrapped = x % loopW;
      return wrapped < 0 ? wrapped + loopW : wrapped;
    };

    let pos = 0;
    let mode: 'wait' | 'spin' | 'drift' | 'drag' | 'free' | 'step' | 'paused' = 'wait';
    let vel = 0;
    let lastTs = 0;
    let releasedAt = 0;
    let rampFrom: boolean | null = null;
    let rampT0 = 0;
    let rampV0 = 0;
    let hovering = false;
    const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    let focused = false;
    let dragging = false;
    let pointerId: number | null = null;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragAxis: 'x' | 'y' | null = null;
    let lastX = 0;
    let lastMoveT = 0;
    let samples: { x: number; t: number }[] = [];
    let stepAnim: { from: number; to: number; t0: number; dur: number } | null = null;
    let spinT0 = 0;
    let spinStarted = false;
    let spinDist = 0;
    let inView = false;
    let shownCurrent = -1;
    let shownNum = -1;
    let playing: HTMLVideoElement | null = null;
    let raf = 0;
    const SPIN_T = 1000;
    const IDLE = 2500;
    const RAMP = 600;
    const PAUSE_EASE = 220;

    const render = (dim: number) => {
      const x = mod(pos);
      const tx = `translate3d(${(-x).toFixed(2)}px,0,0)`;
      all.forEach((card) => {
        card.style.transform = tx;
        card.style.opacity = dim > 0.01 ? (1 - 0.14 * dim).toFixed(3) : '';
      });
    };

    const mostInView = () => {
      const x = mod(pos);
      const padL = parseFloat(getComputedStyle(track).paddingLeft) || 0;
      const center = track.clientWidth / 2;
      let best = 0;
      let bestDist = Infinity;
      for (let k = 0; k < all.length; k += 1) {
        const cx = padL + k * pitch - x + pitch * 0.5 - 6;
        const d = Math.abs(cx - center);
        if (d < bestDist) {
          bestDist = d;
          best = k;
        }
      }
      return best;
    };

    const nearestLeft = () => (pitch ? Math.round(mod(pos) / pitch) % cards.length : 0);

    const syncUi = (allowVideo: boolean) => {
      const most = mostInView();
      if (most !== shownCurrent) {
        shownCurrent = most;
        all.forEach((card, k) => card.classList.toggle('is-current', k === most));
      }
      const n = nearestLeft();
      if (n !== shownNum) {
        shownNum = n;
        numEl.textContent = pad(n + 1);
      }
      let want: HTMLVideoElement | null = null;
      if (allowVideo && inView && !document.hidden) {
        const idx = most % cards.length;
        const candidate = most < cards.length ? videos[idx] : cloneVideos[idx];
        if (candidate && videos[idx]) want = candidate;
      }
      if (want !== playing) {
        if (playing && !playing.paused) playing.pause();
        playing = want;
      }
      if (want) {
        const source = videos[most % cards.length];
        const dataSrc = source?.dataset.src;
        if (dataSrc && !want.getAttribute('src')) {
          want.src = dataSrc;
          want.muted = true;
          want.load();
        }
        if (want.paused) void want.play().catch(() => {});
      }
    };

    const pausedByState = () => !inView || document.hidden || hovering || focused;

    const frame = (now: number) => {
      const dt = lastTs ? Math.min(64, now - lastTs) : 0;
      lastTs = now;
      let dim = 0;
      if (mode === 'spin') {
        const t = Math.min(SPIN_T, now - spinT0);
        const u = t / SPIN_T;
        const cruise = speed();
        const start = cruise + (4 * (spinDist - (cruise * SPIN_T) / 1000)) / (SPIN_T / 1000);
        const dist = (cruise * t) / 1000 + ((start - cruise) * (SPIN_T / 1000) / 4) * (1 - (1 - u) ** 4);
        pos = dist;
        vel = (cruise + (start - cruise) * (1 - u) ** 3) / 1000;
        dim = (1 - u) ** 2 * Math.min(1, (start - cruise) / Math.max(1, start));
        if (t >= SPIN_T) mode = 'drift';
      } else if (mode === 'drift') {
        if (pausedByState()) mode = 'paused';
        else if (rampFrom !== null) {
          const r = Math.min(1, (now - rampT0) / RAMP);
          const e = r < 0.5 ? 2 * r * r : 1 - ((-2 * r + 2) ** 2) / 2;
          vel = rampV0 + (speed() / 1000 - rampV0) * e;
          if (r >= 1) rampFrom = null;
          pos += vel * dt;
        } else {
          vel = speed() / 1000;
          pos += vel * dt;
        }
      } else if (mode === 'paused') {
        if (!pausedByState() && now >= releasedAt) {
          mode = 'drift';
          rampFrom = true;
          rampT0 = now;
          rampV0 = 0;
          vel = 0;
        } else {
          vel += (0 - vel) * Math.min(1, dt / PAUSE_EASE);
          pos += vel * dt;
        }
      } else if (mode === 'free') {
        pos += vel * dt;
        vel *= Math.exp(-dt / 380);
        if (Math.abs(vel) < 0.01) vel = 0;
        if (now >= releasedAt) {
          if (pausedByState()) mode = 'paused';
          else {
            mode = 'drift';
            rampFrom = true;
            rampT0 = now;
            rampV0 = vel;
          }
        }
      } else if (mode === 'step' && stepAnim) {
        const st = Math.min(1, (now - stepAnim.t0) / stepAnim.dur);
        const se = 1 - (1 - st) ** 3;
        pos = stepAnim.from + (stepAnim.to - stepAnim.from) * se;
        if (st >= 1) {
          mode = 'free';
          vel = 0;
          releasedAt = now + IDLE;
        }
      }
      if (mode !== 'wait') render(dim);
      syncUi(mode !== 'spin' && mode !== 'wait');
      raf = requestAnimationFrame(frame);
    };

    const startSpin = () => {
      if (spinStarted) return;
      spinStarted = true;
      if (mode !== 'wait') return;
      measure();
      spinDist = loopW;
      spinT0 = performance.now();
      mode = 'spin';
      if (countEl) countEl.setAttribute('aria-live', 'off');
      window.setTimeout(() => countEl?.setAttribute('aria-live', 'polite'), SPIN_T + 100);
    };

    const viewObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          inView = entry.isIntersecting && entry.intersectionRatio >= 0.4;
        });
      },
      { threshold: [0, 0.4, 0.6] },
    );
    viewObserver.observe(track);

    const spinObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.4) {
            spinObserver.disconnect();
            window.setTimeout(startSpin, 260);
          }
        });
      },
      { threshold: [0, 0.4, 0.6] },
    );
    spinObserver.observe(track);

    const userTook = () => {
      if (mode === 'wait') spinStarted = true;
      dragging = true;
      mode = 'drag';
      rampFrom = null;
      stepAnim = null;
    };
    const userReleased = (now: number) => {
      if (!dragging) return;
      dragging = false;
      let nextVel = 0;
      const recent = samples.filter((sample) => now - sample.t < 120);
      if (recent.length >= 2) {
        const a0 = recent[0];
        const a1 = recent[recent.length - 1];
        if (a1.t > a0.t) nextVel = -(a1.x - a0.x) / (a1.t - a0.t);
      }
      if (now - lastMoveT > 90) nextVel = 0;
      vel = Math.max(-4, Math.min(4, nextVel));
      mode = 'free';
      releasedAt = now + IDLE;
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      pointerId = event.pointerId;
      dragStartX = event.clientX;
      dragStartY = event.clientY;
      lastX = event.clientX;
      dragAxis = null;
      samples = [{ x: event.clientX, t: performance.now() }];
      userTook();
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!dragging || event.pointerId !== pointerId) return;
      const dx = event.clientX - dragStartX;
      const dy = event.clientY - dragStartY;
      if (dragAxis === null && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
        dragAxis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      }
      if (event.pointerType !== 'mouse' && dragAxis === 'y') return;
      if (dragAxis === 'x') {
        event.preventDefault();
        if (!track.hasPointerCapture(event.pointerId)) {
          try { track.setPointerCapture(event.pointerId); } catch { /* pointer already released */ }
        }
      }
      const now = performance.now();
      pos -= event.clientX - lastX;
      lastX = event.clientX;
      lastMoveT = now;
      samples.push({ x: event.clientX, t: now });
      if (samples.length > 12) samples.shift();
      render(0);
    };
    const endPointer = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      pointerId = null;
      userReleased(performance.now());
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Home' && event.key !== 'End') return;
      event.preventDefault();
      const i = cards.indexOf(document.activeElement as HTMLElement);
      if (event.key === 'Home') {
        stepTo(0, true);
        return;
      }
      if (event.key === 'End') {
        stepTo(cards.length - 1, true);
        return;
      }
      const dir = event.key === 'ArrowRight' ? 1 : -1;
      stepBy(dir, i < 0 ? undefined : i + dir);
    };
    const stepBy = (dir: number, focusIdx?: number) => {
      if (mode === 'wait') spinStarted = true;
      const base = mod(pos);
      const k = dir > 0 ? Math.floor(base / pitch + 0.001) + 1 : Math.ceil(base / pitch - 0.001) - 1;
      stepAnim = { from: pos, to: pos - base + k * pitch, t0: performance.now(), dur: 520 };
      mode = 'step';
      rampFrom = null;
      if (focusIdx !== undefined) {
        const card = cards[((focusIdx % cards.length) + cards.length) % cards.length];
        card?.focus({ preventScroll: true });
      }
    };
    const stepTo = (i: number, focus: boolean) => {
      if (mode === 'wait') spinStarted = true;
      const base = mod(pos);
      const cur = pitch ? base / pitch : 0;
      const candidates = [i - cards.length, i, i + cards.length, i + 2 * cards.length];
      let best = candidates[0];
      candidates.forEach((candidate) => {
        if (Math.abs(candidate - cur) < Math.abs(best - cur)) best = candidate;
      });
      stepAnim = { from: pos, to: pos - base + best * pitch, t0: performance.now(), dur: 620 };
      mode = 'step';
      if (focus) cards[i]?.focus({ preventScroll: true });
    };
    const onFocus = (event: Event) => {
      const card = event.currentTarget as HTMLElement;
      const i = cards.indexOf(card);
      if (i < 0 || !pitch) return;
      const d = mod(i * pitch - mod(pos));
      if (d > 2 && d < loopW - 2) stepTo(i, false);
    };

    track.addEventListener('pointerdown', onPointerDown);
    track.addEventListener('pointermove', onPointerMove, { passive: false });
    track.addEventListener('pointerup', endPointer);
    track.addEventListener('pointercancel', endPointer);
    const onEnter = () => { if (canHover) hovering = true; };
    const onLeave = () => { hovering = false; };
    track.addEventListener('mouseenter', onEnter);
    track.addEventListener('mouseleave', onLeave);
    track.addEventListener('focusin', () => { focused = true; });
    track.addEventListener('focusout', () => { focused = false; });
    track.addEventListener('keydown', onKey, true);
    track.addEventListener('dragstart', (event) => event.preventDefault());
    cards.forEach((card) => card.addEventListener('focus', onFocus));
    window.addEventListener('resize', measure);
    render(0);
    raf = requestAnimationFrame(frame);

    cleanups.push(() => {
      cancelAnimationFrame(raf);
      viewObserver.disconnect();
      spinObserver.disconnect();
      track.removeEventListener('pointerdown', onPointerDown);
      track.removeEventListener('pointermove', onPointerMove);
      track.removeEventListener('pointerup', endPointer);
      track.removeEventListener('pointercancel', endPointer);
      track.removeEventListener('mouseenter', onEnter);
      track.removeEventListener('mouseleave', onLeave);
      track.removeEventListener('keydown', onKey, true);
      cards.forEach((card) => card.removeEventListener('focus', onFocus));
      window.removeEventListener('resize', measure);
      clones.forEach((clone) => clone.remove());
      all.forEach((card) => {
        card.style.transform = '';
        card.style.opacity = '';
        card.classList.remove('is-current');
      });
      videos.forEach((video) => {
        if (!video) return;
        video.pause();
      });
    });
  }

  return () => {
    riseObserver?.disconnect();
    cleanups.forEach((fn) => fn());
    videos.forEach((video) => video?.removeEventListener('playing', onPlaying));
    protocol.classList.remove('carousel', 'car-in');
    track.classList.remove('is-continuous');
    track.removeAttribute('role');
    track.removeAttribute('aria-roledescription');
    track.removeAttribute('aria-label');
    cards.forEach((card) => {
      card.removeAttribute('tabindex');
      card.removeAttribute('role');
      card.removeAttribute('aria-roledescription');
      card.removeAttribute('aria-label');
      card.classList.remove('is-current');
    });
  };
}

export function useMethodMotion(rootRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const mobileMq = window.matchMedia('(max-width: 767px)');
    const reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    let stop = () => {};

    const start = () => {
      stop();
      const reduce = reduceMq.matches;
      root.classList.add('is-live');
      root.classList.toggle('motion-reduce', reduce);
      stop = mobileMq.matches ? setupCarousel(root, reduce) : setupScroll(root, reduce);
    };

    start();
    mobileMq.addEventListener('change', start);
    reduceMq.addEventListener('change', start);
    return () => {
      stop();
      root.classList.remove('is-live', 'motion-reduce');
      mobileMq.removeEventListener('change', start);
      reduceMq.removeEventListener('change', start);
    };
  }, [rootRef]);
}
