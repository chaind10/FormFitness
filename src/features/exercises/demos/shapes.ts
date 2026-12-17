/** Drawing primitives for the exercise figure and its equipment. Paths are SVG path data strings. */
import { add, along, pt, scale, sub, type Vec } from '@/features/exercises/demos/geometry';
import type { Paint, Shape } from '@/features/exercises/demos/types';

type PathExtras = Partial<Omit<Extract<Shape, { kind: 'path' }>, 'kind' | 'd' | 'fill'>>;
type CircleExtras = Partial<Omit<Extract<Shape, { kind: 'circle' }>, 'kind' | 'cx' | 'cy' | 'r' | 'fill'>>;

export function round(n: number): number {
  const r = Math.round(n * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
}

export const path = (d: string, fill: Paint | null, extra: PathExtras = {}): Shape => ({ kind: 'path', d, fill, ...extra });

export const circle = (c: Vec, r: number, fill: Paint | null, extra: CircleExtras = {}): Shape => ({
  kind: 'circle',
  cx: round(c[0]),
  cy: round(c[1]),
  r: round(r),
  fill,
  ...extra,
});

/** A straight stroke. */
export const line = (a: Vec, b: Vec, stroke: Paint, width: number): Shape => path(`M${pt(a)} L${pt(b)}`, null, { stroke, width });

/** A rounded segment that tapers from radius `ra` at `a` to `rb` at `b` (limbs, pads, bars). */
export function capsule(a: Vec, b: Vec, ra: number, rb: number): string {
  const v = sub(b, a);
  const len = Math.hypot(v[0], v[1]);
  if (len < 1e-6) return circlePath(a, Math.max(ra, rb));
  const u = scale(v, 1 / len);
  const n: Vec = [-u[1], u[0]];
  // Outer tangent of the two end circles, so tapered segments have straight, smooth sides.
  const s = Math.max(-0.95, Math.min(0.95, (ra - rb) / len));
  const c = Math.sqrt(1 - s * s);
  const m1 = add(scale(n, c), scale(u, s));
  const m2 = add(scale(n, -c), scale(u, s));
  const a1 = add(a, scale(m1, ra));
  const b1 = add(b, scale(m1, rb));
  const b2 = add(b, scale(m2, rb));
  const a2 = add(a, scale(m2, ra));
  const bigAtB = s < 0 ? 1 : 0;
  const bigAtA = s > 0 ? 1 : 0;
  return `M${pt(a1)} L${pt(b1)} A${round(rb)} ${round(rb)} 0 ${bigAtB} 0 ${pt(b2)} L${pt(a2)} A${round(ra)} ${round(ra)} 0 ${bigAtA} 0 ${pt(a1)} Z`;
}

export function circlePath(c: Vec, r: number): string {
  const rr = round(r);
  return `M${pt([c[0] - r, c[1]])} A${rr} ${rr} 0 1 0 ${pt([c[0] + r, c[1]])} A${rr} ${rr} 0 1 0 ${pt([c[0] - r, c[1]])} Z`;
}

/** An ellipse whose long axis points along `angle` (degrees clockwise from up). */
export function ellipse(center: Vec, angle: number, rAlong: number, rAcross: number): string {
  const p1 = along(center, angle, rAlong);
  const p2 = along(center, angle, -rAlong);
  const rot = round(angle - 90);
  const ra = round(rAlong);
  const rc = round(rAcross);
  return `M${pt(p1)} A${ra} ${rc} ${rot} 1 1 ${pt(p2)} A${ra} ${rc} ${rot} 1 1 ${pt(p1)} Z`;
}

/** A closed, smooth outline through the points (Catmull-Rom spline). */
export function smoothClosed(points: readonly Vec[]): string {
  const n = points.length;
  const at = (i: number): Vec => points[((i % n) + n) % n]!;
  let d = `M${pt(at(0))}`;
  for (let i = 0; i < n; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1 = add(p1, scale(sub(p2, p0), 1 / 6));
    const c2 = sub(p2, scale(sub(p3, p1), 1 / 6));
    d += ` C${pt(c1)} ${pt(c2)} ${pt(p2)}`;
  }
  return `${d} Z`;
}

/** An axis-aligned rectangle with rounded corners. */
export function roundedRect(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  const R = round(rr);
  return [
    `M${pt([x + rr, y])}`,
    `L${pt([x + w - rr, y])}`,
    `A${R} ${R} 0 0 1 ${pt([x + w, y + rr])}`,
    `L${pt([x + w, y + h - rr])}`,
    `A${R} ${R} 0 0 1 ${pt([x + w - rr, y + h])}`,
    `L${pt([x + rr, y + h])}`,
    `A${R} ${R} 0 0 1 ${pt([x, y + h - rr])}`,
    `L${pt([x, y + rr])}`,
    `A${R} ${R} 0 0 1 ${pt([x + rr, y])}`,
    'Z',
  ].join(' ');
}

/** A closed polygon. */
export function polygon(points: readonly Vec[]): string {
  return `${points.map((p, i) => `${i === 0 ? 'M' : 'L'}${pt(p)}`).join(' ')} Z`;
}
