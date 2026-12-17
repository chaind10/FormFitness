/** Core and carry demos. */
import { add, along, dir, scale, type Vec } from '@/features/exercises/demos/geometry';
import { barEnd, cable, cableTower, dumbbellLong, floor, handle, mat, pulley, rope, strut } from '@/features/exercises/demos/props';
import type { ExerciseDemo, Keyframe } from '@/features/exercises/demos/types';
import {
  ANKLE_Y,
  armsAngles,
  armsTo,
  ELBOW_DOWN,
  grip,
  headOf,
  legsAngles,
  legsTo,
  pingpong,
  shoulderOf,
} from '@/features/exercises/demos/library/helpers';
import { walkCycle } from '@/features/exercises/demos/library/gait';

/* Side plank, front view: on the lower forearm, elbow under the shoulder. */
const ELBOW: Vec = [58, 176];
function sidePlank(torso: number, legAngle: number): Keyframe {
  // The supporting upper arm stands straight up from the elbow; the spine sits a shoulder-width above it.
  const armRoot: Vec = [ELBOW[0], ELBOW[1] - 28];
  const shoulder = add(add(armRoot, scale(dir(torso), 3)), scale(dir(torso + 90), 17));
  const hip = along(shoulder, torso + 180, 45);
  return {
    hip,
    torso,
    head: torso,
    legs: legsAngles(legAngle, legAngle),
    arms: [
      { a: 180, b: 270, fb: 0.55 },
      { a: torso - 170, b: torso - 180, fb: 1 },
    ],
  };
}

/* Cable crunch: kneeling, hips fixed, the torso curls down. */
const CRUNCH_HIP: Vec = [96, 138];
const CRUNCH_PULLEY: Vec = [162, 12];
function crunch(torso: number, head: number): Keyframe {
  const face = headOf(shoulderOf(CRUNCH_HIP, torso), head);
  return {
    hip: CRUNCH_HIP,
    torso,
    head,
    legs: legsAngles(180, 270),
    feet: [262, 262],
    arms: armsTo(along(face, head + 90, 7), 1),
  };
}

/* Dead bug: lying on the back, head to the left. */
const BUG_HIP: Vec = [105, 173];

/* Pallof press: side view, standing side-on to a pulley at chest height. */
const PALLOF_HIP: Vec = [96, 105];
const PALLOF_PULLEY: Vec = [116, 82];

