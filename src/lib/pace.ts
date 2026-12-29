// Decides when to draw and how finely, so motion stays even. An uneven rhythm looks worse than a slower steady one.

/** How sharp the street is drawn, best first. Copy is not affected. */
const LEVELS = [1, 0.85, 0.72];

export const createPace = (o: { /** Graphics chip time for a recent frame in ms, or 0 if the browser won't say. */ load: () => number; quality: (q: number) => void }) => {
  let last = 0, drawn = 0, stride = 1, skip = 0, beat = 1000 / 60, level = 0, quietSince = 0, easy = 0, hard = 0, need = 6, raised = 0, wait = 0, count = 0, late = 0;
  const gaps: number[] = [];
  const set = (l: number) => { level = l; o.quality(LEVELS[l]); wait = 36; easy = hard = 0; };

  /** Every so often: is there room to spare, or not enough? */
  const review = () => {
    const room = beat * stride, load = o.load(), missed = late / count; count = late = 0;
    const strained = missed > 0.2 || load > room * 0.8, calm = missed < 0.05;
    // Next step up: a finer picture, or every refresh again. Only if the chip should manage it with some to spare.
    const relaxed = calm && (level > 0 ? load * 1.35 < room * 0.7 : stride === 2 && load < beat * 0.65);
    hard = strained ? hard + 1 : 0; easy = relaxed ? easy + 1 : 0;
    if (hard >= 2 || load > room * 1.3) {
      if (last - raised < 9000) need = Math.min(60, need * 2); // that was too soon, so be more patient next time
      if (level < LEVELS.length - 1) set(level + 1);
      else if (stride === 1 && beat < 12) { stride = 2; set(0); } // sharp at a steady half rate beats soft and shaky
    } else if (easy >= need) { raised = last; if (level > 0) set(level - 1); else { stride = 1; set(0); } }
  };

  return {
    /** Call on every screen refresh. Gives the seconds since the last drawn frame, or 0 to skip this one. */
    tick: (now: number, moving: boolean) => {
      const gap = now - last; last = now; if (gap <= 0) return 0;
      if (gap > 3 && gap < 60) { gaps.push(gap); if (gaps.length === 90) { gaps.sort((a, b) => a - b); beat = gaps[9]; gaps.length = 0; } }
      if (moving) quietSince = now;
      // Rain and traffic don't need more than 60 a second when nothing else moves.
      const every = beat < 12 && now - quietSince > 700 ? 2 : stride;
      if (++skip < every && gap < beat * 1.5) return 0;
      skip = 0; const dt = now - drawn; drawn = now;
      if (wait > 0) wait--; else if (every === stride && dt < 250) { count++; if (dt > beat * stride * 1.5) late++; if (count >= 30) review(); }
      return Math.min(0.05, dt / 1000);
    },
    get state() { return { beat, stride, level }; },
  };
};
