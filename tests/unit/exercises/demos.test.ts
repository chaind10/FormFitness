import { EXERCISE_CATALOG } from '@/features/exercises/catalog/exercises';
import { BONES, solvePose } from '@/features/exercises/demos/figure';
import { angleOf, distance, solveTwoBone, type Vec } from '@/features/exercises/demos/geometry';
import { ALL_DEMOS, demoFor } from '@/features/exercises/demos/library';
import { demoPalette, musclesOf, renderFrame, renderKeyframe, stillIndexes, toSvgMarkup } from '@/features/exercises/demos/render';
import { loopDuration, mixKeyframes, nearestTurn, sampleDemo } from '@/features/exercises/demos/timeline';
import type { ExerciseDemo, Keyframe, LimbSpec, Paint } from '@/features/exercises/demos/types';

const PAINTS: readonly Paint[] = ['body', 'bodyFar', 'bodyLine', 'primary', 'secondary', 'metal', 'metalDark', 'bar', 'pad', 'frame', 'floor', 'cable', 'water', 'gap'];

const limbMode = (l: LimbSpec) => ('to' in l ? 'ik' : 'angles');
const limbKeys = (l: LimbSpec) => Object.keys(l).sort().join(',');
const optionalKeys = (k: Keyframe) => (['head', 'feet', 'hands', 'torsoScale', 'neck', 'params'] as const).filter((key) => k[key] !== undefined).join(',');
const scaleOf = (f: number | undefined) => (f === undefined ? 1 : Math.min(Math.max(f, 0.2), 1));
const isFiniteVec = (v: Vec) => Number.isFinite(v[0]) && Number.isFinite(v[1]);

/** Times spread over the whole loop, ends included. */
function samples(demo: ExerciseDemo, count = 48): number[] {
  const total = loopDuration(demo);
  return Array.from({ length: count + 1 }, (_, i) => (total * i) / count);
}

