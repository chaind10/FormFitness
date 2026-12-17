/**
 * The demonstration figure: an athletic body drawn from simple shapes.
 *
 * `solvePose` turns a keyframe into joint positions (every bone keeps its length in every frame),
 * and `drawFigure` turns joints into shapes, with the worked muscles filled in the accent colour.
 * Both are pure, so the same code draws the app's animation, the still images, and the review
 * sheet a coach signs off (see docs/EXERCISE_MEDIA.md).
 */
import { add, along, angleOf, dir, frameAt, scale, solveTwoBone, sub, type Vec } from '@/features/exercises/demos/geometry';
import { capsule, ellipse, path, round, smoothClosed } from '@/features/exercises/demos/shapes';
import type { DemoView, Joints, Keyframe, Limb, LimbSpec, Paint, Shape } from '@/features/exercises/demos/types';
import type { Muscle } from '@/features/exercises/types';

/** Bone lengths and body sizes, in view units. A standing figure is about 155 units tall. */
export const BONES = {
  shin: 38,
  thigh: 38,
  torso: 45,
  neck: 8,
  headOffset: 10,
  headRadius: 9.5,
  upperArm: 28,
  forearm: 24,
  hand: 7,
  foot: 17,
  heel: 5,
  /** Ankle joint height above the floor when the foot is flat (side view). */
  ankleHeight: 6,
  /** Front and back views: half the distance between the shoulder joints and between the hips. */
  shoulderHalf: 17,
  hipHalf: 8.5,
} as const;

/** The floor line every standing demo uses. */
export const FLOOR_Y = 184;
/** Ankle height for a flat foot on the floor, side view. */
export const ANKLE_Y = FLOOR_Y - BONES.ankleHeight;
/** Hip height of a figure standing tall. */
export const STAND_HIP_Y = ANKLE_Y - BONES.shin - BONES.thigh + 0.5;
/** Front and back views: hip height of a figure standing tall (the foot is drawn below the ankle). */
export const FRONT_HIP_Y = FLOOR_Y - 9 - BONES.shin - BONES.thigh;

/** Far limbs sit slightly behind the near ones in side view, so both read. */
const FAR_ARM_SHIFT: Vec = [-3, -1.5];
const FAR_LEG_SHIFT: Vec = [-3, 0];

export interface MuscleSet {
  readonly primary: ReadonlySet<Muscle>;
  readonly secondary: ReadonlySet<Muscle>;
}

function limbAngles(root: Vec, spec: LimbSpec, upperBone: number, lowerBone: number): { mid: Vec; end: Vec } {
  const upper = upperBone * clampScale(spec.fa);
  const lower = lowerBone * clampScale(spec.fb);
  if ('to' in spec) return solveTwoBone(root, spec.to, upper, lower, spec.bend);
  const mid = along(root, spec.a, upper);
  return { mid, end: along(mid, spec.b, lower) };
}

function clampScale(f: number | undefined): number {
  return f === undefined || !Number.isFinite(f) ? 1 : Math.min(Math.max(f, 0.2), 1);
}

