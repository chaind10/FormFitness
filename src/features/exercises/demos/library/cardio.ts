/** Cardio demos: loops that play continuously rather than start → end. */
import { add, along, dir, scale, type Vec } from '@/features/exercises/demos/geometry';
import { block, cable, floor, handle, seat, strut } from '@/features/exercises/demos/props';
import { circlePath, path, roundedRect } from '@/features/exercises/demos/shapes';
import type { DemoContext, ExerciseDemo, Keyframe, Shape } from '@/features/exercises/demos/types';
import { armsAngles, armsAt, armsTo, cycle, ELBOW_DOWN, grip, KNEE, legsAt, otherSide } from '@/features/exercises/demos/library/helpers';
import { runCycle, walkCycle } from '@/features/exercises/demos/library/gait';

const STRIDE_LABELS = ['Stride', 'Opposite stride'] as const;

/* Treadmill: the stride drawn on a deck 12 units above the floor. */
const DECK = 12;
function treadmill(): Shape[] {
  return [
    floor(),
    path(roundedRect(26, 184 - DECK, 146, DECK - 2, 4), 'frame'),
    path(roundedRect(30, 184 - DECK - 1, 138, 3, 1.5), 'pad'),
    strut([168, 180], [156, 92], 5),
    strut([156, 94], [128, 98], 4),
    path(roundedRect(146, 80, 22, 12, 3), 'metalDark'),
  ];
}

/* Bikes: pedals on a 12-unit crank around the bottom bracket; the ball of the foot sits on the pedal. */
const CRANK = 12;
const PEDAL_TO_ANKLE: Vec = [-9, -5];
function pedalCycle(bb: Vec, base: Omit<Keyframe, 'legs' | 'feet'>): readonly Keyframe[] {
  return [0, 45, 90, 135, 180, 225, 270, 315].map((angle) => {
    const near = add(along(bb, angle, CRANK), PEDAL_TO_ANKLE);
    const far = add(along(bb, angle + 180, CRANK), PEDAL_TO_ANKLE);
    return { ...base, legs: legsAt(near, far, KNEE), feet: [100, 100] };
  });
}
function cranks(bb: Vec) {
  const crank = (ctx: DemoContext, i: 0 | 1): Shape => strut(bb, add(ctx.joints.legs[i].end, scale(PEDAL_TO_ANKLE, -1)), 3, 'metalDark');
  return { middle: (ctx: DemoContext) => [crank(ctx, 1)], front: (ctx: DemoContext) => [crank(ctx, 0), path(circlePath(bb, 4), 'metal')] };
}
const wheel = (center: Vec, r: number): Shape => path(circlePath(center, r), null, { stroke: 'frame', width: 3 });

/* Road bike. */
const ROAD_BB: Vec = [104, 162];
const roadCranks = cranks(ROAD_BB);

/* Stationary bike. */
const BIKE_BB: Vec = [100, 160];
const bikeCranks = cranks(BIKE_BB);

/* Rowing machine: feet strapped at (146, 160), the seat slides on the rail. */
const ROW_FEET: Vec = [146, 160];
const FLYWHEEL: Vec = [176, 138];
function stroke(hipX: number, torso: number, head: number, hand: Vec): Keyframe {
  return { hip: [hipX, 158], torso, head, legs: legsAt(ROW_FEET, [ROW_FEET[0] - 3, ROW_FEET[1]], KNEE), feet: [45, 45], arms: armsTo(hand, ELBOW_DOWN) };
}

/* Swimming (front crawl): one arm strokes while the other recovers, half a cycle apart. */
const SWIM_ARMS: readonly (readonly [number, number])[] = [
  [88, 90],
  [130, 175],
  [180, 215],
  [245, 265],
  [330, 200],
  [400, 120],
];
const SURFACE = 104;
const swimFrames: readonly Keyframe[] = SWIM_ARMS.map((near, i) => {
  const far = SWIM_ARMS[(i + 3) % SWIM_ARMS.length]!;
  const kick = i % 2 === 0;
  return {
    hip: [90, 113],
    torso: 88,
    head: 96,
    legs: [kick ? { a: 266, b: 268 } : { a: 276, b: 284 }, kick ? { a: 276, b: 284 } : { a: 266, b: 268 }],
    feet: [266, 266],
    arms: [
      { a: near[0], b: near[1] },
      { a: far[0], b: far[1] },
    ],
  };
});

/* Stair climber: one foot on a higher step, the other pushing down. */
const stepUp: Keyframe = { hip: [100, 102], torso: 10, head: 4, legs: legsAt([118, 148], [96, 172]), feet: [90, 90], arms: armsTo([128, 100], ELBOW_DOWN) };
const stepPush: Keyframe = { hip: [102, 96], torso: 10, head: 4, legs: legsAt([118, 160], [100, 158]), feet: [90, 110], arms: armsTo([128, 100], ELBOW_DOWN) };