describe('exercise demo library', () => {
  it('has exactly one demo for every built-in exercise and none for unknown ids', () => {
    const ids = ALL_DEMOS.map((d) => d.exerciseId);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(EXERCISE_CATALOG.map((e) => e.id).sort());
    expect(demoFor('back-squat')?.exerciseId).toBe('back-squat');
    expect(demoFor('my-custom-exercise')).toBeUndefined();
    expect(demoFor('')).toBeUndefined();
  });

  describe.each(ALL_DEMOS.map((d) => [d.exerciseId, d] as const))('%s', (_id, demo) => {
    it('is well formed', () => {
      expect(demo.keyframes.length).toBeGreaterThanOrEqual(2);
      expect(demo.timing.step).toBeGreaterThan(0);
      expect(demo.timing.hold ?? 0).toBeGreaterThanOrEqual(0);
      expect(loopDuration(demo)).toBeGreaterThan(0.4);
      expect(loopDuration(demo)).toBeLessThan(10);
      const [a, b] = stillIndexes(demo);
      expect(a).not.toBe(b);
      for (const i of [a, b]) {
        expect(Number.isInteger(i) && i >= 0 && i < demo.keyframes.length).toBe(true);
      }
      expect(demo.summary).toMatch(new RegExp(`^${demo.view === 'side' ? 'Side' : demo.view === 'front' ? 'Front' : 'Back'} view\\. `));
      expect(demo.summary.length).toBeLessThan(400);
      for (const label of demo.stillLabels ?? []) expect(label.trim().length).toBeGreaterThan(0);
    });

    it('keeps the same limb modes and optional values in every keyframe, so blending is well defined', () => {
      const [first, ...rest] = demo.keyframes;
      for (const k of rest) {
        expect(optionalKeys(k)).toBe(optionalKeys(first!));
        for (const i of [0, 1] as const) {
          expect(limbMode(k.legs[i])).toBe(limbMode(first!.legs[i]));
          expect(limbMode(k.arms[i])).toBe(limbMode(first!.arms[i]));
          expect(limbKeys(k.legs[i])).toBe(limbKeys(first!.legs[i]));
          expect(limbKeys(k.arms[i])).toBe(limbKeys(first!.arms[i]));
        }
      }
    });

    it('never asks a limb to swing about half a turn between keyframes, where the direction would be ambiguous', () => {
      const ks = demo.keyframes;
      const pairs = demo.timing.kind === 'cycle' ? ks.map((k, i) => [k, ks[(i + 1) % ks.length]!] as const) : ks.slice(1).map((k, i) => [ks[i]!, k] as const);
      for (const [a, b] of pairs) {
        const angles = (k: Keyframe) => [k.torso, k.head ?? k.torso, ...[...k.legs, ...k.arms].flatMap((l) => ('a' in l ? [l.a, l.b] : [])), ...(k.feet ?? []), ...(k.hands ?? [])];
        const from = angles(a);
        angles(b).forEach((angle, i) => expect(Math.abs(nearestTurn(from[i]!, angle) - from[i]!)).toBeLessThan(175));
      }
    });

    // The far limb's root sits slightly behind the near one in side view, so a shared target can sit
    // a unit or two beyond its reach; anything more is an authoring mistake (a hand missing its bar).
    it('authors reachable targets: hands reach their bars and feet reach the floor', () => {
      for (const k of demo.keyframes) {
        const joints = solvePose(k, demo.view);
        const check = (spec: LimbSpec, root: Vec, upper: number, lower: number) => {
          if (!('to' in spec)) return;
          const reach = upper * scaleOf(spec.fa) + lower * scaleOf(spec.fb);
          expect(distance(root, spec.to)).toBeLessThanOrEqual(reach + 3);
        };
        k.legs.forEach((spec, i) => check(spec, joints.legs[i]!.root, BONES.thigh, BONES.shin));
        k.arms.forEach((spec, i) => check(spec, joints.arms[i]!.root, BONES.upperArm, BONES.forearm));
      }
    });

    it('keeps every bone its length and every joint finite and in the picture across the loop', () => {
      for (const t of samples(demo)) {
        const { keyframe } = sampleDemo(demo, t);
        const j = solvePose(keyframe, demo.view);
        expect(distance(j.hip, j.shoulder)).toBeCloseTo(BONES.torso * (keyframe.torsoScale ?? 1), 5);
        j.legs.forEach((leg, i) => {
          const spec = keyframe.legs[i]!;
          expect(distance(leg.root, leg.mid)).toBeCloseTo(BONES.thigh * scaleOf(spec.fa), 4);
          expect(distance(leg.mid, leg.end)).toBeCloseTo(BONES.shin * scaleOf(spec.fb), 4);
        });
        j.arms.forEach((arm, i) => {
          const spec = keyframe.arms[i]!;
          expect(distance(arm.root, arm.mid)).toBeCloseTo(BONES.upperArm * scaleOf(spec.fa), 4);
          expect(distance(arm.mid, arm.end)).toBeCloseTo(BONES.forearm * scaleOf(spec.fb), 4);
        });
        for (const p of [j.hip, j.shoulder, j.head, ...j.legs.flatMap((l) => [l.root, l.mid, l.end, l.tip]), ...j.arms.flatMap((a) => [a.root, a.mid, a.end, a.tip])]) {
          expect(isFiniteVec(p)).toBe(true);
          expect(p[0]).toBeGreaterThan(-8);
          expect(p[0]).toBeLessThan(208);
          expect(p[1]).toBeGreaterThan(-8);
          expect(p[1]).toBeLessThan(208);
        }
      }
    });

    it('renders finite shapes in both themes and for both stills', () => {
      const exercise = EXERCISE_CATALOG.find((e) => e.id === demo.exerciseId)!;
      const muscles = musclesOf(exercise);
      const [a, b] = stillIndexes(demo);
      const frames = [renderKeyframe(demo, a, muscles), renderKeyframe(demo, b, muscles), ...samples(demo, 12).map((t) => renderFrame(demo, t, muscles))];
      for (const shapes of frames) {
        expect(shapes.length).toBeGreaterThan(10);
        for (const s of shapes) {
          if (s.kind === 'path') expect(s.d).not.toMatch(/NaN|Infinity|undefined/);
          else expect([s.cx, s.cy, s.r].every(Number.isFinite)).toBe(true);
        }
        expect(shapes.some((s) => s.fill === 'primary')).toBe(true);
      }
    });
  });
});