/** Joint positions for a keyframe. */
export function solvePose(k: Keyframe, view: DemoView): Joints {
  const torsoScale = k.torsoScale ?? 1;
  const side = view === 'side';
  const shoulder = along(k.hip, k.torso, BONES.torso * torsoScale);
  const headAngle = k.head ?? k.torso;
  // Front and back views: the head leans with the torso, so it shortens with it.
  const headScale = side ? 1 : torsoScale;
  const neckScale = k.neck === undefined || !Number.isFinite(k.neck) ? 1 : Math.min(Math.max(k.neck, 0.2), 1.5);
  const neckTop = along(shoulder, headAngle, BONES.neck * headScale * neckScale);
  const head = along(neckTop, headAngle, BONES.headOffset * headScale);
  const lateral = dir(k.torso + 90);

  const legRoot = (i: 0 | 1): Vec =>
    side ? (i === 0 ? k.hip : add(k.hip, FAR_LEG_SHIFT)) : add(k.hip, scale(lateral, (i === 0 ? -1 : 1) * BONES.hipHalf));
  const armRoot = (i: 0 | 1): Vec => {
    if (side) return i === 0 ? shoulder : add(shoulder, FAR_ARM_SHIFT);
    const below = along(shoulder, k.torso + 180, 3 * torsoScale);
    return add(below, scale(lateral, (i === 0 ? -1 : 1) * BONES.shoulderHalf));
  };

  const leg = (i: 0 | 1): Limb => {
    const root = legRoot(i);
    const { mid, end } = limbAngles(root, k.legs[i], BONES.thigh, BONES.shin);
    const footAngle = k.feet?.[i] ?? (side ? 90 : 180);
    const tip = along(end, footAngle, side ? BONES.foot : 6);
    return { root, mid, end, tip };
  };
  const arm = (i: 0 | 1): Limb => {
    const root = armRoot(i);
    const { mid, end } = limbAngles(root, k.arms[i], BONES.upperArm, BONES.forearm);
    const handAngle = k.hands?.[i] ?? angleOf(sub(end, mid));
    return { root, mid, end, tip: along(end, handAngle, BONES.hand) };
  };

  return {
    view,
    hip: k.hip,
    shoulder,
    neckTop,
    head,
    torsoAngle: k.torso,
    headAngle,
    torsoScale,
    legs: [leg(0), leg(1)],
    arms: [arm(0), arm(1)],
    params: k.params ?? {},
  };
}

/* ------------------------------------------------------------------ shapes ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ muscles ------------------------------------------------------------------ */

const DELTS: readonly Muscle[] = ['front_delts', 'side_delts', 'rear_delts'];

function paintFor(muscles: MuscleSet, ...ids: readonly Muscle[]): Paint {
  if (ids.some((m) => muscles.primary.has(m))) return 'primary';
  if (ids.some((m) => muscles.secondary.has(m))) return 'secondary';
  return 'bodyLine';
}

/** A point on the torso: `t` from hip (0) to shoulders (1), `o` toward the front (side view) or the right (front view). */
function torsoPoint(j: Joints, t: number, o: number): Vec {
  return add(along(j.hip, j.torsoAngle, t * 45 * j.torsoScale), scale(dir(j.torsoAngle + 90), o));
}

function torsoMuscle(j: Joints, t: number, o: number, rAlong: number, rAcross: number, paint: Paint): Shape {
  return path(ellipse(torsoPoint(j, t, o), j.torsoAngle, rAlong * Math.max(j.torsoScale, 0.45), rAcross), paint);
}

function limbMuscle(a: Vec, b: Vec, t: number, offset: number, normal: number, rAlong: number, rAcross: number, paint: Paint): Shape {
  return path(ellipse(frameAt(a, b, t, offset, normal), angleOf(sub(b, a)), rAlong, rAcross), paint);
}

/* ------------------------------------------------------------------ side view ------------------------------------------------------------------ */

/** Side-view torso outline, as (t along the spine, offset toward the chest). */
const SIDE_TORSO: readonly (readonly [number, number])[] = [
  [-0.14, 3.5],
  [0.04, 8.5],
  [0.3, 8.8],
  [0.55, 10.5],
  [0.78, 13.8],
  [0.95, 10.5],
  [1.08, 5],
  [1.1, -3.5],
  [1.02, -9.5],
  [0.84, -11.8],
  [0.62, -10.5],
  [0.4, -7.2],
  [0.18, -9.5],
  [0.0, -12.4],
  [-0.15, -8.2],
  [-0.17, -2],
];

