/** Equipment for the exercise demos, drawn from simple shapes in the same view units as the figure. */
import { FLOOR_Y } from '@/features/exercises/demos/figure';
import { add, along, angleOf, sub, type Vec } from '@/features/exercises/demos/geometry';
import { capsule, circle, line, path, polygon, roundedRect } from '@/features/exercises/demos/shapes';
import type { Paint, Shape } from '@/features/exercises/demos/types';

export function floor(x1 = 6, x2 = 194, y = FLOOR_Y): Shape {
  return path(roundedRect(x1, y, x2 - x1, 2.4, 1.2), 'floor');
}

/** An exercise mat on the floor. */
export function mat(x1: number, x2: number, y = FLOOR_Y): Shape {
  return path(roundedRect(x1, y - 2.6, x2 - x1, 3, 1.5), 'pad');
}

/** A flat bench whose pad top is at `top`. */
export function bench(x1: number, x2: number, top: number, floorY = FLOOR_Y): Shape[] {
  const legH = floorY - top - 7;
  return [
    path(roundedRect(x1 + 6, top + 7, 4, legH, 1.5), 'frame'),
    path(roundedRect(x2 - 10, top + 7, 4, legH, 1.5), 'frame'),
    path(roundedRect(x1 + 2, floorY - 3, 12, 3, 1.5), 'frame'),
    path(roundedRect(x2 - 14, floorY - 3, 12, 3, 1.5), 'frame'),
    path(roundedRect(x1, top, x2 - x1, 7.5, 3.5), 'pad'),
  ];
}

/**
 * An adjustable bench: a seat from `seatX1` to `seatX2`, and a back pad rising from `pivot` at
 * `angle` (degrees clockwise from up; 0 is upright, 90 is flat).
 */
export function inclineBench(seatX1: number, seatX2: number, top: number, pivot: Vec, angle: number, padLength: number): Shape[] {
  const padEnd = along(pivot, angle, padLength);
  const strut = along(pivot, angle, padLength * 0.55);
  return [
    path(roundedRect(seatX1 + 6, top + 7, 4, FLOOR_Y - top - 7, 1.5), 'frame'),
    path(capsule(strut, [strut[0] + 14 * Math.sign(strut[0] - pivot[0] || 1), FLOOR_Y - 2], 2, 2), 'frame'),
    path(roundedRect(seatX1 + 2, FLOOR_Y - 3, seatX2 - seatX1 + 14, 3, 1.5), 'frame'),
    path(roundedRect(seatX1, top, seatX2 - seatX1, 7.5, 3.5), 'pad'),
    path(capsule(pivot, padEnd, 4, 4), 'pad'),
  ];
}

/** A plyo box or step. */
export function box(x1: number, x2: number, top: number): Shape {
  return path(roundedRect(x1, top, x2 - x1, FLOOR_Y - top, 3), 'pad');
}

/** A barbell seen end-on (side view): the near plate around the bar. */
export function plate(center: Vec, r = 15): Shape[] {
  return [circle(center, r, 'metalDark'), circle(center, r * 0.68, 'metal'), circle(center, 2.4, 'bar')];
}

/** A barbell seen from the front or back: the bar across with a plate at each end. */
export function barbellAcross(center: Vec, halfWidth = 48, plateR = 15, angle = 90): Shape[] {
  const a = along(center, angle, -halfWidth);
  const b = along(center, angle, halfWidth);
  const plateAt = (p: Vec) => path(capsule(along(p, angle, -2.5), along(p, angle, 2.5), plateR * 0.24, plateR * 0.24), 'metalDark');
  const tall = (p: Vec) => path(capsule(along(p, angle + 90, plateR), along(p, angle - 90, plateR), 3, 3), 'metalDark');
  return [line(a, b, 'bar', 2.4), tall(along(center, angle, -halfWidth + 6)), tall(along(center, angle, halfWidth - 6)), plateAt(a), plateAt(b)];
}

/** A dumbbell seen end-on (side view) or a hex dumbbell head. */
export function dumbbell(center: Vec, r = 6.4): Shape[] {
  return [circle(center, r, 'metalDark'), circle(center, r * 0.45, 'metal')];
}

/** A dumbbell seen side-on: handle along `angle` with a head at each end. */
export function dumbbellLong(center: Vec, angle: number): Shape[] {
  const a = along(center, angle, -7);
  const b = along(center, angle, 7);
  return [line(a, b, 'bar', 2.4), path(capsule(along(a, angle, -2.5), along(a, angle, 1.5), 5.2, 5.2), 'metalDark'), path(capsule(along(b, angle, -1.5), along(b, angle, 2.5), 5.2, 5.2), 'metalDark')];
}

/** A kettlebell hanging from the hand. `down` is the direction from the handle to the bell. */
export function kettlebell(hand: Vec, down = 180): Shape[] {
  const bell = along(hand, down, 9.5);
  return [path(capsule(along(hand, down, 1), along(hand, down, 5), 4.2, 4.2), null, { stroke: 'metalDark', width: 2.2 }), circle(bell, 7.8, 'metalDark'), circle(along(bell, down + 180, 2.5), 2.2, 'metal')];
}

/** A pull-up bar seen end-on, with its frame. */
export function pullUpBar(bar: Vec, postX: number): Shape[] {
  return [
    path(roundedRect(postX - 2.5, bar[1] - 8, 5, FLOOR_Y - bar[1] + 8, 2), 'frame'),
    path(capsule([postX, bar[1] - 6], [bar[0], bar[1] - 6], 2, 2), 'frame'),
    line([bar[0], bar[1] - 6], bar, 'frame', 2),
    circle(bar, 3, 'bar'),
  ];
}

/** A cable tower: the column with its weight stack, standing at `x`. */
export function cableTower(x: number, top = 18): Shape[] {
  return [
    path(roundedRect(x - 6, top, 12, FLOOR_Y - top, 3), 'frame'),
    path(roundedRect(x - 4, FLOOR_Y - 46, 8, 40, 1.5), 'metalDark'),
  ];
}

export function pulley(at: Vec): Shape[] {
  return [circle(at, 4.4, 'metal'), circle(at, 1.6, 'metalDark')];
}

/** The cable from a pulley to the hands. */
export function cable(from: Vec, to: Vec): Shape {
  return line(from, to, 'cable', 1.4);
}

/** A cable handle or stirrup at the hand. */
export function handle(at: Vec, angle = 90): Shape {
  return path(capsule(along(at, angle, -4), along(at, angle, 4), 1.8, 1.8), 'bar');
}

/** A straight lat-pulldown or pushdown bar seen end-on. */
export function barEnd(at: Vec): Shape {
  return circle(at, 2.6, 'bar');
}

/** A rope attachment: two short strands hanging from the cable end toward the hands. */
export function rope(from: Vec, to: Vec): Shape[] {
  const angle = angleOf(sub(to, from));
  return [path(capsule(from, add(to, [0, 0]), 1.8, 2.4), 'metalDark'), circle(along(to, angle, 1.5), 2.6, 'metalDark')];
}

/** A seat pad (machines, bikes). */
export function seat(center: Vec, width = 22, thickness = 6, angle = 90): Shape {
  return path(capsule(along(center, angle, -width / 2), along(center, angle, width / 2), thickness / 2, thickness / 2), 'pad');
}

/** A machine frame member between two points. */
export function strut(a: Vec, b: Vec, width = 4, paint: Paint = 'frame'): Shape {
  return path(capsule(a, b, width / 2, width / 2), paint);
}

/** A filled polygon in a given role colour. */
export function block(points: readonly Vec[], paint: Paint): Shape {
  return path(polygon(points), paint);
}
