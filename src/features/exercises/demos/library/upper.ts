/** Shoulder and arm demos. */
import { along } from '@/features/exercises/demos/geometry';
import { bench, cable, cableTower, dumbbell, dumbbellLong, floor, inclineBench, barEnd, plate, pulley } from '@/features/exercises/demos/props';
import type { ExerciseDemo, Keyframe, LimbSpec } from '@/features/exercises/demos/types';
import {
  ANKLE_Y,
  FLOOR_Y,
  armsAngles,
  armsTo,
  bothSides,
  ELBOW_DOWN,
  forearmAngle,
  FRONT_HIP_Y,
  grip,
  legsTo,
  mirror,
  pingpong,
} from '@/features/exercises/demos/library/helpers';

/** Standing tall, side view, with the given arms. `drop` lowers the figure for lifts that end overhead. */
function standing(arms: readonly [LimbSpec, LimbSpec], torso = 2, hipX = 99, drop = 0): Keyframe {
  return { hip: [hipX, 102.6 + drop], torso, head: torso === 2 ? 0 : torso, legs: legsTo([96, ANKLE_Y + drop]), arms };
}
/** Overhead lifts stand on a lower floor line so the weight stays in the picture. */
const OVERHEAD_DROP = 12;
const lowFloor = () => [floor(6, 194, FLOOR_Y + OVERHEAD_DROP)];

/** Seated upright on a bench with a back pad. */
const SEATED_HIP: readonly [number, number] = [92, 136];
function seatedPress(hand: readonly [number, number], fa: number): Keyframe {
  return { hip: SEATED_HIP, torso: 356, head: 0, legs: legsTo([132, ANKLE_Y]), arms: armsTo(hand, ELBOW_DOWN, { fa }) };
}

/** Lying on a flat bench (skull crushers). */
function supine(arms: readonly [LimbSpec, LimbSpec]): Keyframe {
  return { hip: [112, 136.5], torso: 270, head: 270, legs: legsTo([146, ANKLE_Y]), arms };
}

const hangingDumbbells: ExerciseDemo['front'] = ({ joints }) => [...dumbbell(grip(joints.arms[0])), ...dumbbell(grip(joints.arms[1]))];