function sideLeg(leg: Limb, paint: Paint, muscles: MuscleSet | null): Shape[] {
  const stroke = paint === 'body' ? ({ stroke: 'gap', width: 1.4 } as const) : {};
  const footAngle = angleOf(sub(leg.tip, leg.end));
  const heel = along(leg.end, footAngle + 180, BONES.heel);
  const sole = dir(footAngle + 90);
  const footA = add(heel, scale(sole, 2.4));
  const footB = add(leg.tip, scale(sole, 2.4));
  const thighAngle = angleOf(sub(leg.mid, leg.root));
  const shinAngle = angleOf(sub(leg.end, leg.mid));
  const shapes: Shape[] = [
    path(capsule(footA, footB, 3.6, 2.6), paint, stroke),
    path(capsule(leg.mid, leg.end, 6.6, 3.8), paint, stroke),
    path(capsule(leg.root, leg.mid, 10.4, 6.2), paint, stroke),
  ];
  if (muscles) {
    shapes.push(
      limbMuscle(leg.root, leg.mid, 0.5, 3.6, thighAngle - 90, 14.5, 5, paintFor(muscles, 'quads')),
      limbMuscle(leg.root, leg.mid, 0.46, -3.6, thighAngle - 90, 13, 4.1, paintFor(muscles, 'hamstrings')),
      limbMuscle(leg.root, leg.mid, 0.22, 0.2, thighAngle - 90, 7, 3, paintFor(muscles, 'adductors')),
      limbMuscle(leg.mid, leg.end, 0.3, -2.8, shinAngle - 90, 9.5, 4, paintFor(muscles, 'calves')),
    );
  }
  return shapes;
}

function sideArm(arm: Limb, paint: Paint, muscles: MuscleSet | null): Shape[] {
  const stroke = paint === 'body' ? ({ stroke: 'gap', width: 1.4 } as const) : {};
  const upperAngle = angleOf(sub(arm.mid, arm.root));
  const foreAngle = angleOf(sub(arm.end, arm.mid));
  const fist = along(arm.end, angleOf(sub(arm.tip, arm.end)), 3);
  const shapes: Shape[] = [
    path(capsule(arm.mid, arm.end, 5.2, 3.3), paint, stroke),
    { kind: 'circle', cx: round(fist[0]), cy: round(fist[1]), r: 3.7, fill: paint, ...stroke },
    path(capsule(arm.root, arm.mid, 6.6, 5), paint, stroke),
  ];
  if (muscles) {
    shapes.push(
      limbMuscle(arm.root, arm.mid, 0.55, 2.6, upperAngle - 90, 9, 3.6, paintFor(muscles, 'biceps')),
      limbMuscle(arm.root, arm.mid, 0.45, -2.6, upperAngle - 90, 10, 3.4, paintFor(muscles, 'triceps')),
      limbMuscle(arm.mid, arm.end, 0.3, 0.4, foreAngle - 90, 7.5, 3.2, paintFor(muscles, 'forearms')),
      path(ellipse(along(arm.root, upperAngle, 3.2), upperAngle, 9, 7.4), paintFor(muscles, ...DELTS), { stroke: 'gap', width: 1.2 }),
    );
  } else {
    shapes.push(path(ellipse(along(arm.root, upperAngle, 3.2), upperAngle, 9, 7.4), paint));
  }
  return shapes;
}

function sideFigure(j: Joints, muscles: MuscleSet): FigureLayers {
  const far = [...sideLeg(j.legs[1], 'bodyFar', null), ...sideArm(j.arms[1], 'bodyFar', null)];
  const torsoOutline = SIDE_TORSO.map(([t, o]) => torsoPoint(j, t, o));
  const body: Shape[] = [
    path(smoothClosed(torsoOutline), 'body'),
    torsoMuscle(j, 0.79, 8.4, 7.8, 5, paintFor(muscles, 'chest')),
    torsoMuscle(j, 0.34, 6.2, 11, 3.2, paintFor(muscles, 'abs')),
    torsoMuscle(j, 0.36, 0.5, 9, 3.4, paintFor(muscles, 'obliques')),
    torsoMuscle(j, 0.62, -6.4, 10, 3.3, paintFor(muscles, 'lats')),
    torsoMuscle(j, 0.87, -7.2, 6.5, 3.2, paintFor(muscles, 'upper_back')),
    torsoMuscle(j, 0.33, -5, 7.5, 2.4, paintFor(muscles, 'lower_back')),
    torsoMuscle(j, 1.06, -3.6, 4.5, 2.8, paintFor(muscles, 'traps')),
    ...sideLeg(j.legs[0], 'body', muscles),
    torsoMuscle(j, -0.02, -8.2, 7, 4.4, paintFor(muscles, 'glutes')),
    torsoMuscle(j, 0.06, -1.5, 5.5, 3.6, paintFor(muscles, 'abductors')),
    path(capsule(j.shoulder, j.neckTop, 5.4, 4.6), 'body', { stroke: 'gap', width: 1.2 }),
    { kind: 'circle', cx: round(j.head[0]), cy: round(j.head[1]), r: BONES.headRadius, fill: 'body', stroke: 'gap', width: 1.2 },
  ];
  return { far, body, near: sideArm(j.arms[0], 'body', muscles) };
}