describe('demo rendering', () => {
  const squat = demoFor('back-squat')!;
  const muscles = musclesOf(EXERCISE_CATALOG.find((e) => e.id === 'back-squat')!);

  it('colours worked muscles: primary in the accent, secondary in its own tone, others as plain definition', () => {
    const shapes = renderKeyframe(squat, 0, muscles);
    expect(shapes.filter((s) => s.fill === 'primary').length).toBeGreaterThan(1);
    expect(shapes.some((s) => s.fill === 'secondary')).toBe(true);
    expect(shapes.some((s) => s.fill === 'bodyLine')).toBe(true);
  });

  it('treats a muscle listed as both primary and secondary as primary', () => {
    const set = musclesOf({ primaryMuscles: ['quads'], secondaryMuscles: ['quads', 'glutes'] });
    expect([...set.primary]).toEqual(['quads']);
    expect([...set.secondary]).toEqual(['glutes']);
  });

  it('gives every paint role a colour in both themes, with the background as the outline gap', () => {
    for (const scheme of ['dark', 'light'] as const) {
      const palette = demoPalette(scheme, '#123456');
      for (const paint of PAINTS) expect(palette[paint]).toMatch(/^(#[0-9A-F]{6}|rgba\()/i);
      expect(palette.gap).toBe('#123456');
    }
  });

  it('escapes the title in standalone SVG markup', () => {
    const svg = toSvgMarkup(renderKeyframe(squat, 0, muscles), demoPalette('dark', '#000000'), 100, '<script>"x"&</script>');
    expect(svg).toContain('&lt;script&gt;&quot;x&quot;&amp;&lt;/script&gt;');
    expect(svg).not.toContain('<script>');
    expect(svg.startsWith('<svg')).toBe(true);
  });

  it('clamps still indexes outside the keyframes', () => {
    expect(renderKeyframe(squat, -3, muscles)).toEqual(renderKeyframe(squat, 0, muscles));
    expect(renderKeyframe(squat, 99, muscles)).toEqual(renderKeyframe(squat, 1, muscles));
  });
});

describe('demo timeline', () => {
  const squat = demoFor('back-squat')!;
  const total = loopDuration(squat);

  it('holds the start pose, reaches the end pose halfway, and comes back', () => {
    expect(sampleDemo(squat, 0).keyframe.hip).toEqual(squat.keyframes[0]!.hip);
    const middle = sampleDemo(squat, total / 2).keyframe.hip;
    expect(middle[0]).toBeCloseTo(squat.keyframes[1]!.hip[0], 5);
    expect(middle[1]).toBeCloseTo(squat.keyframes[1]!.hip[1], 5);
    const end = sampleDemo(squat, total - 1e-9).keyframe.hip;
    expect(end[1]).toBeCloseTo(squat.keyframes[0]!.hip[1], 3);
  });

  it('wraps negative and very large times, and survives non-finite input', () => {
    const back = sampleDemo(squat, -total / 4).keyframe.hip;
    const ahead = sampleDemo(squat, (3 * total) / 4).keyframe.hip;
    expect(back[0]).toBeCloseTo(ahead[0], 6);
    expect(back[1]).toBeCloseTo(ahead[1], 6);
    const far = sampleDemo(squat, total * 1e6 + 0.5).keyframe.hip;
    expect(far[1]).toBeCloseTo(sampleDemo(squat, 0.5).keyframe.hip[1], 3);
    for (const t of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(sampleDemo(squat, t)).toEqual({ keyframe: expect.objectContaining({ hip: squat.keyframes[0]!.hip }), phase: 0 });
    }
  });

  it('reports the phase of the loop between 0 and 1', () => {
    for (const t of [0, 0.3, total / 2, total - 0.01]) {
      const { phase } = sampleDemo(squat, t);
      expect(phase).toBeGreaterThanOrEqual(0);
      expect(phase).toBeLessThan(1);
    }
  });

  it('copes with a demo that has a single keyframe', () => {
    const single = { ...squat, keyframes: [squat.keyframes[0]!] };
    expect(sampleDemo(single, 1.23).keyframe.hip).toEqual(squat.keyframes[0]!.hip);
  });

  it('loops cyclic demos smoothly, ending where they began', () => {
    const run = demoFor('running')!;
    const length = loopDuration(run);
    const start = sampleDemo(run, 0).keyframe;
    const wrapped = sampleDemo(run, length - 1e-6).keyframe;
    expect(wrapped.hip[1]).toBeCloseTo(start.hip[1], 3);
    expect(sampleDemo(run, length).keyframe).toEqual(start);
  });

  it('blends angles the short way round', () => {
    expect(nearestTurn(350, 10)).toBe(370);
    expect(nearestTurn(10, 350)).toBe(-10);
    expect(nearestTurn(0, 400)).toBe(40);
    expect(nearestTurn(90, 90)).toBe(90);
    expect(nearestTurn(Number.NaN, 5)).toBe(5);
    const a: Keyframe = { hip: [0, 0], torso: 350, legs: [{ a: 0, b: 0 }, { a: 0, b: 0 }], arms: [{ a: 350, b: 0 }, { a: 0, b: 0 }] };
    const b: Keyframe = { ...a, torso: 10, arms: [{ a: 10, b: 0 }, { a: 0, b: 0 }] };
    const mid = mixKeyframes(a, b, 0.5);
    expect(mid.torso).toBeCloseTo(360, 5);
    expect((mid.arms[0] as { a: number }).a).toBeCloseTo(360, 5);
  });

  it('keeps the swimming arms turning forward through the whole stroke', () => {
    const swim = demoFor('swimming')!;
    const length = loopDuration(swim);
    let previous = (sampleDemo(swim, 0).keyframe.arms[0] as { a: number }).a;
    let turned = 0;
    for (let i = 1; i <= 120; i++) {
      const a = (sampleDemo(swim, (length * i) / 120).keyframe.arms[0] as { a: number }).a;
      const step = nearestTurn(previous, a) - previous;
      expect(step).toBeGreaterThan(-12);
      turned += step;
      previous = a;
    }
    expect(turned).toBeGreaterThan(300);
  });
});

describe('demo geometry', () => {
  it('keeps both bones their length and clamps targets out of reach', () => {
    for (const target of [
      [10, 10],
      [0, 60],
      [0, 200],
      [0.0001, 0],
    ] as Vec[]) {
      for (const bend of [1, -1] as const) {
        const { mid, end } = solveTwoBone([0, 0], target, 28, 24, bend);
        expect(distance([0, 0], mid)).toBeCloseTo(28, 6);
        expect(distance(mid, end)).toBeCloseTo(24, 6);
        expect(isFiniteVec(end)).toBe(true);
      }
    }
    const { end } = solveTwoBone([0, 0], [0, 500], 28, 24, 1);
    expect(angleOf(end)).toBeCloseTo(180, 5);
  });

  it('bends the knee forward for a figure facing right', () => {
    const { mid } = solveTwoBone([100, 100], [100, 160], 38, 38, -1);
    expect(mid[0]).toBeGreaterThan(100);
  });

  it('treats a zero-length direction as pointing down', () => {
    expect(angleOf([0, 0])).toBe(180);
  });
});
