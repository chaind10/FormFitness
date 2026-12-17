/** Chest and pressing demos. Supine figures lie with the head to the left. */
import { along } from '@/features/exercises/demos/geometry';
import { bench, cable, cableTower, dumbbell, floor, handle, inclineBench, plate, pulley, seat, strut } from '@/features/exercises/demos/props';
import type { ExerciseDemo, Keyframe } from '@/features/exercises/demos/types';
import {
  ANKLE_Y,
  armsTo,
  bothSides,
  ELBOW_DOWN,
  FRONT_HIP_Y,
  grip,
  legsAngles,
  legsTo,
  pingpong,
  shoulderOf,
} from '@/features/exercises/demos/library/helpers';

/** Lying on a flat bench (pad top at 146), feet flat on the floor. */
function onFlatBench(hand: readonly [number, number]): Keyframe {
  return { hip: [112, 136.5], torso: 270, head: 270, legs: legsTo([146, ANKLE_Y]), arms: armsTo(hand, ELBOW_DOWN) };
}
const FLAT_BENCH = () => [floor(), ...bench(36, 124, 146)];

/** Sitting back on a bench inclined about 40°, feet on the floor. */
const INCLINE_HIP: readonly [number, number] = [116, 136.5];
const INCLINE_TORSO = 310;
function onIncline(hand: readonly [number, number]): Keyframe {
  return { hip: INCLINE_HIP, torso: INCLINE_TORSO, head: INCLINE_TORSO, legs: legsTo([150, ANKLE_Y]), arms: armsTo(hand, ELBOW_DOWN) };
}
const INCLINE_BENCH = () => [floor(), ...inclineBench(104, 138, 146, [108, 143], 310, 66)];
const inclineShoulder = shoulderOf(INCLINE_HIP, INCLINE_TORSO);

const bothDumbbells: ExerciseDemo['front'] = ({ joints }) => dumbbell(grip(joints.arms[0]));
const farDumbbell: ExerciseDemo['middle'] = ({ joints }) => dumbbell(grip(joints.arms[1]));
const barbellPlate: ExerciseDemo['front'] = ({ joints }) => plate(joints.arms[0].end);

/* Push-up: the body pivots on the toes; hands stay under the shoulders. */
const PUSH_ANKLE: readonly [number, number] = [27.3, 169.9];
function pushUp(torso: number): Keyframe {
  const hip = along(PUSH_ANKLE, torso, 76);
  return { hip, torso, head: torso + 3, legs: legsAngles(torso + 180, torso + 180), feet: [140, 140], arms: armsTo([143, 178], ELBOW_DOWN), hands: [90, 90] };
}

/* Dips: hands fixed on the bars, the body lowers and leans forward. */
function dip(shoulder: readonly [number, number], torso: number, head: number): Keyframe {
  return {
    hip: along(shoulder, torso + 180, 45),
    torso,
    head,
    legs: legsAngles(165, 265),
    feet: [200, 200],
    arms: armsTo([104, 108], ELBOW_DOWN),
  };
}

/* Machine chest press: seated, back on the pad. */
const PRESS_HIP: readonly [number, number] = [92, 132];
function machinePress(hand: readonly [number, number], fa: number): Keyframe {
  return { hip: PRESS_HIP, torso: 352, head: 356, legs: legsTo([136, ANKLE_Y]), arms: armsTo(hand, ELBOW_DOWN, { fa }) };
}

