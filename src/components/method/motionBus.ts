// One passive scroll listener for the method page. Callers run inside a
// shared animation frame so the protocol and the product moment do not
// each attach their own listener.

type Tick = () => void;

const listeners = new Set<Tick>();
let attached = false;
let queued = false;

function flush() {
  queued = false;
  listeners.forEach((fn) => fn());
}

function request() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(flush);
}

function ensure() {
  if (attached || typeof window === 'undefined') return;
  attached = true;
  window.addEventListener('scroll', request, { passive: true });
  window.addEventListener('resize', request);
}

export function onMotionFrame(fn: Tick) {
  ensure();
  listeners.add(fn);
  fn();
  return () => {
    listeners.delete(fn);
  };
}