/* ------------------------------------------------------------------ front and back views ------------------------------------------------------------------ */

/** Front-view torso outline, right half, as (t along the spine, offset to the right). Mirrored for the left. */
const FRONT_TORSO_RIGHT: readonly (readonly [number, number])[] = [
  [-0.12, 9.8],
  [0.03, 12.2],
  [0.22, 10.6],
  [0.45, 12.4],
  [0.68, 16],
  [0.9, 19.5],
  [1.03, 17.5],
  [1.1, 8.5],
  [1.14, 4.8],
];

function frontLimbStroke(paint: Paint) {
  return paint === 'body' ? ({ stroke: 'gap', width: 1.2 } as const) : {};
}

function frontLeg(leg: Limb, side: -1 | 1, back: boolean, muscles: MuscleSet): Shape[] {
  const thighAngle = angleOf(sub(leg.mid, leg.root));
  const shinAngle = angleOf(sub(leg.end, leg.mid));
  const out = (angle: number) => angle - side * 90;
  const footEnd = add(leg.end, [side * 1.6, 5.5]);
  const s = frontLimbStroke('body');
  const shapes: Shape[] = [
    path(capsule(leg.end, footEnd, 3.9, 3.3), 'body', s),
    path(capsule(leg.mid, leg.end, 6.4, 3.9), 'body', s),
    path(capsule(leg.root, leg.mid, 9.6, 6.2), 'body', s),
  ];
  if (back) {
    shapes.push(
      limbMuscle(leg.root, leg.mid, 0.5, 0, out(thighAngle), 13, 5, paintFor(muscles, 'hamstrings')),
      limbMuscle(leg.mid, leg.end, 0.3, 0, out(shinAngle), 9, 4.4, paintFor(muscles, 'calves')),
      limbMuscle(leg.root, leg.mid, 0.22, -4.5, out(thighAngle), 8, 2.8, paintFor(muscles, 'adductors')),
    );
  } else {
    shapes.push(
      limbMuscle(leg.root, leg.mid, 0.52, 1, out(thighAngle), 14, 4.8, paintFor(muscles, 'quads')),
      limbMuscle(leg.root, leg.mid, 0.28, -4.4, out(thighAngle), 9, 2.8, paintFor(muscles, 'adductors')),
      limbMuscle(leg.mid, leg.end, 0.3, 2.5, out(shinAngle), 8, 2.7, paintFor(muscles, 'calves')),
    );
  }
  return shapes;
}

function frontArm(arm: Limb, side: -1 | 1, back: boolean, muscles: MuscleSet): Shape[] {
  const upperAngle = angleOf(sub(arm.mid, arm.root));
  const foreAngle = angleOf(sub(arm.end, arm.mid));
  const out = (angle: number) => angle - side * 90;
  const fist = along(arm.end, angleOf(sub(arm.tip, arm.end)), 3);
  const s = frontLimbStroke('body');
  return [
    path(capsule(arm.mid, arm.end, 5.1, 3.3), 'body', s),
    { kind: 'circle', cx: round(fist[0]), cy: round(fist[1]), r: 3.8, fill: 'body', ...s },
    path(capsule(arm.root, arm.mid, 6.5, 4.9), 'body', s),
    back
      ? limbMuscle(arm.root, arm.mid, 0.5, 0, out(upperAngle), 9.5, 3.4, paintFor(muscles, 'triceps'))
      : limbMuscle(arm.root, arm.mid, 0.55, 0, out(upperAngle), 8.5, 3.4, paintFor(muscles, 'biceps')),
    limbMuscle(arm.mid, arm.end, 0.3, 0, out(foreAngle), 7.5, 3.2, paintFor(muscles, 'forearms')),
    path(
      ellipse(along(arm.root, upperAngle, 2.6), upperAngle, 8.8, 7.6),
      back ? paintFor(muscles, 'rear_delts', 'side_delts') : paintFor(muscles, 'front_delts', 'side_delts'),
      { stroke: 'gap', width: 1.2 },
    ),
  ];
}