/* Elliptical: the pedals travel round a flat ellipse; the handles move opposite the feet. */
const ELLIPSE_C: Vec = [104, 162];
const ellipticalFrames: readonly Keyframe[] = [0, 90, 180, 270].map((angle) => {
  const point = (a: number): Vec => [ELLIPSE_C[0] + 18 * Math.cos((a * Math.PI) / 180), ELLIPSE_C[1] + 7 * Math.sin((a * Math.PI) / 180) - 6];
  const handX = (a: number) => 126 - 9 * Math.cos((a * Math.PI) / 180);
  return {
    hip: [96, 92 - 2 * Math.sin((angle * Math.PI) / 180)],
    torso: 6,
    head: 2,
    legs: legsAt(point(angle), point(angle + 180)),
    feet: [96, 96],
    arms: armsAt([handX(angle), 82], [handX(angle + 180), 82], ELBOW_DOWN),
  };
});

/* Jump rope: small hops on the balls of the feet; the rope turns once per loop. */
const ropeLanding: Keyframe = { hip: [100, 104], torso: 4, head: 0, legs: legsAt([97, 174], [95, 174]), feet: [118, 118], arms: armsAngles(172, 118) };
const ropeAir: Keyframe = { hip: [100, 96], torso: 3, head: 0, legs: legsAt([98, 166], [96, 166]), feet: [140, 140], arms: armsAngles(172, 118) };
function jumpRope({ joints, phase }: DemoContext): Shape[] {
  const hand = grip(joints.arms[0]);
  const angle = phase * 360;
  const far = along([100, 100], angle, 86);
  const c1 = add(far, scale(dir(angle + 90), 34));
  const c2 = add(far, scale(dir(angle - 90), 34));
  const fmt = (p: Vec) => `${Math.round(p[0] * 10) / 10} ${Math.round(p[1] * 10) / 10}`;
  return [path(`M${fmt(hand)} C${fmt(c1)} ${fmt(c2)} ${fmt(hand)}`, null, { stroke: 'cable', width: 1.6 }), handle(hand, 0)];
}

