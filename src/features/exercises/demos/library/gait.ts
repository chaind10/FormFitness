/** Walking and running strides, drawn in place (as on a treadmill). Side view, facing right. */
import type { Keyframe, LimbSpec } from '@/features/exercises/demos/types';
import { otherSide } from '@/features/exercises/demos/library/helpers';

type Arms = readonly [LimbSpec, LimbSpec];

/**
 * Four keyframes of a walking stride: near foot landing, passing, far foot landing, passing.
 * `arms` swing opposite the legs, or hang still for a loaded carry. `lift` raises the whole figure.
 */
export function walkCycle(arms: 'swing' | 'carry', lift = 0, hipX = 100): readonly Keyframe[] {
  const still: Arms = [
    { a: 180, b: 178 },
    { a: 180, b: 178 },
  ];
  const landing: Keyframe = {
    hip: [hipX, 104 - lift],
    torso: arms === 'carry' ? 0 : 3,
    head: 0,
    legs: [
      { a: 160, b: 172 },
      { a: 196, b: 222 },
    ],
    feet: [80, 126],
    arms:
      arms === 'carry'
        ? still
        : [
            { a: 198, b: 190 },
            { a: 162, b: 148 },
          ],
  };
  const passing: Keyframe = {
    hip: [hipX, 101.5 - lift],
    torso: landing.torso,
    head: 0,
    legs: [
      { a: 178, b: 182 },
      { a: 170, b: 230 },
    ],
    feet: [90, 120],
    arms:
      arms === 'carry'
        ? still
        : [
            { a: 180, b: 172 },
            { a: 180, b: 172 },
          ],
  };
  return [landing, passing, otherSide(landing), otherSide(passing)];
}

/** Four keyframes of a running stride, with bent arms driving opposite the legs. */
export function runCycle(lift = 0, hipX = 100): readonly Keyframe[] {
  const contact: Keyframe = {
    hip: [hipX, 106 - lift],
    torso: 8,
    head: 4,
    legs: [
      { a: 155, b: 175 },
      { a: 205, b: 250 },
    ],
    feet: [85, 150],
    arms: [
      { a: 215, b: 125 },
      { a: 150, b: 60 },
    ],
  };
  const midStance: Keyframe = {
    hip: [hipX, 104 - lift],
    torso: 8,
    head: 4,
    legs: [
      { a: 175, b: 195 },
      { a: 150, b: 240 },
    ],
    feet: [90, 120],
    arms: [
      { a: 185, b: 95 },
      { a: 185, b: 95 },
    ],
  };
  return [contact, midStance, otherSide(contact), otherSide(midStance)];
}
