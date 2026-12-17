import type { Vec } from '@/features/exercises/demos/geometry';

/**
 * Side views face right. Front views face the viewer; back views show the figure from behind
 * (used where the working muscles are on the back, such as a rear-delt fly).
 */
export type DemoView = 'side' | 'front' | 'back';

/**
 * A limb is posed either by angles (forward kinematics: `a` for the upper bone, `b` for the lower
 * one) or by where its end must be (inverse kinematics: `to`, with `bend` choosing which way the
 * knee or elbow points). A limb keeps the same kind in every keyframe of a demo.
 */
export type LimbSpec = ({ readonly a: number; readonly b: number } | { readonly to: Vec; readonly bend: 1 | -1 }) & {
  /**
   * Foreshortening of the upper (`fa`) and lower (`fb`) bone, 0–1: how long the bone looks when it
   * points partly toward or away from the viewer (elbows flaring out during a press, seen from the
   * side). Defaults to 1. A demo that uses it sets it in every keyframe.
   */
  readonly fa?: number;
  readonly fb?: number;
};

/** One pose. Index 0 of each pair is the near limb (side view) or the screen-left limb (front/back). */
export interface Keyframe {
  /** Hip joint centre. */
  readonly hip: Vec;
  /** Direction of the spine, hip to shoulders. */
  readonly torso: number;
  /** Direction of the neck and head. Defaults to the torso's. */
  readonly head?: number;
  readonly legs: readonly [LimbSpec, LimbSpec];
  readonly arms: readonly [LimbSpec, LimbSpec];
  /** Ankle-to-toe direction. Defaults to 90 (flat, pointing forward) in side view. */
  readonly feet?: readonly [number, number];
  /** Wrist-to-knuckle direction. Defaults to continuing the forearm. */
  readonly hands?: readonly [number, number];
  /** Shortens the torso in front and back views when the figure leans toward or away from us. */
  readonly torsoScale?: number;
  /** Scales the neck (0.2 to 1.5): below 1 when the shoulders shrug up toward the ears. */
  readonly neck?: number;
  /** Extra animated values for equipment (pedal angle, rope phase…). */
  readonly params?: Readonly<Record<string, number>>;
}

export interface Limb {
  readonly root: Vec;
  readonly mid: Vec;
  readonly end: Vec;
  /** Toe or knuckles. */
  readonly tip: Vec;
}

/** A solved pose: where every joint is. */
export interface Joints {
  readonly view: DemoView;
  readonly hip: Vec;
  readonly shoulder: Vec;
  readonly neckTop: Vec;
  readonly head: Vec;
  readonly torsoAngle: number;
  readonly headAngle: number;
  readonly torsoScale: number;
  readonly legs: readonly [Limb, Limb];
  readonly arms: readonly [Limb, Limb];
  readonly params: Readonly<Record<string, number>>;
}

/** Colours are named by role; the renderer picks the theme's value for each. */
export type Paint =
  | 'body'
  | 'bodyFar'
  | 'bodyLine'
  | 'primary'
  | 'secondary'
  | 'metal'
  | 'metalDark'
  | 'bar'
  | 'pad'
  | 'frame'
  | 'floor'
  | 'cable'
  | 'water'
  /** The colour behind the figure, used as a thin outline that separates overlapping parts. */
  | 'gap';

export type Shape =
  | {
      readonly kind: 'path';
      readonly d: string;
      readonly fill: Paint | null;
      readonly stroke?: Paint;
      readonly width?: number;
      readonly opacity?: number;
    }
  | {
      readonly kind: 'circle';
      readonly cx: number;
      readonly cy: number;
      readonly r: number;
      readonly fill: Paint | null;
      readonly stroke?: Paint;
      readonly width?: number;
      readonly opacity?: number;
    };

/** How the movement plays. */
export interface DemoTiming {
  /**
   * `pingpong` plays the keyframes forward and back (start → end → start), holding briefly at each
   * end. `cycle` loops them in order and returns to the first (running, cycling, rowing).
   */
  readonly kind: 'pingpong' | 'cycle';
  /** Seconds for each step from one keyframe to the next. */
  readonly step: number;
  /** Seconds to hold at the first and last keyframe (pingpong only). */
  readonly hold?: number;
}

export interface DemoContext {
  readonly joints: Joints;
  /** Position in the loop, 0–1, for equipment that moves on its own (a jump rope). */
  readonly phase: number;
}

export interface ExerciseDemo {
  readonly exerciseId: string;
  readonly view: DemoView;
  readonly keyframes: readonly Keyframe[];
  /** Keyframes shown as the two still images. Defaults to the first and the last. */
  readonly stills?: readonly [number, number];
  /** Captions for the stills. Defaults to "Start" and "End". */
  readonly stillLabels?: readonly [string, string];
  readonly timing: DemoTiming;
  /** Equipment drawn behind the figure (benches, machines, the floor). */
  readonly behind?: (ctx: DemoContext) => readonly Shape[];
  /** Equipment drawn between the far and near limbs (a bar the far hand holds). */
  readonly middle?: (ctx: DemoContext) => readonly Shape[];
  /** Equipment drawn in front of the figure (plates on the near side, dumbbells in the near hand). */
  readonly front?: (ctx: DemoContext) => readonly Shape[];
  /** Spoken description of the movement for screen readers. */
  readonly summary: string;
}
