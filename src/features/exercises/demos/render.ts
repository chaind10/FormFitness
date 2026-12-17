/** Turns a demo and a moment in time into the list of shapes to draw, and colours them per theme. */
import { drawFigure, solvePose, type MuscleSet } from '@/features/exercises/demos/figure';
import { sampleDemo } from '@/features/exercises/demos/timeline';
import type { ExerciseDemo, Keyframe, Paint, Shape } from '@/features/exercises/demos/types';
import type { Exercise, Muscle } from '@/features/exercises/types';
import type { ColorScheme } from '@/theme/tokens';

/** The view box every demo is drawn in. */
export const DEMO_SIZE = 200;

export function musclesOf(exercise: Pick<Exercise, 'primaryMuscles' | 'secondaryMuscles'>): MuscleSet {
  const primary = new Set<Muscle>(exercise.primaryMuscles);
  return { primary, secondary: new Set(exercise.secondaryMuscles.filter((m) => !primary.has(m))) };
}

function shapesFor(demo: ExerciseDemo, keyframe: Keyframe, phase: number, muscles: MuscleSet): Shape[] {
  const joints = solvePose(keyframe, demo.view);
  const layers = drawFigure(joints, muscles);
  const ctx = { joints, phase };
  return [
    ...(demo.behind?.(ctx) ?? []),
    ...layers.far,
    ...(demo.middle?.(ctx) ?? []),
    ...layers.body,
    ...layers.near,
    ...(demo.front?.(ctx) ?? []),
  ];
}

/** Shapes for the moment `time` seconds into the demo's loop. */
export function renderFrame(demo: ExerciseDemo, time: number, muscles: MuscleSet): Shape[] {
  const { keyframe, phase } = sampleDemo(demo, time);
  return shapesFor(demo, keyframe, phase, muscles);
}

/** The keyframe indexes shown as still images: start and end. */
export function stillIndexes(demo: ExerciseDemo): readonly [number, number] {
  return demo.stills ?? [0, demo.keyframes.length - 1];
}

/** Shapes for one keyframe, drawn exactly as authored (used for the start and end images). */
export function renderKeyframe(demo: ExerciseDemo, index: number, muscles: MuscleSet): Shape[] {
  const count = demo.keyframes.length;
  const i = Math.min(Math.max(Math.round(index), 0), count - 1);
  const keyframe = demo.keyframes[i]!;
  return shapesFor(demo, keyframe, count > 1 ? i / count : 0, muscles);
}

/**
 * Colours for each role. The figure is a mid-tone so the accent muscles stand out on it, and it
 * stays visible on both the dark and the light surfaces; the muscle names are always written out
 * as well, so colour is never the only cue.
 */
export function demoPalette(scheme: ColorScheme, background: string): Record<Paint, string> {
  if (scheme === 'light') {
    return {
      body: '#8E978A',
      bodyFar: '#B9C0B4',
      bodyLine: '#869083',
      primary: '#7DB31E',
      secondary: '#B4D97A',
      metal: '#8A9386',
      metalDark: '#4A5247',
      bar: '#5A6357',
      pad: '#D5DAD0',
      frame: '#B5BCB0',
      floor: '#C9CFC4',
      cable: '#5A6357',
      water: 'rgba(10, 126, 164, 0.16)',
      gap: background,
    };
  }
  return {
    body: '#7D8679',
    bodyFar: '#4D554A',
    bodyLine: '#737C6F',
    primary: '#C8F86B',
    secondary: '#93B556',
    metal: '#6A7366',
    metalDark: '#3B4239',
    bar: '#A0A99D',
    pad: '#343B32',
    frame: '#454D43',
    floor: '#3A4238',
    cable: '#A0A99D',
    water: 'rgba(139, 200, 237, 0.16)',
    gap: background,
  };
}

const escape = (s: string) => s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!);

/** Standalone SVG markup, for the review sheet and tests. */
export function toSvgMarkup(shapes: readonly Shape[], palette: Record<Paint, string>, size = DEMO_SIZE, title?: string): string {
  const paint = (p: Paint | null | undefined) => (p ? palette[p] : 'none');
  const body = shapes
    .map((s) => {
      const common = `fill="${paint(s.fill)}"${s.stroke ? ` stroke="${paint(s.stroke)}" stroke-width="${s.width ?? 1}" stroke-linecap="round" stroke-linejoin="round"` : ''}${
        s.opacity !== undefined ? ` opacity="${s.opacity}"` : ''
      }`;
      return s.kind === 'path' ? `<path d="${s.d}" ${common}/>` : `<circle cx="${s.cx}" cy="${s.cy}" r="${s.r}" ${common}/>`;
    })
    .join('');
  const label = title ? `<title>${escape(title)}</title>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DEMO_SIZE} ${DEMO_SIZE}" width="${size}" height="${size}" role="img">${label}${body}</svg>`;
}