export const CHEST_DEMOS: readonly ExerciseDemo[] = [
  {
    exerciseId: 'barbell-bench-press',
    view: 'side',
    timing: pingpong(1.2, 0.35),
    summary:
      'Side view. Lying on a flat bench with feet on the floor, the lifter lowers the bar from straight arms above the shoulders to the middle of the chest, elbows tucked at an angle to the body, then presses it back up.',
    keyframes: [onFlatBench([69, 85]), onFlatBench([79, 121])],
    behind: FLAT_BENCH,
    front: barbellPlate,
  },
  {
    exerciseId: 'dumbbell-bench-press',
    view: 'side',
    timing: pingpong(1.2, 0.35),
    summary:
      'Side view. Lying on a flat bench with feet on the floor, the lifter lowers the dumbbells from straight arms over the chest to beside the chest, elbows just below the bench line, then presses them back up.',
    keyframes: [onFlatBench([70, 85]), onFlatBench([76, 122])],
    behind: FLAT_BENCH,
    middle: farDumbbell,
    front: bothDumbbells,
  },
  {
    exerciseId: 'close-grip-bench-press',
    view: 'side',
    timing: pingpong(1.2, 0.35),
    summary:
      'Side view. Lying on a flat bench with hands about shoulder-width apart, the lifter lowers the bar from above the shoulders to the lower chest with the elbows kept close to the body, then presses it back up.',
    keyframes: [onFlatBench([70, 85]), onFlatBench([86, 121])],
    behind: FLAT_BENCH,
    front: barbellPlate,
  },
  {
    exerciseId: 'incline-dumbbell-press',
    view: 'side',
    timing: pingpong(1.2, 0.35),
    summary:
      'Side view. Sitting back on a bench inclined about 30 to 45 degrees, the lifter lowers the dumbbells from straight arms above the upper chest to level with the upper chest, then presses them back up.',
    keyframes: [onIncline([inclineShoulder[0] + 2, inclineShoulder[1] - 51.5]), onIncline([92, 100])],
    behind: INCLINE_BENCH,
    middle: farDumbbell,
    front: bothDumbbells,
  },
  {
    exerciseId: 'incline-barbell-bench-press',
    view: 'side',
    timing: pingpong(1.2, 0.35),
    summary:
      'Side view. Sitting back on a bench inclined about 30 to 45 degrees, the lifter lowers the bar from straight arms above the shoulders to the upper chest, then presses it back up.',
    keyframes: [onIncline([inclineShoulder[0] + 2, inclineShoulder[1] - 51.5]), onIncline([95, 100])],
    behind: INCLINE_BENCH,
    front: barbellPlate,
  },
  {
    exerciseId: 'push-up',
    view: 'side',
    timing: pingpong(1.0, 0.3),
    summary:
      'Side view. From a high plank with straight arms and hands under the shoulders, the lifter bends the elbows to lower the chest until it is just above the floor, keeping one straight line from head to heels, then pushes back up.',
    keyframes: [pushUp(68.7), pushUp(85.3)],
    behind: () => [floor()],
  },
  {
    exerciseId: 'cable-fly',
    view: 'front',
    timing: pingpong(1.2, 0.35),
    summary:
      'Front view. Standing between two high cable pulleys with the arms open wide and the elbows softly bent, the lifter brings the hands together in front of the chest in a hugging arc, then opens them again under control.',
    keyframes: [
      { hip: [100, FRONT_HIP_Y], torso: 0, legs: bothSides(184, 182), arms: bothSides(258, 245, { fa: 1, fb: 1 }) },
      { hip: [100, FRONT_HIP_Y], torso: 0, legs: bothSides(184, 182), arms: bothSides(145, 115, { fa: 0.55, fb: 0.5 }) },
    ],
    behind: () => [floor(), ...cableTower(12), ...cableTower(188), ...pulley([16, 36]), ...pulley([184, 36])],
    middle: ({ joints }) => [cable([16, 36], grip(joints.arms[0])), cable([184, 36], grip(joints.arms[1]))],
    front: ({ joints }) => [handle(grip(joints.arms[0]), 0), handle(grip(joints.arms[1]), 0)],
  },
  {
    exerciseId: 'machine-chest-press',
    view: 'side',
    timing: pingpong(1.1, 0.35),
    summary:
      'Side view. Seated with the back against the pad and the handles beside the chest, the lifter presses the handles forward until the arms are straight in front of the chest, then returns them under control.',
    keyframes: [machinePress([104, 96], 0.8), machinePress([134, 95], 1)],
    behind: ({ joints }) => [
      floor(),
      strut([66, 184], [66, 30], 6),
      strut([66, 30], [78, 30], 6),
      strut([78, 136], [71, 74], 10, 'pad'),
      seat([97, 141], 30, 7),
      strut([97, 144], [97, 184], 5),
      strut([78, 30], grip(joints.arms[0]), 4),
    ],
    front: ({ joints }) => [handle(grip(joints.arms[0]), 0)],
  },
  {
    exerciseId: 'dip',
    view: 'side',
    timing: pingpong(1.2, 0.35),
    summary:
      'Side view. Supported on parallel bars with straight arms, the lifter bends the elbows and leans slightly forward to lower the body until the elbows are at about 90 degrees with the shoulders above the elbows, then pushes back up.',
    keyframes: [dip([106, 56], 10, 6), dip([120, 71.5], 25, 18)],
    behind: () => [floor(), strut([62, 111], [148, 111], 4), strut([70, 111], [70, 184], 4), strut([140, 111], [140, 184], 4)],
  },
];
