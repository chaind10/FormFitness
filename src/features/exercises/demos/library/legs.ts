/** Squats, lunges, hinges and leg machines. Side-view figures face right. */
import { add, along, angleOf, dir, scale, sub, type Vec } from '@/features/exercises/demos/geometry';
import { bench, box, dumbbell, dumbbellLong, floor, kettlebell, mat, plate, seat, strut } from '@/features/exercises/demos/props';
import { circle } from '@/features/exercises/demos/shapes';
import type { DemoContext, ExerciseDemo, Keyframe, Limb, Shape } from '@/features/exercises/demos/types';
import {
  ANKLE_Y,
  armsAngles,
  armsTo,
  bothSides,
  ELBOW_BACK,
  ELBOW_DOWN,
  grip,
  KNEE,
  legsAngles,
  legsAt,
  legsTo,
  pingpong,
  shoulderOf,
} from '@/features/exercises/demos/library/helpers';

const FLOOR_ONLY = () => [floor()];
const nearPlate: ExerciseDemo['front'] = ({ joints }) => plate(joints.arms[0].end);
/** Dumbbells held at the sides with a neutral grip: seen along their length. */
const sideDumbbells: ExerciseDemo['front'] = ({ joints }) => dumbbellLong(grip(joints.arms[0]), 90);
const farSideDumbbell: ExerciseDemo['middle'] = ({ joints }) => dumbbellLong(grip(joints.arms[1]), 90);
/** Dumbbells held in front of the thighs, overhand: seen end-on. */
const frontDumbbells: ExerciseDemo['front'] = ({ joints }) => dumbbell(grip(joints.arms[0]));

/* Front squat: elbows high, the bar on the front of the shoulders. */
const RACK_ARMS = armsAngles(92, 276, { fa: 0.9, fb: 0.85 });

/* Goblet squat: the weight held upright at the chest. */
function gobletHands(hip: Vec, torso: number): Vec {
  const chest = add(along(hip, torso, 34), scale(dir(torso + 90), 13));
  return along(chest, torso + 90, 3);
}

/* Leg press: reclined at 35°, the sled runs at 45°. */
const PRESS_HIP: Vec = [72, 140];
function legPress(reach: number): Keyframe {
  return {
    hip: PRESS_HIP,
    torso: 305,
    head: 312,
    legs: legsTo(along(PRESS_HIP, 45, reach)),
    feet: [315, 315],
    arms: armsAngles(160, 120),
  };
}
function sledPlatform({ joints }: DemoContext): Shape[] {
  const foot = along(joints.legs[0].end, 45, 5);
  return [strut(along(foot, 315, 22), along(foot, 135, 14), 5, 'metalDark')];
}

/* Bulgarian split squat: rear foot on a bench behind. */
const BSS_REAR: Vec = [50, 140];
const BSS_FRONT: Vec = [118, ANKLE_Y];

/* Calf raise: the balls of the feet stay on the step edge. */
const BALL: Vec = [108, 165];
function calfRaise(footAngle: number): Keyframe {
  const ankle = along(BALL, footAngle + 180, 12);
  const hip: Vec = [ankle[0] + 3, ankle[1] - 75.5];
  const shoulder = shoulderOf(hip, 2);
  return {
    hip,
    torso: 2,
    head: 0,
    legs: legsTo(ankle),
    feet: [footAngle, footAngle],
    arms: armsTo([shoulder[0] + 12, shoulder[1] - 2], ELBOW_DOWN, { fa: 0.7 }),
  };
}

/* Hip thrust and glute bridge: the bar or the hips rise until the body is in line with the thighs. */
function hipThrust(shoulder: Vec, torso: number): Keyframe {
  const hip = along(shoulder, torso + 180, 45);
  const bar = along(hip, torso + 90, 12);
  return { hip, torso, head: torso + 18, legs: legsTo([146, ANKLE_Y]), arms: armsTo(bar, -1) };
}

/* Machine roller pad on the front (leg extension) or back (leg curl) of the lower shin. */
function rollerPad(leg: Limb, side: 1 | -1): Shape[] {
  const shin = angleOf(sub(leg.end, leg.mid));
  const pad = add(along(leg.end, shin, -4), scale(dir(shin - side * 90), 7));
  return [strut(leg.mid, pad, 3), circle(pad, 5.2, 'pad')];
}

