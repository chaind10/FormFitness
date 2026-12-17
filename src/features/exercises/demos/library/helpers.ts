/** Shorthands for authoring demo keyframes. Side-view figures face right (+x). */
import { ANKLE_Y, BONES, FLOOR_Y, FRONT_HIP_Y, STAND_HIP_Y } from '@/features/exercises/demos/figure';
import { along, angleOf, sub, type Vec } from '@/features/exercises/demos/geometry';
import type { DemoContext, DemoTiming, Keyframe, Limb, LimbSpec } from '@/features/exercises/demos/types';

export { ANKLE_Y, FLOOR_Y, FRONT_HIP_Y, STAND_HIP_Y };

/** Knees bend forward (toward +x) for a side-view figure facing right. */
export const KNEE = -1 as const;
/** Elbows bend downward or toward the feet for pressing arms; see each demo. */
export const ELBOW_DOWN = 1 as const;
export const ELBOW_BACK = -1 as const;

type Extra = { readonly fa?: number; readonly fb?: number };

/** Both legs reach the same floor point; the far foot sits a little behind. */
export function legsTo(ankle: Vec, bend: 1 | -1 = KNEE, farShift = -3): readonly [LimbSpec, LimbSpec] {
  return [
    { to: ankle, bend },
    { to: [ankle[0] + farShift, ankle[1]], bend },
  ];
}

/** Each leg to its own point (split stances, steps). */
export function legsAt(near: Vec, far: Vec, bend: 1 | -1 = KNEE): readonly [LimbSpec, LimbSpec] {
  return [
    { to: near, bend },
    { to: far, bend },
  ];
}

/** Both legs by angle (upper, lower). */
export function legsAngles(a: number, b: number, far?: readonly [number, number]): readonly [LimbSpec, LimbSpec] {
  return [{ a, b }, far ? { a: far[0], b: far[1] } : { a, b }];
}

/** Both hands reach the same point (a bar). */
export function armsTo(hand: Vec, bend: 1 | -1, extra: Extra = {}): readonly [LimbSpec, LimbSpec] {
  return [
    { to: hand, bend, ...extra },
    { to: hand, bend, ...extra },
  ];
}

/** Each hand to its own point. */
export function armsAt(near: Vec, far: Vec, bend: 1 | -1, extra: Extra = {}): readonly [LimbSpec, LimbSpec] {
  return [
    { to: near, bend, ...extra },
    { to: far, bend, ...extra },
  ];
}

/** Both arms by angle (upper arm, forearm). */
export function armsAngles(a: number, b: number, extra: Extra = {}, far?: readonly [number, number]): readonly [LimbSpec, LimbSpec] {
  return [{ a, b, ...extra }, far ? { a: far[0], b: far[1], ...extra } : { a, b, ...extra }];
}

/** Front and back views: mirror an angle for the screen-right limb. */
export const mirror = (angle: number): number => 360 - angle;

/** Front and back views: limbs on both sides by angle, mirrored. */
export function bothSides(a: number, b: number, extra: Extra = {}): readonly [LimbSpec, LimbSpec] {
  return [
    { a, b, ...extra },
    { a: mirror(a), b: mirror(b), ...extra },
  ];
}

/** Strength tempo: about a second each way with a short pause at each end. */
export function pingpong(step = 1.1, hold = 0.35): DemoTiming {
  return { kind: 'pingpong', step, hold };
}

/** Continuous movement through the keyframes in order. */
export function cycle(step: number): DemoTiming {
  return { kind: 'cycle', step };
}

/** Standing-tall hip position over an ankle at `ankleX`. */
export function standHip(ankleX: number, forward = 3): Vec {
  return [ankleX + forward, STAND_HIP_Y];
}

export const floorAnkle = (x: number): Vec => [x, ANKLE_Y];
export { FLOOR_Y as FLOOR };

/** Side view: the shoulder joint for a hip position and torso angle. */
export const shoulderOf = (hip: Vec, torso: number): Vec => along(hip, torso, BONES.torso);

/** Side view: the hip position that puts the shoulder joint at `shoulder`. */
export const hipBelow = (shoulder: Vec, torso: number): Vec => along(shoulder, torso + 180, BONES.torso);

/** Side view: the centre of the head for a shoulder position and head angle. */
export const headOf = (shoulder: Vec, head: number): Vec => along(shoulder, head, BONES.neck + BONES.headOffset);

/** A point moved by (dx, dy). */
export const at = (p: Vec, dx: number, dy: number): Vec => [p[0] + dx, p[1] + dy];

/** The middle of the fist, where equipment is held. */
export function grip(limb: Limb): Vec {
  return along(limb.end, angleOf(sub(limb.tip, limb.end)), 3);
}

/** Direction of the forearm, elbow to wrist. */
export function forearmAngle(limb: Limb): number {
  return angleOf(sub(limb.end, limb.mid));
}

/** The near and far hands of a solved pose. */
export const hands = ({ joints }: DemoContext): readonly [Limb, Limb] => joints.arms;

/** Swaps the near and far limbs of a keyframe (the other half of a walking or running stride). */
export function otherSide(k: Keyframe, dx = 0): Keyframe {
  const swap = <T>(pair: readonly [T, T]): readonly [T, T] => [pair[1], pair[0]];
  return {
    ...k,
    hip: [k.hip[0] + dx, k.hip[1]],
    legs: swap(k.legs),
    arms: swap(k.arms),
    ...(k.feet ? { feet: swap(k.feet) } : {}),
    ...(k.hands ? { hands: swap(k.hands) } : {}),
  };
}
