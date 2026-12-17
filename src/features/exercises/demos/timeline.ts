/**
 * Plays a demo's keyframes over time. Strength movements go start → end → start with an eased
 * tempo and a short pause at each end; cyclic movements (running, rowing) loop smoothly.
 */
import type { ExerciseDemo, Keyframe, LimbSpec } from '@/features/exercises/demos/types';

/** Seconds for one full loop of the demo. */
export function loopDuration(demo: Pick<ExerciseDemo, 'keyframes' | 'timing'>): number {
  const steps = demo.keyframes.length - 1;
  const { kind, step, hold = 0 } = demo.timing;
  return kind === 'pingpong' ? 2 * steps * step + 2 * hold : demo.keyframes.length * step;
}

export const easeInOut = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Combines matching keyframe values (numbers, arrays, objects) number by number. */
function combine(values: readonly unknown[], fn: (nums: readonly number[]) => number): unknown {
  const first = values.find((v) => v !== undefined);
  if (typeof first === 'number') {
    return fn(values.map((v) => (typeof v === 'number' ? v : first)));
  }
  if (Array.isArray(first)) {
    return first.map((_, i) => combine(values.map((v) => (Array.isArray(v) ? v[i] : undefined)), fn));
  }
  if (first && typeof first === 'object') {
    const keys = new Set(values.flatMap((v) => (v && typeof v === 'object' ? Object.keys(v) : [])));
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      out[key] = combine(
        values.map((v) => (v && typeof v === 'object' ? (v as Record<string, unknown>)[key] : undefined)),
        fn,
      );
    }
    return out;
  }
  return first;
}

/** Fills the defaults that interpolation needs on both sides (the head follows the torso). */
function normalize(k: Keyframe): Keyframe {
  return { ...k, head: k.head ?? k.torso, torsoScale: k.torsoScale ?? 1, neck: k.neck ?? 1 };
}

/** `x` moved by whole turns to within half a turn of `ref`, so blending takes the short way round. */
export function nearestTurn(ref: number, x: number): number {
  if (!Number.isFinite(ref) || !Number.isFinite(x)) return x;
  return ref + ((((x - ref) % 360) + 540) % 360) - 180;
}

function nearLimb(ref: LimbSpec, limb: LimbSpec): LimbSpec {
  return 'a' in ref && 'a' in limb ? { ...limb, a: nearestTurn(ref.a, limb.a), b: nearestTurn(ref.b, limb.b) } : limb;
}

function nearPair(ref: readonly [number, number] | undefined, pair: readonly [number, number] | undefined) {
  return ref && pair ? ([nearestTurn(ref[0], pair[0]), nearestTurn(ref[1], pair[1])] as const) : pair;
}

/**
 * Every angle of `k` (torso, head, limbs, feet, hands) moved to within half a turn of the same angle
 * in `ref`. Arms that circle (swimming) and angles written as 400 or -40 then blend the short way.
 */
function nearAngles(ref: Keyframe, k: Keyframe): Keyframe {
  const feet = nearPair(ref.feet, k.feet);
  const hands = nearPair(ref.hands, k.hands);
  return {
    ...k,
    torso: nearestTurn(ref.torso, k.torso),
    head: nearestTurn(ref.head ?? ref.torso, k.head ?? k.torso),
    legs: [nearLimb(ref.legs[0], k.legs[0]), nearLimb(ref.legs[1], k.legs[1])],
    arms: [nearLimb(ref.arms[0], k.arms[0]), nearLimb(ref.arms[1], k.arms[1])],
    ...(feet ? { feet } : {}),
    ...(hands ? { hands } : {}),
  };
}

/** Linear blend of two keyframes. */
export function mixKeyframes(a: Keyframe, b: Keyframe, t: number): Keyframe {
  const from = normalize(a);
  return combine([from, nearAngles(from, normalize(b))], ([x = 0, y = 0]) => x + (y - x) * t) as Keyframe;
}

/** Catmull-Rom blend through four consecutive keyframes, between the middle two. */
function splineKeyframes(p0: Keyframe, p1: Keyframe, p2: Keyframe, p3: Keyframe, t: number): Keyframe {
  const t2 = t * t;
  const t3 = t2 * t;
  const k1 = normalize(p1);
  const k2 = nearAngles(k1, normalize(p2));
  const k3 = nearAngles(k2, normalize(p3));
  const k0 = nearAngles(k1, normalize(p0));
  return combine([k0, k1, k2, k3], ([a = 0, b = 0, c = 0, d = 0]) => {
    return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  }) as Keyframe;
}

export interface Sample {
  readonly keyframe: Keyframe;
  /** Position in the loop, 0–1. */
  readonly phase: number;
}

/** The pose `time` seconds into the loop. Negative and very large times wrap around. */
export function sampleDemo(demo: Pick<ExerciseDemo, 'keyframes' | 'timing'>, time: number): Sample {
  const ks = demo.keyframes;
  const total = loopDuration(demo);
  const at = (i: number): Keyframe => ks[((i % ks.length) + ks.length) % ks.length]!;
  if (ks.length < 2 || !(total > 0) || !Number.isFinite(time)) return { keyframe: normalize(at(0)), phase: 0 };
  const t = ((time % total) + total) % total;
  const phase = t / total;
  const { step } = demo.timing;

  if (demo.timing.kind === 'cycle') {
    const pos = t / step;
    const i = Math.floor(pos);
    return { keyframe: splineKeyframes(at(i - 1), at(i), at(i + 1), at(i + 2), pos - i), phase };
  }

  const hold = demo.timing.hold ?? 0;
  const last = ks.length - 1;
  const travel = last * step;
  let pos: number;
  if (t < hold) pos = 0;
  else if (t < hold + travel) pos = (t - hold) / step;
  else if (t < 2 * hold + travel) pos = last;
  else pos = last - (t - 2 * hold - travel) / step;
  const i = Math.min(Math.floor(pos), last - 1);
  return { keyframe: mixKeyframes(at(i), at(i + 1), easeInOut(Math.min(Math.max(pos - i, 0), 1))), phase };
}
