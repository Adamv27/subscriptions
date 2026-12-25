// The speech-bubble shape behind a day's payments, and the spring that grows it out of the date.

export const PIN = 17;    // radius of the black circle around the date
export const COLLAR = 24; // radius of the white around that circle
const CORNER = 22;
const FILLET = 14;        // the inside curve where the card runs into the collar
const ROUND = 0.5523;     // how far a Bézier's handles reach to draw a quarter circle

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

/**
 * The outline as an SVG path. The card fills 0,0 to width,height and the date is centered on x,y below it.
 * `grown` runs from 0, a circle hidden behind the date, to 1, the whole bubble. It may overshoot a little.
 * Every value gives the same list of commands, so browsers can animate from one outline to another.
 * `flip` puts the card below the date, and `pad` shifts everything to leave room for the overshoot.
 */
export function bubblePath({ x, y, width, height, flip, pad }, grown) {
  const collar = mix(PIN, COLLAR, clamp(grown, 0, 1));
  const left = mix(x - collar, 0, grown);
  const right = mix(x + collar, width, grown);
  const top = mix(y - collar, 0, grown);
  const base = mix(y, height, grown);
  const round = mix(collar, CORNER, clamp(grown, 0, 1));

  // By the first and last columns the card's edge meets the collar, so there's no room for curves there.
  const curves = (room) => ({
    corner: clamp(room * 0.6, 0, Math.min(CORNER, Math.max(0, base - top - round))),
    fillet: clamp(room * 0.4, 0, Math.min(FILLET, Math.max(0, y - base))),
  });
  const l = curves(x - collar - left);
  const r = curves(right - x - collar);

  const total = y + COLLAR;
  const point = (px, py) => `${(px + pad).toFixed(2)} ${((flip ? total - py : py) + pad).toFixed(2)}`;
  let at;
  const line = (px, py) => { at = [px, py]; return `L${point(px, py)}`; };
  const curve = (cx, cy, px, py) => { // from here, around the corner at cx,cy, to px,py
    const [fx, fy] = at;
    at = [px, py];
    return `C${point(mix(fx, cx, ROUND), mix(fy, cy, ROUND))} ${point(mix(px, cx, ROUND), mix(py, cy, ROUND))} ${point(px, py)}`;
  };

  return [
    `M${point(left + round, top)}`,
    line(right - round, top),
    curve(right, top, right, top + round),
    line(right, base - r.corner),
    curve(right, base, right - r.corner, base),
    line(x + collar + r.fillet, base),
    curve(x + collar, base, x + collar, base + r.fillet),
    line(x + collar, y),
    curve(x + collar, y + collar, x, y + collar),
    curve(x - collar, y + collar, x - collar, y),
    line(x - collar, base + l.fillet),
    curve(x - collar, base, x - collar - l.fillet, base),
    line(left + l.corner, base),
    curve(left, base, left, base - l.corner),
    line(left, top + round),
    curve(left, top, left + round, top),
    'Z',
  ].join('');
}

export const GROW_MS = 560;
export const SHRINK_MS = 240;

/** How grown the bubble is `ms` after opening: a spring that settles with a slight overshoot. */
export function spring(ms) {
  if (ms >= GROW_MS) return 1;
  const damping = 0.76;
  const speed = 15;
  const t = ms / 1000;
  const swing = speed * Math.sqrt(1 - damping ** 2);
  return 1 - Math.exp(-damping * speed * t) * (Math.cos(swing * t) + ((damping * speed) / swing) * Math.sin(swing * t));
}

/** The way back, from however far it had grown. */
export const shrink = (from) => (ms) => {
  const t = clamp(ms / SHRINK_MS, 0, 1);
  return from * (1 - t * t * (3 - 2 * t));
};

/** Samples `progress` over `duration` into evenly spaced keyframes, about one per screen refresh. */
export function keyframes(duration, progress, frame) {
  const steps = Math.ceil(duration / 16);
  return Array.from({ length: steps + 1 }, (_, i) => frame(progress((i / steps) * duration)));
}