function frontFigure(j: Joints, back: boolean, muscles: MuscleSet): FigureLayers {
  const right = FRONT_TORSO_RIGHT.map(([t, o]) => torsoPoint(j, t, o));
  const left = [...FRONT_TORSO_RIGHT].reverse().map(([t, o]) => torsoPoint(j, t, -o));
  const outline = [...right, ...left, torsoPoint(j, -0.16, -3), torsoPoint(j, -0.16, 3)];
  const torso: Shape[] = [path(smoothClosed(outline), 'body')];
  const pair = (t: number, o: number, ra: number, rc: number, paint: Paint) => [
    torsoMuscle(j, t, -o, ra, rc, paint),
    torsoMuscle(j, t, o, ra, rc, paint),
  ];
  if (back) {
    torso.push(
      ...pair(0.62, 8.5, 12, 4.6, paintFor(muscles, 'lats')),
      ...pair(0.86, 5.5, 6.5, 4.4, paintFor(muscles, 'upper_back')),
      ...pair(0.3, 3.4, 8, 2.6, paintFor(muscles, 'lower_back')),
      torsoMuscle(j, 1.0, 0, 9, 6.5, paintFor(muscles, 'traps')),
      ...pair(-0.03, 5.8, 7, 5.6, paintFor(muscles, 'glutes')),
      ...pair(0.06, 10.6, 5, 2.6, paintFor(muscles, 'abductors')),
    );
  } else {
    torso.push(
      ...pair(0.8, 6.6, 6, 6.4, paintFor(muscles, 'chest')),
      torsoMuscle(j, 0.4, 0, 11, 4.6, paintFor(muscles, 'abs')),
      ...pair(0.38, 9, 8, 2.4, paintFor(muscles, 'obliques')),
      ...pair(0.64, 12.4, 8, 2.4, paintFor(muscles, 'lats')),
      ...pair(1.06, 7.5, 3, 4.2, paintFor(muscles, 'traps')),
      ...pair(0.04, 10.4, 5, 2.4, paintFor(muscles, 'abductors')),
    );
  }
  const legs = [...frontLeg(j.legs[0], -1, back, muscles), ...frontLeg(j.legs[1], 1, back, muscles)];
  const head: Shape[] = [
    path(capsule(j.shoulder, j.neckTop, 5.6, 4.8), 'body', { stroke: 'gap', width: 1.2 }),
    { kind: 'circle', cx: round(j.head[0]), cy: round(j.head[1]), r: BONES.headRadius, fill: 'body', stroke: 'gap', width: 1.2 },
  ];
  // Seen from behind with the body hinged forward, the head is further away than the upper back.
  const headBehind = back && j.torsoScale < 0.9;
  return {
    far: [],
    body: headBehind ? [...legs, ...head, ...torso] : [...legs, ...torso, ...head],
    near: [...frontArm(j.arms[0], -1, back, muscles), ...frontArm(j.arms[1], 1, back, muscles)],
  };
}

/* ------------------------------------------------------------------ public ------------------------------------------------------------------ */

export interface FigureLayers {
  /** Limbs on the far side of the body (side view), drawn first. */
  readonly far: readonly Shape[];
  /** Torso, near leg, neck and head. */
  readonly body: readonly Shape[];
  /** The near arm (side view) or both arms (front and back views), drawn last. */
  readonly near: readonly Shape[];
}

/** The figure's shapes for one solved pose. */
export function drawFigure(j: Joints, muscles: MuscleSet): FigureLayers {
  if (j.view === 'side') return sideFigure(j, muscles);
  return frontFigure(j, j.view === 'back', muscles);
}