export const CARDIO_DEMOS: readonly ExerciseDemo[] = [
  {
    exerciseId: 'running',
    view: 'side',
    stillLabels: STRIDE_LABELS,
    stills: [0, 2],
    timing: cycle(0.18),
    summary:
      'Side view. Running tall with a slight forward lean from the ankles, relaxed shoulders and elbows bent about 90 degrees, the runner lands with the foot under the hips and swings the arms opposite the legs.',
    keyframes: runCycle(),
    behind: () => [floor()],
  },
  {
    exerciseId: 'treadmill',
    view: 'side',
    stillLabels: STRIDE_LABELS,
    stills: [0, 2],
    timing: cycle(0.3),
    summary:
      'Side view. Walking in the middle of the treadmill belt with an upright posture and a natural arm swing, landing each foot under the hips rather than reaching forward, hands free of the rails.',
    keyframes: walkCycle('swing', DECK, 96),
    behind: treadmill,
  },
  {
    exerciseId: 'walking',
    view: 'side',
    stillLabels: STRIDE_LABELS,
    stills: [0, 2],
    timing: cycle(0.3),
    summary: 'Side view. Walking tall with relaxed shoulders, the walker lands on the heel, rolls through to the toes and swings the arms opposite the legs.',
    keyframes: walkCycle('swing'),
    behind: () => [floor()],
  },
  {
    exerciseId: 'cycling',
    view: 'side',
    stillLabels: ['Pedal stroke', 'Opposite stroke'],
    stills: [0, 4],
    timing: cycle(0.1),
    summary:
      'Side view. Seated on a road bike with the hands on the hoods, a flat back and slightly bent elbows, the rider pedals in smooth circles with the knee slightly bent at the bottom of each stroke.',
    keyframes: pedalCycle(ROAD_BB, { hip: [84, 96], torso: 58, head: 40, arms: armsTo([146, 98], ELBOW_DOWN) }),
    behind: () => [
      floor(),
      wheel([50, 156], 28),
      wheel([160, 156], 28),
      strut(ROAD_BB, [50, 156], 3),
      strut([86, 106], [50, 156], 3),
      strut(ROAD_BB, [86, 106], 3.4),
      strut([86, 106], [142, 104], 3.4),
      strut([142, 106], ROAD_BB, 3.6),
      strut([142, 102], [160, 156], 3),
      strut([142, 102], [146, 96], 3),
      seat([82, 103], 16, 4),
    ],
    middle: roadCranks.middle,
    front: roadCranks.front,
  },
  {
    exerciseId: 'stationary-bike',
    view: 'side',
    stillLabels: ['Pedal stroke', 'Opposite stroke'],
    stills: [0, 4],
    timing: cycle(0.11),
    summary:
      'Side view. Seated on the bike with the saddle set so the knee stays slightly bent at the bottom of the stroke, hands resting on the handlebars and the torso tall, the rider pedals in smooth circles.',
    keyframes: pedalCycle(BIKE_BB, { hip: [80, 98], torso: 28, head: 10, arms: armsTo([136, 84], ELBOW_DOWN) }),
    behind: () => [
      floor(),
      strut([40, 182], [170, 182], 6),
      strut([78, 106], [96, 182], 7),
      strut([138, 182], [134, 86], 7),
      strut([134, 86], [138, 84], 4),
      path(circlePath([140, 150], 20), 'frame'),
      path(circlePath([140, 150], 8), 'metalDark'),
      seat([78, 106], 18, 5),
    ],
    middle: bikeCranks.middle,
    front: bikeCranks.front,
  },
  {
    exerciseId: 'rowing-machine',
    view: 'side',
    stillLabels: ['Catch', 'Finish'],
    stills: [0, 2],
    timing: cycle(0.45),
    summary:
      'Side view. From the catch with shins vertical and arms straight, the rower pushes with the legs, then swings the torso back slightly and pulls the handle to the lower ribs at the finish, before reversing the order back to the catch: arms, body, then knees.',
    keyframes: [
      stroke(104, 30, 20, [168, 134]),
      stroke(84, 10, 6, [138, 134]),
      stroke(74, 340, 350, [80, 132]),
      stroke(80, 15, 10, [136, 134]),
    ],
    behind: ({ joints }) => [
      floor(),
      strut([20, 174], [184, 174], 5),
      strut([24, 174], [24, 184], 5),
      strut([176, 150], [176, 184], 6),
      path(circlePath([176, 146], 14), 'frame'),
      strut([140, 172], [156, 146], 7, 'pad'),
      seat([joints.hip[0], joints.hip[1] + 10], 20, 6),
      cable(FLYWHEEL, grip(joints.arms[0])),
    ],
    front: ({ joints }) => [handle(grip(joints.arms[0]), 0)],
  },
  {
    exerciseId: 'swimming',
    view: 'side',
    stillLabels: ['Reach', 'Pull'],
    stills: [0, 2],
    timing: cycle(0.32),
    summary:
      'Side view. Swimming front crawl with the body long and flat near the surface and the face in the water, one arm pulls under the body to the hip while the other recovers over the water, with a steady flutter kick.',
    keyframes: swimFrames,
    front: () => [block([[0, SURFACE], [200, SURFACE], [200, 200], [0, 200]], 'water'), strut([0, SURFACE], [200, SURFACE], 1.2, 'water')],
  },
  {
    exerciseId: 'stair-climber',
    view: 'side',
    stillLabels: STRIDE_LABELS,
    stills: [0, 2],
    timing: cycle(0.36),
    summary:
      'Side view. Standing tall on the moving steps with a light grip on the rails, the climber pushes through the whole foot of the higher step while the other foot steps up, without leaning on the rails.',
    keyframes: [stepUp, stepPush, otherSide(stepUp), otherSide(stepPush)],
    behind: () => [
      floor(),
      block([[80, 184], [80, 172 + 6], [108, 178], [108, 154], [150, 154], [150, 184]], 'pad'),
      strut([150, 184], [150, 96], 6),
      strut([150, 100], [124, 100], 4),
    ],
  },
  {
    exerciseId: 'elliptical',
    view: 'side',
    stillLabels: STRIDE_LABELS,
    stills: [0, 2],
    timing: cycle(0.32),
    summary:
      'Side view. Standing tall on the pedals and holding the moving handles, the user pushes and pulls the handles in time with the legs while the feet follow a smooth oval path, heels staying down.',
    keyframes: ellipticalFrames,
    behind: () => [floor(), strut([30, 182], [170, 182], 6), path(circlePath([44, 164], 16), 'frame'), strut([160, 182], [150, 70], 6), path(roundedRect(140, 62, 22, 12, 3), 'metalDark')],
    middle: ({ joints }) => [strut([ELLIPSE_C[0], 182], add(joints.legs[1].end, [6, 6]), 3, 'metalDark'), strut([150, 100], grip(joints.arms[1]), 3)],
    front: ({ joints }) => [strut(add(joints.legs[0].end, [-14, 8]), add(joints.legs[0].end, [10, 8]), 4, 'metalDark'), strut([150, 100], grip(joints.arms[0]), 3)],
  },
  {
    exerciseId: 'jump-rope',
    view: 'side',
    stillLabels: ['Land', 'Hop'],
    timing: cycle(0.25),
    summary:
      'Side view. Standing tall with the elbows close to the sides, the jumper turns the rope with the wrists and makes small, quick hops on the balls of the feet, just high enough for the rope to pass underneath.',
    keyframes: [ropeLanding, ropeAir],
    behind: () => [floor()],
    front: jumpRope,
  },
];