export const UPPER_DEMOS: readonly ExerciseDemo[] = [
  {
    exerciseId: 'overhead-press',
    view: 'side',
    timing: pingpong(1.2, 0.35),
    summary:
      'Side view. Standing tall with the bar resting on the front of the shoulders, the lifter presses it straight up, moving the head back slightly to let it pass, until the arms are locked overhead with the bar over the middle of the foot, then lowers it to the shoulders.',
    keyframes: [
      { ...standing(armsTo([108, 56 + OVERHEAD_DROP], ELBOW_DOWN), 2, 99, OVERHEAD_DROP), head: -6 },
      { ...standing(armsTo([101, 6 + OVERHEAD_DROP], ELBOW_DOWN), 2, 99, OVERHEAD_DROP), head: 4 },
    ],
    behind: lowFloor,
    front: ({ joints }) => plate(joints.arms[0].end),
  },
  {
    exerciseId: 'dumbbell-shoulder-press',
    view: 'side',
    timing: pingpong(1.2, 0.35),
    summary:
      'Side view. Seated upright against the back pad with the dumbbells beside the shoulders and palms facing forward, the lifter presses them up until the arms are straight overhead, then lowers them back to the shoulders.',
    keyframes: [seatedPress([90.4, 75.5], 0.3), seatedPress([90.7, 38], 1)],
    behind: () => [floor(), ...inclineBench(80, 112, 146, [80, 144], 352, 62)],
    middle: ({ joints }) => dumbbell(grip(joints.arms[1])),
    front: ({ joints }) => dumbbell(grip(joints.arms[0])),
  },
  {
    exerciseId: 'lateral-raise',
    view: 'front',
    timing: pingpong(1.1, 0.35),
    summary:
      'Front view. Standing with dumbbells at the sides, the lifter raises both arms out to the sides to shoulder height with a slight bend in the elbows, then lowers them slowly.',
    keyframes: [
      { hip: [100, FRONT_HIP_Y], torso: 0, legs: bothSides(184, 182), arms: bothSides(192, 186) },
      { hip: [100, FRONT_HIP_Y], torso: 0, legs: bothSides(184, 182), arms: bothSides(272, 262) },
    ],
    behind: () => [floor()],
    front: hangingDumbbells,
  },
  {
    exerciseId: 'cable-lateral-raise',
    view: 'front',
    timing: pingpong(1.1, 0.35),
    summary:
      'Front view. Standing side-on to a low pulley and holding the handle with the far hand in front of the hips, the lifter raises the arm out to the side to shoulder height with a slight elbow bend, then lowers it across the body.',
    keyframes: [
      { hip: [100, FRONT_HIP_Y], torso: 0, legs: bothSides(184, 182), arms: [{ a: 175, b: 150 }, { a: mirror(250), b: mirror(268) }] },
      { hip: [100, FRONT_HIP_Y], torso: 0, legs: bothSides(184, 182), arms: [{ a: 268, b: 262 }, { a: mirror(250), b: mirror(268) }] },
    ],
    behind: () => [floor(), ...cableTower(178), ...pulley([174, 174])],
    middle: ({ joints }) => [cable([174, 174], grip(joints.arms[0]))],
  },
  {
    exerciseId: 'rear-delt-fly',
    view: 'back',
    timing: pingpong(1.1, 0.35),
    summary:
      'Back view. Hinged forward with a flat back and soft knees, dumbbells hanging below the shoulders, the lifter raises both arms out to the sides until they are in line with the shoulders, then lowers them.',
    keyframes: [
      { hip: [100, 103], torso: 0, torsoScale: 0.6, legs: bothSides(184, 178, { fa: 0.93, fb: 0.97 }), arms: bothSides(182, 178) },
      { hip: [100, 103], torso: 0, torsoScale: 0.6, legs: bothSides(184, 178, { fa: 0.93, fb: 0.97 }), arms: bothSides(266, 262) },
    ],
    behind: () => [floor()],
    front: hangingDumbbells,
  },
  {
    exerciseId: 'barbell-curl',
    view: 'side',
    timing: pingpong(1.1, 0.35),
    summary:
      'Side view. Standing tall with the bar at the thighs and the arms straight, the lifter bends the elbows to curl the bar up to near the shoulders, keeping the elbows at the sides, then lowers it to straight arms.',
    keyframes: [standing(armsAngles(176, 172)), standing(armsAngles(170, 24))],
    behind: () => [floor()],
    front: ({ joints }) => plate(joints.arms[0].end, 11),
  },
  {
    exerciseId: 'dumbbell-curl',
    view: 'side',
    timing: pingpong(1.1, 0.35),
    summary:
      'Side view. Standing tall with dumbbells at the sides and palms facing forward, the lifter bends the elbows to curl the dumbbells up to near the shoulders, keeping the elbows at the sides, then lowers them.',
    keyframes: [standing(armsAngles(176, 172)), standing(armsAngles(170, 24))],
    behind: () => [floor()],
    middle: ({ joints }) => dumbbell(grip(joints.arms[1])),
    front: ({ joints }) => dumbbell(grip(joints.arms[0])),
  },
  {
    exerciseId: 'hammer-curl',
    view: 'side',
    timing: pingpong(1.1, 0.35),
    summary:
      'Side view. Standing tall with dumbbells at the sides and palms facing in, the lifter bends the elbows to curl the dumbbells up to near the shoulders, palms still facing in and elbows at the sides, then lowers them.',
    keyframes: [standing(armsAngles(176, 172)), standing(armsAngles(170, 24))],
    behind: () => [floor()],
    middle: ({ joints }) => dumbbellLong(grip(joints.arms[1]), forearmAngle(joints.arms[1]) + 90),
    front: ({ joints }) => dumbbellLong(grip(joints.arms[0]), forearmAngle(joints.arms[0]) + 90),
  },
  {
    exerciseId: 'triceps-pushdown',
    view: 'side',
    timing: pingpong(1.0, 0.35),
    summary:
      'Side view. Standing at a high pulley with the elbows pinned at the sides and the forearms parallel to the floor, the lifter pushes the bar down until the arms are straight with the hands by the thighs, then lets the forearms rise back to parallel.',
    keyframes: [standing(armsAngles(178, 92), 8, 96), standing(armsAngles(178, 174), 8, 96)],
    behind: ({ joints }) => [floor(), ...cableTower(160), ...pulley([154, 20]), cable([154, 20], grip(joints.arms[0]))],
    front: ({ joints }) => [barEnd(grip(joints.arms[0]))],
  },
  {
    exerciseId: 'overhead-triceps-extension',
    view: 'side',
    timing: pingpong(1.1, 0.35),
    summary:
      'Side view. Standing tall holding one dumbbell overhead with both hands and straight arms, the lifter bends the elbows to lower it behind the head with the elbows pointing up, then straightens the arms again.',
    keyframes: [standing(armsAngles(4, 4), 0, 99, OVERHEAD_DROP), standing(armsAngles(2, -155), 0, 99, OVERHEAD_DROP)],
    behind: lowFloor,
    front: ({ joints }) => {
      const angle = forearmAngle(joints.arms[0]);
      return dumbbellLong(along(grip(joints.arms[0]), angle, 5), angle);
    },
  },
  {
    exerciseId: 'skull-crusher',
    view: 'side',
    timing: pingpong(1.1, 0.35),
    summary:
      'Side view. Lying on a flat bench with the arms straight above the chest, the lifter bends only the elbows to lower the bar toward the forehead, keeping the upper arms still, then straightens the arms again.',
    keyframes: [supine(armsAngles(2, 2)), supine(armsAngles(356, 238))],
    behind: () => [floor(), ...bench(36, 124, 146)],
    front: ({ joints }) => plate(joints.arms[0].end, 10),
  },
];
