import confetti from 'canvas-confetti';

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
// paper confetti: ink, signal, leaf, sun, paper
const COLORS = ['#15140F', '#FF5A1F', '#1F5D3E', '#D99A2B', '#E6DFD2'];

export function celebrate(size = 'normal') {
  if (reduced()) return;
  const base = { colors: COLORS, zIndex: 300, shapes: ['square'], scalar: 0.9, ticks: 260, gravity: 0.9, drift: 0 };
  if (size === 'big') {
    confetti({ ...base, particleCount: 90, angle: 60, spread: 60, origin: { x: 0, y: 0.75 }, startVelocity: 55 });
    confetti({ ...base, particleCount: 90, angle: 120, spread: 60, origin: { x: 1, y: 0.75 }, startVelocity: 55 });
    return;
  }
  confetti({ ...base, particleCount: 110, spread: 75, startVelocity: 40, origin: { y: 0.7 } });
}

/** Smooth scrolling (Lenis) on pointer devices; native scrolling elsewhere. */
export async function initSmoothScroll() {
  if (reduced() || !window.matchMedia('(pointer: fine)').matches || window.__lenis) return;
  const { default: Lenis } = await import('lenis');
  const lenis = new Lenis({ lerp: 0.1, smoothWheel: true, wheelMultiplier: 1, anchors: { offset: -84 } });
  window.__lenis = lenis;
  const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
  requestAnimationFrame(raf);
}
