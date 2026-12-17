/**
 * Vector maths for the exercise figure.
 *
 * Screen coordinates: x grows to the right, y grows downward. Angles are in degrees, measured
 * clockwise from straight up: 0 is up, 90 is forward (+x, the way side-view figures face), 180 is
 * down and 270 is backward. Authoring poses in these terms reads like a coach describing them
 * ("torso 45° forward", "shins vertical").
 */
export type Vec = readonly [number, number];

const DEG = Math.PI / 180;

export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]];
export const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k];
export const length = (a: Vec): number => Math.hypot(a[0], a[1]);
export const distance = (a: Vec, b: Vec): number => length(sub(a, b));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const lerpVec = (a: Vec, b: Vec, t: number): Vec => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
export const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

/** Unit vector pointing at `angle`. */
export function dir(angle: number): Vec {
  const r = angle * DEG;
  return [Math.sin(r), -Math.cos(r)];
}

/** The angle a vector points at, in (-180, 180]. A zero vector points down. */
export function angleOf(v: Vec): number {
  if (Math.abs(v[0]) < 1e-9 && Math.abs(v[1]) < 1e-9) return 180;
  return Math.atan2(v[0], -v[1]) / DEG;
}

/** The point `distance` away from `from`, in the direction of `angle`. */
export function along(from: Vec, angle: number, dist: number): Vec {
  return add(from, scale(dir(angle), dist));
}

/** Point at `t` along `a`→`b`, pushed `offset` to the side `normalAngle` points at. */
export function frameAt(a: Vec, b: Vec, t: number, offset: number, normalAngle: number): Vec {
  return add(lerpVec(a, b, t), scale(dir(normalAngle), offset));
}

/**
 * Two-bone inverse kinematics (hip–knee–ankle, shoulder–elbow–wrist). Both bones keep their
 * length; when the target is out of reach the limb straightens toward it.
 *
 * `bend` picks the side of the root→target line the middle joint lands on: +1 is clockwise on
 * screen, -1 counterclockwise. For a figure facing right, knees bend forward with -1.
 */
export function solveTwoBone(root: Vec, target: Vec, upper: number, lower: number, bend: 1 | -1): { mid: Vec; end: Vec } {
  const toTarget = sub(target, root);
  const base = angleOf(toTarget);
  const reach = clamp(length(toTarget), Math.abs(upper - lower) + 1e-3, upper + lower - 1e-3);
  const cos = (upper * upper + reach * reach - lower * lower) / (2 * upper * reach);
  const spread = Math.acos(clamp(cos, -1, 1)) / DEG;
  const mid = along(root, base + bend * spread, upper);
  const end = along(root, base, reach);
  return { mid, end };
}

/** Rounds for compact SVG path data without visible loss. */
export function fmt(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Object.is(r, -0) ? '0' : String(r);
}

export const pt = (p: Vec): string => `${fmt(p[0])} ${fmt(p[1])}`;