export const LEG_DEMOS: readonly ExerciseDemo[] = [
  {
    exerciseId: 'back-squat',
    view: 'side',
    timing: pingpong(1.2, 0.35),
    summary:
      'Side view. Standing tall with the bar across the upper back, the lifter sits the hips back and down until the hips are at or below knee height, back neutral and heels down, with the bar staying over the middle of the foot, then stands back up.',
    keyframes: [
      { hip: [100.5, 102.6], torso: 8, head: 4, legs: legsTo([96, ANKLE_Y]), arms: armsTo([101.9, 57.3], ELBOW_BACK, { fa: 0.8, fb: 0.9 }) },
      { hip: [80.2, 152.2], torso: 35, head: 20, legs: legsTo([96, ANKLE_Y]), arms: armsTo([101.9, 112.4], ELBOW_BACK, { fa: 0.8, fb: 0.9 }) },
    ],
    behind: FLOOR_ONLY,
    front: nearPlate,
  },
  {
    exerciseId: 'front-squat',
    view: 'side',
    timing: pingpong(1.2, 0.35),
    summary:
      'Side view. Standing with the bar resting on the front of the shoulders and the elbows high, the lifter squats straight down with an upright torso until the hips are below the knees, then stands back up, keeping the elbows up throughout.',
    keyframes: [
      { hip: [100, 102.6], torso: 4, head: 2, legs: legsTo([96, ANKLE_Y]), arms: RACK_ARMS },
      { hip: [82, 148], torso: 20, head: 10, legs: legsTo([96, ANKLE_Y]), arms: RACK_ARMS },
    ],
    behind: FLOOR_ONLY,
    front: nearPlate,
  },
  {
    exerciseId: 'goblet-squat',
    view: 'side',
    timing: pingpong(1.2, 0.35),
    summary:
      'Side view. Standing tall holding a dumbbell or kettlebell upright against the chest, the lifter squats down between the knees with the chest up until the elbows reach the inside of the knees, then stands back up.',
    keyframes: [
      { hip: [100, 102.6], torso: 4, head: 2, legs: legsTo([96, ANKLE_Y]), arms: armsTo(gobletHands([100, 102.6], 4), ELBOW_DOWN) },
      { hip: [82, 148], torso: 18, head: 10, legs: legsTo([96, ANKLE_Y]), arms: armsTo(gobletHands([82, 148], 18), ELBOW_DOWN) },
    ],
    behind: FLOOR_ONLY,
    front: ({ joints }) => dumbbellLong(along(grip(joints.arms[0]), joints.torsoAngle, 3), joints.torsoAngle),
  },
  {
    exerciseId: 'leg-press',
    view: 'side',
    timing: pingpong(1.2, 0.35),
    summary:
      'Side view. Seated in a 45 degree leg press with the feet flat on the platform and the legs extended with a soft knee bend, the lifter lowers the platform by bending the knees toward the chest while the lower back stays on the pad, then presses it back up.',
    keyframes: [legPress(73), legPress(36)],
    behind: () => [floor(), strut([84, 150], [184, 50], 5), strut([66, 184], [82, 150], 6), strut([70, 151], [24, 118], 10, 'pad'), seat([78, 149], 18, 7)],
    front: sledPlatform,
  },
  {
    exerciseId: 'bulgarian-split-squat',
    view: 'side',
    timing: pingpong(1.2, 0.35),
    summary:
      'Side view. In a split stance with the rear foot laces-down on a bench and the front foot well forward, the lifter lowers straight down until the front thigh is near parallel and the rear knee is near the floor, then drives up through the front foot.',
    keyframes: [
      { hip: [96, 108], torso: 6, head: 4, legs: legsAt(BSS_FRONT, BSS_REAR), feet: [90, 250], arms: armsAngles(178, 176) },
      { hip: [94, 146], torso: 14, head: 10, legs: legsAt(BSS_FRONT, BSS_REAR), feet: [90, 250], arms: armsAngles(178, 176) },
    ],
    behind: () => [floor(), ...bench(14, 58, 146)],
    middle: farSideDumbbell,
    front: sideDumbbells,
  },
  {
    exerciseId: 'walking-lunge',
    view: 'side',
    timing: pingpong(1.1, 0.35),
    summary:
      'Side view. Standing tall with dumbbells at the sides, the lifter steps forward and lowers until both knees are bent to about 90 degrees with the back knee just above the floor and the torso upright, then pushes up and brings the feet together before the next step.',
    keyframes: [
      { hip: [99, 102.6], torso: 2, head: 0, legs: [{ to: [96, ANKLE_Y], bend: KNEE }, { a: 182, b: 180 }], feet: [90, 90], arms: armsAngles(178, 176) },
      { hip: [96, 138], torso: 4, head: 2, legs: [{ to: [128, ANKLE_Y], bend: KNEE }, { a: 196, b: 288 }], feet: [90, 160], arms: armsAngles(178, 176) },
    ],
    behind: FLOOR_ONLY,
    middle: farSideDumbbell,
    front: sideDumbbells,
  },
  {
    exerciseId: 'step-up',
    view: 'side',
    timing: pingpong(0.9, 0.35),
    stills: [0, 2],
    summary:
      'Side view. With one foot flat on a box and dumbbells at the sides, the lifter drives through the top foot to stand tall on the box, bringing the trailing foot up beside it, then steps back down under control.',
    keyframes: [
      { hip: [94, 106], torso: 10, head: 6, legs: legsAt([124, 142], [88, ANKLE_Y]), feet: [90, 90], arms: armsAngles(178, 176) },
      { hip: [112, 82], torso: 8, head: 4, legs: legsAt([124, 142], [104, 156]), feet: [90, 120], arms: armsAngles(178, 176) },
      { hip: [127, 66.5], torso: 2, head: 0, legs: legsAt([124, 142], [121, 142]), feet: [90, 90], arms: armsAngles(178, 176) },
    ],
    behind: () => [floor(), box(108, 160, 148)],
    middle: farSideDumbbell,
    front: sideDumbbells,
  },
  {
    exerciseId: 'deadlift',
    view: 'side',
    timing: pingpong(1.3, 0.4),
    summary:
      'Side view. With the bar over the middle of the foot, shins touching it, hips hinged and the back flat, the lifter pushes the floor away and drives the hips forward to stand tall with hips and knees locked, the bar staying close to the legs, then lowers it the same way.',
    keyframes: [
      { hip: [66.5, 134.7], torso: 64, head: 72, legs: legsTo([96, ANKLE_Y]), arms: armsTo([103, 167], ELBOW_DOWN) },
      { hip: [100, 102.6], torso: 0, head: 2, legs: legsTo([96, ANKLE_Y]), arms: armsTo([101, 109.6], ELBOW_DOWN) },
    ],
    behind: FLOOR_ONLY,
    front: ({ joints }) => plate(joints.arms[0].end, 17),
  },
  {
    exerciseId: 'romanian-deadlift',
    view: 'side',
    timing: pingpong(1.3, 0.35),
    summary:
      'Side view. Standing tall with the bar at the thighs and soft knees, the lifter pushes the hips back with a flat back, sliding the bar down the legs to around knee or mid-shin height, then drives the hips forward to stand tall.',
    keyframes: [
      { hip: [100, 102.6], torso: 0, head: 0, legs: legsTo([96, ANKLE_Y]), arms: armsTo([101, 109.6], ELBOW_DOWN) },
      { hip: [63.2, 111.9], torso: 72, head: 78, legs: legsTo([96, ANKLE_Y]), arms: armsTo([104, 150], ELBOW_DOWN) },
    ],
    behind: FLOOR_ONLY,
    front: nearPlate,
  },
  {
    exerciseId: 'dumbbell-romanian-deadlift',
    view: 'side',
    timing: pingpong(1.3, 0.35),
    summary:
      'Side view. Standing tall with dumbbells in front of the thighs and soft knees, the lifter pushes the hips back with a flat back, lowering the dumbbells along the legs to around the knees, then drives the hips forward to stand tall.',
    keyframes: [
      { hip: [100, 102.6], torso: 0, head: 0, legs: legsTo([96, ANKLE_Y]), arms: armsTo([101, 109.6], ELBOW_DOWN) },
      { hip: [66, 110], torso: 63, head: 70, legs: legsTo([96, ANKLE_Y]), arms: armsTo([104, 141], ELBOW_DOWN) },
    ],
    behind: FLOOR_ONLY,
    front: frontDumbbells,
  },
  {
    exerciseId: 'hip-thrust',
    view: 'side',
    timing: pingpong(1.1, 0.45),
    summary:
      'Side view. Sitting on the floor with the upper back against a bench, feet flat and a barbell across the hips, the lifter drives the hips up until they are fully extended in line with the shoulders and knees, shins vertical and chin tucked, then lowers them.',
    keyframes: [hipThrust([62.7, 142.8], 304), hipThrust([64, 140], 272)],
    behind: () => [floor(), ...bench(8, 60, 146)],
    front: ({ joints }) => plate(along(joints.hip, joints.torsoAngle + 90, 12)),
  },
  {
    exerciseId: 'glute-bridge',
    view: 'side',
    timing: pingpong(1.0, 0.5),
    summary:
      'Side view. Lying on the back with the knees bent, feet flat and arms on the floor, the lifter squeezes the glutes to lift the hips until they are in line with the knees and shoulders, pauses, then lowers them.',
    keyframes: [
      { hip: [97, 173], torso: 270, head: 270, legs: legsTo([140, ANKLE_Y]), arms: armsAngles(90, 90) },
      { hip: [93.8, 155.4], torso: 248.3, head: 268, legs: legsTo([140, ANKLE_Y]), arms: armsAngles(92, 92) },
    ],
    behind: () => [floor(), mat(14, 180)],
  },
  {
    exerciseId: 'kettlebell-swing',
    view: 'side',
    timing: pingpong(0.75, 0.15),
    summary:
      'Side view. Hinged at the hips with a flat back and the kettlebell swung back between the legs, the lifter snaps the hips forward to stand tall, letting the straight arms float the bell up to chest height, then hinges again as it swings back down.',
    keyframes: [
      { hip: [70, 116], torso: 70, head: 76, legs: legsTo([96, ANKLE_Y]), arms: armsAngles(202, 202) },
      { hip: [100, 102.6], torso: 0, head: 0, legs: legsTo([96, ANKLE_Y]), arms: armsAngles(104, 104) },
    ],
    behind: FLOOR_ONLY,
    front: ({ joints }) => kettlebell(grip(joints.arms[0]), angleOf(sub(joints.arms[0].end, joints.arms[0].root))),
  },
  {
    exerciseId: 'leg-extension',
    view: 'side',
    timing: pingpong(1.0, 0.4),
    summary:
      'Side view. Seated on the machine with the knees bent about 90 degrees and the pad on the front of the lower shins, the lifter straightens the legs fully, pauses, then lowers the pad under control.',
    keyframes: [
      { hip: [90, 128], torso: 354, head: 0, legs: legsAngles(90, 178), feet: [88, 88], arms: armsAngles(178, 150) },
      { hip: [90, 128], torso: 354, head: 0, legs: legsAngles(90, 92), feet: [2, 2], arms: armsAngles(178, 150) },
    ],
    behind: () => [floor(), strut([76, 136], [71, 80], 10, 'pad'), seat([104, 138], 36, 8), strut([100, 142], [100, 184], 6), strut([128, 128], [128, 184], 4)],
    front: ({ joints }) => rollerPad(joints.legs[0], 1),
  },
  {
    exerciseId: 'leg-curl',
    view: 'side',
    timing: pingpong(1.0, 0.4),
    summary:
      'Side view. Lying face down on the machine with the legs straight and the pad on the back of the ankles, the lifter bends the knees to curl the heels toward the glutes, then lowers the pad under control.',
    keyframes: [
      { hip: [94, 137], torso: 90, head: 92, legs: legsAngles(270, 270), feet: [180, 180], arms: armsAngles(160, 100) },
      { hip: [94, 137], torso: 90, head: 92, legs: legsAngles(270, 400), feet: [310, 310], arms: armsAngles(160, 100) },
    ],
    behind: () => [floor(), ...bench(60, 160, 146)],
    front: ({ joints }) => rollerPad(joints.legs[0], -1),
  },
  {
    exerciseId: 'standing-calf-raise',
    view: 'side',
    timing: pingpong(0.8, 0.45),
    summary:
      'Side view. Standing with the balls of the feet on the edge of a step and the heels lowered below it, the lifter rises as high as possible onto the toes, pauses, then lowers the heels back below the step.',
    keyframes: [calfRaise(70), calfRaise(135)],
    behind: ({ joints }) => {
      const shoulder = joints.shoulder;
      return [floor(), box(104, 150, 168), strut([160, 184], [160, 4], 8), strut([160, shoulder[1] - 8], [shoulder[0], shoulder[1] - 8], 4)];
    },
    front: ({ joints }) => [seat([joints.shoulder[0], joints.shoulder[1] - 8], 18, 7)],
  },
  {
    exerciseId: 'hip-abduction-machine',
    view: 'front',
    timing: pingpong(1.0, 0.45),
    summary:
      'Front view. Seated on the machine with the knees together and the pads on the outside of the knees, the lifter pushes the knees apart as far as is comfortable, pauses, then brings them back together under control.',
    keyframes: [
      { hip: [100, 126], torso: 0, legs: bothSides(170, 182, { fa: 0.3, fb: 1 }), arms: bothSides(195, 175) },
      { hip: [100, 126], torso: 0, legs: bothSides(215, 186, { fa: 0.45, fb: 1 }), arms: bothSides(195, 175) },
    ],
    behind: () => [floor(), strut([100, 132], [100, 64], 36, 'pad'), seat([100, 134], 40, 9), strut([100, 140], [100, 184], 6)],
    front: ({ joints }) =>
      joints.legs.map((leg, i) => circle(add(leg.mid, [(i === 0 ? -1 : 1) * 7, 0]), 5.2, 'pad')),
  },
];
