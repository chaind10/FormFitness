/** Pulling demos: pull-ups, pulldowns and rows. */
import { along } from '@/features/exercises/demos/geometry';
import {
  barEnd,
  bench,
  cable,
  cableTower,
  dumbbell,
  dumbbellLong,
  floor,
  handle,
  plate,
  pullUpBar,
  pulley,
  rope,
  seat,
  strut,
} from '@/features/exercises/demos/props';
import { circle } from '@/features/exercises/demos/shapes';
import type { ExerciseDemo, Keyframe, LimbSpec } from '@/features/exercises/demos/types';
import {
  ANKLE_Y,
  at,
  armsTo,
  bothSides,
  ELBOW_DOWN,
  FRONT_HIP_Y,
  grip,
  KNEE,
  legsAngles,
  legsTo,
  pingpong,
} from '@/features/exercises/demos/library/helpers';

/* Hanging from a bar at (112, 10): from straight arms to chin over the bar. */
const BAR: readonly [number, number] = [112, 10];
function hang(fa: number, legs: readonly [LimbSpec, LimbSpec] = legsAngles(168, 272)): Keyframe {
  return { hip: [108, 108], torso: 2, head: 2, legs, feet: [240, 240], arms: armsTo(BAR, ELBOW_DOWN, { fa }) };
}
function chinOver(fa: number, legs: readonly [LimbSpec, LimbSpec] = legsAngles(166, 270)): Keyframe {
  return { hip: [104, 65], torso: 4, head: 0, legs, feet: [240, 240], arms: armsTo(BAR, ELBOW_DOWN, { fa }) };
}
const PULL_UP_BAR = () => [floor(), ...pullUpBar(BAR, 176)];

/* Lat pulldown: seated, thighs under the pad. */
const PULLDOWN_HIP: readonly [number, number] = [96, 134];

/* Rows hinged over the feet. */
const ROW_HIP: readonly [number, number] = [70, 118];

/* Seated cable row. */
const SEATED_HIP: readonly [number, number] = [70, 150];

/* Chest-supported row: chest on a pad inclined about 40° from horizontal. */
const CSR_HIP: readonly [number, number] = [80, 112];

/* Inverted row: heels fixed on the floor, the body pivots up to the bar. */
const INV_ANKLE: readonly [number, number] = [186, 176];
const INV_BAR: readonly [number, number] = [98, 106];
function invertedRow(elevation: number): Keyframe {
  const torso = 270 + elevation;
  return {
    hip: along(INV_ANKLE, 270 + elevation, 76),
    torso,
    head: torso,
    legs: legsAngles(90 + elevation, 90 + elevation),
    feet: [elevation, elevation],
    arms: armsTo(INV_BAR, ELBOW_DOWN),
  };
}

/* Face pull: standing facing a pulley at head height. */
const FACE_HIP: readonly [number, number] = [99, 102.6];
const FACE_PULLEY: readonly [number, number] = [158, 48];
function facePull(hand: readonly [number, number], fa: number): Keyframe {
  return { hip: FACE_HIP, torso: 356, head: 0, legs: legsTo([96, ANKLE_Y]), arms: armsTo(hand, -1, { fa }) };
}