export const CORE_DEMOS: readonly ExerciseDemo[] = [
  {
    exerciseId: 'plank',
    view: 'side',
    stillLabels: ['Set up', 'Hold'],
    timing: pingpong(1.0, 1.4),
    summary:
      'Side view. Forearms on the floor with the elbows under the shoulders and the legs straight out behind on the toes, the lifter holds one straight line from head to heels, core braced and hips level, without sagging or piking.',
    keyframes: [
      { hip: [94, 160], torso: 76, head: 84, legs: legsAngles(262, 268), arms: armsAngles(180, 90), feet: [200, 200] },
      { hip: [93.3, 156.9], torso: 83, head: 86, legs: legsAngles(263, 263), arms: armsAngles(180, 90), feet: [175, 175] },
    ],
    behind: () => [floor(), mat(10, 190)],
  },
  {
    exerciseId: 'side-plank',
    view: 'front',
    timing: pingpong(1.1, 1.2),
    summary:
      'Front view. Lying on one side propped on the forearm with the elbow under the shoulder and the legs stacked, the lifter lifts the hips until the body forms a straight line from head to feet, holds, then lowers the hips.',
    keyframes: [sidePlank(306, 96), sidePlank(290, 110)],
    behind: () => [floor(), mat(10, 190)],
  },
  {
    exerciseId: 'hanging-knee-raise',
    view: 'side',
    timing: pingpong(1.1, 0.4),
    summary:
      'Side view. Hanging from a bar with straight arms and straight legs, the lifter tilts the pelvis and raises the knees toward the chest without swinging, then lowers the legs under control.',
    keyframes: [
      { hip: [104.4, 103], torso: 2, head: 2, legs: legsAngles(178, 178), feet: [165, 165], arms: armsTo([108, 6], ELBOW_DOWN) },
      { hip: [101, 98], torso: 354, head: 2, legs: legsAngles(80, 172), feet: [150, 150], arms: armsTo([108, 6], ELBOW_DOWN) },
    ],
    behind: () => [strut([176, -4], [176, 204], 5), strut([176, -2], [108, -2], 4), strut([108, -2], [108, 6], 2), barEnd([108, 6])],
  },
  {
    exerciseId: 'cable-crunch',
    view: 'side',
    timing: pingpong(1.1, 0.4),
    summary:
      'Side view. Kneeling below a high pulley with the rope held beside the head, the lifter keeps the hips still and curls the torso down toward the knees by crunching the abs, then uncurls back up under control.',
    keyframes: [crunch(10, 20), crunch(75, 115)],
    behind: () => [floor(), mat(30, 150), ...cableTower(172, 6), ...pulley(CRUNCH_PULLEY)],
    front: ({ joints }) => {
      const hand = grip(joints.arms[0]);
      const knot = along(hand, 30, 9);
      return [cable(CRUNCH_PULLEY, knot), ...rope(knot, hand)];
    },
  },
  {
    exerciseId: 'dead-bug',
    view: 'side',
    timing: pingpong(1.1, 0.4),
    summary:
      'Side view. Lying on the back with the arms pointing up and the hips and knees bent to 90 degrees, the lifter keeps the lower back pressed into the floor while extending one arm overhead and the opposite leg out until both are just above the floor, then returns them and switches sides.',
    keyframes: [
      { hip: BUG_HIP, torso: 270, head: 270, legs: [{ a: 0, b: 90 }, { a: 0, b: 90 }], feet: [0, 0], arms: armsAngles(0, 0) },
      { hip: BUG_HIP, torso: 270, head: 270, legs: [{ a: 0, b: 90 }, { a: 92, b: 92 }], feet: [0, 0], arms: [{ a: -88, b: -88 }, { a: 0, b: 0 }] },
    ],
    behind: () => [floor(), mat(4, 196)],
  },
  {
    exerciseId: 'pallof-press',
    view: 'side',
    timing: pingpong(1.1, 0.8),
    summary:
      'Side view. Standing side-on to a pulley at chest height with the handle held at the chest, the lifter presses the handle straight out in front and holds it there without letting the torso twist toward the cable, then brings it back to the chest.',
    keyframes: [
      { hip: PALLOF_HIP, torso: 0, head: 0, legs: legsTo([96, ANKLE_Y]), arms: armsTo([111, 74], ELBOW_DOWN) },
      { hip: PALLOF_HIP, torso: 0, head: 0, legs: legsTo([96, ANKLE_Y]), arms: armsTo([144, 72], ELBOW_DOWN) },
    ],
    behind: ({ joints }) => [floor(), ...cableTower(PALLOF_PULLEY[0] + 4, 30), ...pulley(PALLOF_PULLEY), cable(PALLOF_PULLEY, grip(joints.arms[0]))],
    front: ({ joints }) => [handle(grip(joints.arms[0]), 0)],
  },
  {
    exerciseId: 'farmers-carry',
    view: 'side',
    stillLabels: ['Step', 'Next step'],
    stills: [0, 2],
    timing: { kind: 'cycle', step: 0.32 },
    summary:
      'Side view. Standing tall with a heavy weight in each hand, shoulders set and the core braced, the lifter walks with short, steady steps, keeping the torso upright and the weights still at the sides.',
    keyframes: walkCycle('carry'),
    behind: () => [floor()],
    middle: ({ joints }) => dumbbellLong(grip(joints.arms[1]), 90),
    front: ({ joints }) => dumbbellLong(grip(joints.arms[0]), 90),
  },
];

