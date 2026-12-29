// Copy that lifts off its roof and comes to the middle of the screen while the mouse is on it.
import { gsap } from 'gsap';

export type Point = [number, number];
/** Where one piece of copy is on screen: at home on the roof, and when lifted. */
export type Spots = { home: Point[]; centre: Point[] };

const side = (a: Point, b: Point, p: Point) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
/** Is p inside this convex shape? */
const inside = (shape: Point[], p: Point) => {
  let left = false, right = false;
  shape.forEach((a, i) => { const k = side(a, shape[(i + 1) % shape.length], p); if (k > 0) left = true; if (k < 0) right = true; });
  return shape.length > 2 && !(left && right);
};
/** The tightest convex shape around some points. */
const wrap = (points: Point[]) => {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Point[]) => { const out: Point[] = []; for (const q of list) { while (out.length > 1 && side(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop(); out.push(q); } out.pop(); return out; };
  return [...half(p), ...half(p.reverse())];
};

const INTENT = 90, CROSSING = 280, GRACE = 110, GLIDE = 950; // milliseconds: to open, to swap while on the way to another, to close, for the street to stop after a scroll

export const createLift = (o: { count: number; calm: boolean; allowed: () => boolean; spots: (i: number) => Spots | null; sign: (i: number) => HTMLElement; changed: (open: number) => void }) => {
  /** k: 0 on the roof, 1 in the middle. fade: used in place of flight when motion is reduced. */
  const state = Array.from({ length: o.count }, () => ({ k: 0, fade: 1 })), focus = { k: 0 }, tilt = { x: 0, y: 0 };
  let open = -1, mouse: Point | null = null, wanted = -1, opening = 0, closing = 0, scrolled = -1e9, quiet = 0, later = 0, y = scrollY, stale = false;

  const move = (i: number, k: number) => {
    const s = state[i]; gsap.killTweensOf(s);
    if (o.calm) gsap.timeline().to(s, { fade: 0, duration: 0.12 }).set(s, { k }).to(s, { fade: 1, duration: 0.2 });
    else gsap.to(s, k ? { k: 1, duration: 0.85, ease: 'back.out(1.1)' } : { k: 0, duration: 0.5, ease: 'power2.inOut' });
  };
  /** A lifted panel leans a little towards the mouse. */
  const lean = (x: number, y: number) => { if (!o.calm) gsap.to(tilt, { x, y, duration: 0.8, ease: 'power3.out', overwrite: true }); };
  const show = (i: number) => {
    clearTimeout(opening); clearTimeout(closing); opening = closing = 0; wanted = -1;
    if (i === open) return;
    if (open >= 0) move(open, 0);
    open = i; if (i >= 0) move(i, 1); else lean(0, 0);
    gsap.to(focus, { k: i >= 0 ? 1 : 0, duration: i >= 0 ? 0.6 : 0.45, ease: 'power2.out', overwrite: true });
    o.changed(i);
  };
  const typing = () => open >= 0 && document.activeElement instanceof HTMLInputElement && o.sign(open).contains(document.activeElement);

  const judge = (over: Element | null) => {
    if (!mouse || !o.allowed()) return;
    const menu = !!over?.closest('header');
    if (open >= 0) {
      const s = o.spots(open);
      if (s && !menu && inside(s.centre, mouse)) { clearTimeout(opening); clearTimeout(closing); opening = closing = 0; wanted = -1; return; }
    }
    let hit = -1;
    if (!menu) for (let i = 0; i < o.count && hit < 0; i++) { const s = o.spots(i); if (s && inside(s.home, mouse)) hit = i; }
    const path = open >= 0 && !menu && inside(wrap(Object.values(o.spots(open) ?? { home: [], centre: [] }).flat()), mouse);
    if (hit >= 0 && hit !== open) {
      if (wanted !== hit) { clearTimeout(opening); wanted = hit; opening = window.setTimeout(() => show(hit), path ? CROSSING : INTENT); }
    } else { clearTimeout(opening); opening = 0; wanted = -1; }
    if (path || hit === open) { clearTimeout(closing); closing = 0; } else if (open >= 0 && !closing && !typing()) closing = window.setTimeout(() => show(-1), GRACE);
  };

  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    // Browsers also report a move when the page scrolls under a still mouse. That doesn't count.
    if (mouse && mouse[0] === e.clientX && mouse[1] === e.clientY) return;
    const far = !mouse || Math.hypot(mouse[0] - e.clientX, mouse[1] - e.clientY) > 1; stale &&= !far;
    mouse = [e.clientX, e.clientY];
    if (stale) return;
    // The street glides on after a scroll. Look again once it has stopped, in case a sign ended up under a mouse that moved meanwhile.
    const since = performance.now() - scrolled, target = e.target as Element; clearTimeout(later);
    if (since < GLIDE) later = window.setTimeout(() => judge(target), GLIDE - since);
    if (since < 160) return;
    if (open >= 0) lean(Math.max(-1, Math.min(1, (e.clientX / innerWidth - 0.5) * 2.6)) * 0.085, Math.max(-1, Math.min(1, (e.clientY / innerHeight - 0.52) * 2.6)) * 0.07);
    judge(target);
  };
  const onScroll = () => {
    if (Math.abs(scrollY - y) < 2) return;
    y = scrollY; if (performance.now() < quiet) return;
    scrolled = performance.now(); stale = true; clearTimeout(opening); clearTimeout(later); opening = 0; wanted = -1; show(-1);
  };
  const onLeave = () => { clearTimeout(later); if (!typing()) show(-1); mouse = null; };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && open >= 0) { (document.activeElement as HTMLElement | null)?.blur(); show(-1); } };
  const onPress = (e: PointerEvent) => {
    const s = open >= 0 && !o.sign(open).contains(e.target as Node) && o.spots(open), p: Point = [e.clientX, e.clientY];
    if (s && !inside(s.home, p) && !inside(s.centre, p)) show(-1);
  };
  const find = (n: EventTarget | null) => { for (let i = 0; i < o.count; i++) if (n instanceof Node && n !== o.sign(i) && o.sign(i).contains(n)) return i; return -1; };
  const onFocus = (e: FocusEvent) => { const i = find(e.target); if (i < 0 || i === open || !o.allowed() || !(e.target as Element).matches(':focus-visible')) return; quiet = performance.now() + 900; show(i); };
  const onBlur = (e: FocusEvent) => { const i = find(e.target); if (i < 0 || i !== open || find(e.relatedTarget) === i) return; const s = o.spots(i); if (!mouse || !s || !inside(s.centre, mouse)) show(-1); };

  addEventListener('pointermove', onMove, { passive: true }); addEventListener('scroll', onScroll, { passive: true }); addEventListener('keydown', onKey); addEventListener('pointerdown', onPress);
  document.documentElement.addEventListener('pointerleave', onLeave); addEventListener('focusin', onFocus); addEventListener('focusout', onBlur);
  return {
    state, focus, tilt, close: () => show(-1),
    stop: () => {
      show(-1); clearTimeout(later); removeEventListener('pointermove', onMove); removeEventListener('scroll', onScroll); removeEventListener('keydown', onKey); removeEventListener('pointerdown', onPress);
      document.documentElement.removeEventListener('pointerleave', onLeave); removeEventListener('focusin', onFocus); removeEventListener('focusout', onBlur);
    },
  };
};