export const BACK_DEMOS: readonly ExerciseDemo[] = [
  {
    exerciseId: 'pull-up',
    view: 'side',
    timing: pingpong(1.2, 0.35),
    summary:
      'Side view. Hanging from the bar with straight arms, the lifter pulls the elbows down toward the ribs until the chin clears the bar, then lowers to straight arms again.',
    keyframes: [hang(1), chinOver(0.55)],
    behind: PULL_UP_BAR,
  },
  {
    exerciseId: 'weighted-pull-up',
    view: 'side',
    timing: pingpong(1.3, 0.35),
    summary:
      'Side view. Hanging from the bar with straight arms and a weight plate secured on a belt at the hips, the lifter pulls the elbows down toward the ribs until the chin clears the bar, then lowers to straight arms again.',
    keyframes: [hang(1), chinOver(0.55)],
    behind: PULL_UP_BAR,
    front: ({ joints }) => {
      const belt = at(joints.hip, 6, 4);
      const weight = at(joints.hip, 9, 24);
      return [strut(belt, weight, 1.4, 'metalDark'), ...plate(weight, 9)];
    },
  },
  {
    exerciseId: 'chin-up',
    view: 'side',
    timing: pingpong(1.2, 0.35),
    summary:
      'Side view. Hanging from the bar with straight arms and palms facing the body, the lifter pulls the elbows down in front of the ribs until the chin clears the bar, then lowers to straight arms again.',
    keyframes: [hang(1), chinOver(0.62)],
    behind: PULL_UP_BAR,
  },
  {
    exerciseId: 'assisted-pull-up',
    view: 'side',
    timing: pingpong(1.2, 0.35),
    summary:
      'Side view. Kneeling on the assistance pad with straight arms holding the handles overhead, the lifter pulls the elbows down toward the ribs until the chin is above the handles, then lowers under control. The pad takes part of the body weight.',
    keyframes: [hang(1, legsAngles(178, 272)), chinOver(0.55, legsAngles(178, 272))].map((k) => ({ ...k, feet: [262, 262] as const })),
    behind: ({ joints }) => [floor(), strut([170, 184], [170, 2], 8), strut([170, 4], [BAR[0], 4], 5), strut([BAR[0], 4], BAR, 3), barEnd(BAR), strut([170, 150], at(joints.legs[0].mid, 8, 8), 5)],
    middle: ({ joints }) => [seat(at(joints.legs[0].mid, -16, 9), 36, 8)],
  },
  {
    exerciseId: 'lat-pulldown',
    view: 'side',
    timing: pingpong(1.2, 0.35),
    summary:
      'Side view. Seated with the thighs under the pads and the arms straight overhead on the bar, the lifter leans back slightly and pulls the bar down to the upper chest with the elbows pointing down, then lets it rise under control.',
    keyframes: [
      { hip: PULLDOWN_HIP, torso: 354, head: 356, legs: legsTo([140, ANKLE_Y]), arms: armsTo([92, 38], ELBOW_DOWN) },
      { hip: PULLDOWN_HIP, torso: 342, head: 348, legs: legsTo([140, ANKLE_Y]), arms: armsTo([102, 84], ELBOW_DOWN) },
    ],
    behind: ({ joints }) => [
      floor(),
      strut([60, 184], [60, 2], 8),
      strut([60, 4], [94, 4], 5),
      ...pulley([94, 6]),
      cable([94, 6], grip(joints.arms[0])),
      seat([94, 143], 30, 7),
      strut([94, 146], [94, 184], 5),
      seat([128, 120], 16, 8),
    ],
    front: ({ joints }) => [barEnd(grip(joints.arms[0]))],
  },
  {
    exerciseId: 'barbell-row',
    view: 'side',
    timing: pingpong(1.1, 0.35),
    summary:
      'Side view. Hinged forward with a flat back and soft knees, the bar hanging below the shoulders over the middle of the foot, the lifter pulls the bar to the lower ribs by driving the elbows back, then lowers it to straight arms.',
    keyframes: [
      { hip: ROW_HIP, torso: 65, head: 75, legs: legsTo([100, ANKLE_Y]), arms: armsTo([110, 151], ELBOW_DOWN) },
      { hip: ROW_HIP, torso: 65, head: 75, legs: legsTo([100, ANKLE_Y]), arms: armsTo([97, 121], ELBOW_DOWN) },
    ],
    behind: () => [floor()],
    front: ({ joints }) => plate(joints.arms[0].end),
  },
  {
    exerciseId: 'dumbbell-row',
    view: 'side',
    timing: pingpong(1.1, 0.35),
    summary:
      'Side view. With one knee and the same-side hand on a bench and the other foot on the floor, back flat, the lifter pulls the dumbbell from a straight arm up beside the hip, elbow close to the body, then lowers it.',
    keyframes: [
      {
        hip: [80, 104],
        torso: 80,
        head: 88,
        legs: [{ to: [94, ANKLE_Y], bend: KNEE }, { a: 180, b: 272 }],
        feet: [90, 262],
        arms: [{ to: [122, 148], bend: 1 }, { to: [128, 146], bend: 1 }],
      },
      {
        hip: [80, 104],
        torso: 80,
        head: 88,
        legs: [{ to: [94, ANKLE_Y], bend: KNEE }, { a: 180, b: 272 }],
        feet: [90, 262],
        arms: [{ to: [96, 116], bend: 1 }, { to: [128, 146], bend: 1 }],
      },
    ],
    behind: () => [floor(), ...bench(34, 150, 150)],
    front: ({ joints }) => dumbbellLong(grip(joints.arms[0]), 90),
  },
  {
    exerciseId: 'seated-cable-row',
    view: 'side',
    timing: pingpong(1.1, 0.35),
    summary:
      'Side view. Sitting tall with the feet on the platform, knees slightly bent and arms straight toward the pulley, the lifter pulls the handle to the stomach with the chest up and the elbows driving back, then returns to straight arms.',
    keyframes: [
      { hip: SEATED_HIP, torso: 4, head: 4, legs: legsTo([138, 158]), feet: [60, 60], arms: armsTo([121, 112], ELBOW_DOWN) },
      { hip: SEATED_HIP, torso: 356, head: 358, legs: legsTo([138, 158]), feet: [60, 60], arms: armsTo([86, 127], ELBOW_DOWN) },
    ],
    behind: ({ joints }) => [
      floor(),
      ...bench(30, 150, 160),
      strut([152, 166], [152, 140], 6),
      strut([168, 184], [168, 130], 10),
      ...pulley([160, 146]),
      cable([160, 146], grip(joints.arms[0])),
    ],
    front: ({ joints }) => [handle(grip(joints.arms[0]), 0)],
  },
  {
    exerciseId: 'chest-supported-row',
    view: 'side',
    timing: pingpong(1.1, 0.35),
    summary:
      'Side view. Leaning forward with the chest on an inclined pad and the arms hanging straight, the lifter rows the handles up until the elbows are behind the torso, squeezing the shoulder blades together, then lowers them.',
    keyframes: [
      { hip: CSR_HIP, torso: 50, head: 58, legs: legsTo([96, ANKLE_Y]), arms: armsTo([115, 135], ELBOW_DOWN) },
      { hip: CSR_HIP, torso: 50, head: 58, legs: legsTo([96, ANKLE_Y]), arms: armsTo([104, 104], ELBOW_DOWN) },
    ],
    behind: ({ joints }) => [floor(), strut([108, 105], [108, 184], 5), strut([90, 184], [140, 184], 5), strut([150, 150], grip(joints.arms[0]), 3.5), strut([150, 150], [150, 184], 5)],
    middle: () => [strut([91, 120], [125, 90.5], 9, 'pad')],
    front: ({ joints }) => [handle(grip(joints.arms[0]), 0)],
  },
  {
    exerciseId: 'inverted-row',
    view: 'side',
    timing: pingpong(1.1, 0.35),
    summary:
      'Side view. Hanging under a bar with straight arms, heels on the floor and the body in one straight line, the lifter pulls the chest up to the bar, keeping the hips from sagging, then lowers back to straight arms.',
    keyframes: [invertedRow(13.1), invertedRow(30)],
    behind: () => [floor(), strut([INV_BAR[0], INV_BAR[1]], [INV_BAR[0], 184], 4), circle(INV_BAR, 3, 'bar')],
  },
  {
    exerciseId: 'face-pull',
    view: 'side',
    timing: pingpong(1.1, 0.35),
    summary:
      'Side view. Standing tall facing a pulley at head height with the arms straight on the rope, the lifter pulls the rope toward the face, separating the hands beside the ears with the elbows high, then extends the arms again.',
    keyframes: [facePull([146, 52], 1), facePull([104, 38], 0.65)],
    behind: () => [floor(), ...cableTower(166, 30), ...pulley(FACE_PULLEY)],
    front: ({ joints }) => {
      const hand = grip(joints.arms[0]);
      const knot = along(hand, 90, 9);
      return [cable(FACE_PULLEY, knot), ...rope(knot, hand)];
    },
  },
  {
    exerciseId: 'dumbbell-shrug',
    view: 'front',
    timing: pingpong(0.9, 0.5),
    summary:
      'Front view. Standing tall with dumbbells hanging at the sides, the lifter lifts the shoulders straight up toward the ears without bending the elbows, pauses, then lowers them.',
    keyframes: [
      { hip: [100, FRONT_HIP_Y], torso: 0, torsoScale: 1, neck: 1, legs: bothSides(184, 182), arms: bothSides(184, 180) },
      { hip: [100, FRONT_HIP_Y], torso: 0, torsoScale: 1.07, neck: 0.45, legs: bothSides(184, 182), arms: bothSides(184, 180) },
    ],
    behind: () => [floor()],
    front: ({ joints }) => [...dumbbell(grip(joints.arms[0])), ...dumbbell(grip(joints.arms[1]))],
  },
];

