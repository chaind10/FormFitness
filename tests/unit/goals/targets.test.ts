import { EstimateInputError, mifflinStJeor } from '@/features/goals/logic/energy';
import {
  estimateTargets,
  proteinReferenceWeightKg,
  reviewManualTargets,
  splitMacros,
  suggestedWorkoutsPerWeek,
  waterTargetMl,
  type TargetInput,
} from '@/features/goals/logic/targets';

const adult: TargetInput = {
  ageYears: 30,
  sex: 'male',
  heightCm: 180,
  weightKg: 80,
  activityLevel: 'moderate',
  experienceLevel: 'intermediate',
  goal: 'maintain',
  pace: 'gentle',
  preferredTrainingDays: null,
};

describe('mifflinStJeor', () => {
  it('matches published reference values', () => {
    // 10*80 + 6.25*180 - 5*30 + 5 = 1780
    expect(mifflinStJeor({ weightKg: 80, heightCm: 180, ageYears: 30, sex: 'male' })).toBe(1780);
    // 10*60 + 6.25*165 - 5*25 - 161 = 1345.25
    expect(mifflinStJeor({ weightKg: 60, heightCm: 165, ageYears: 25, sex: 'female' })).toBeCloseTo(1345.25);
    // unspecified uses the midpoint constant (-78)
    expect(mifflinStJeor({ weightKg: 80, heightCm: 180, ageYears: 30, sex: 'unspecified' })).toBe(1697);
  });

  it.each([
    ['weight too low', { weightKg: 10, heightCm: 180, ageYears: 30 }],
    ['weight NaN', { weightKg: Number.NaN, heightCm: 180, ageYears: 30 }],
    ['height too high', { weightKg: 80, heightCm: 300, ageYears: 30 }],
    ['age fractional', { weightKg: 80, heightCm: 180, ageYears: 30.5 }],
    ['age too young', { weightKg: 40, heightCm: 150, ageYears: 12 }],
  ])('rejects %s', (_label, input) => {
    expect(() => mifflinStJeor({ sex: 'male', ...input })).toThrow(EstimateInputError);
  });
});

describe('estimateTargets', () => {
  it('produces maintenance targets for an adult', () => {
    const e = estimateTargets(adult);
    expect(e.maintenanceKcal).toBe(2759); // 1780 * 1.55
    expect(e.targets.caloriesKcal).toBe(2760);
    expect(e.adjustment).toBe(0);
    expect(e.targets.proteinG).toBe(110); // 1.4 g/kg * 80 = 112 → nearest 5
    expect(e.isMinor).toBe(false);
    expect(e.missing).toEqual([]);
  });

  it('keeps macro calories consistent with the calorie target', () => {
    for (const goal of ['build_muscle', 'lose_fat', 'maintain', 'improve_fitness'] as const) {
      for (const pace of ['gentle', 'moderate'] as const) {
        const t = estimateTargets({ ...adult, goal, pace }).targets;
        const fromMacros = t.proteinG! * 4 + t.carbsG! * 4 + t.fatG! * 9;
        expect(Math.abs(fromMacros - t.caloriesKcal!)).toBeLessThanOrEqual(15);
      }
    }
  });

  it('applies gentle deficits only and never goes below the resting estimate', () => {
    const gentle = estimateTargets({ ...adult, goal: 'lose_fat', pace: 'gentle' });
    const moderate = estimateTargets({ ...adult, goal: 'lose_fat', pace: 'moderate' });
    expect(gentle.targets.caloriesKcal).toBe(2480);
    expect(moderate.targets.caloriesKcal).toBe(2350);
    expect(moderate.adjustment).toBeCloseTo(-0.15);
    expect(moderate.targets.caloriesKcal!).toBeGreaterThanOrEqual(moderate.restingKcal!);
  });

  it('clamps the deficit at the resting estimate for sedentary users', () => {
    const e = estimateTargets({ ...adult, activityLevel: 'sedentary', goal: 'lose_fat', pace: 'moderate' });
    // maintenance 2136, 15% below would be 1816 > resting 1780 → allowed
    expect(e.targets.caloriesKcal).toBe(1820);
    const small = estimateTargets({
      ...adult,
      sex: 'female',
      weightKg: 45,
      heightCm: 150,
      ageYears: 80,
      activityLevel: 'sedentary',
      goal: 'lose_fat',
      pace: 'moderate',
    });
    // resting = 450 + 937.5 - 400 - 161 = 826.5; maintenance = 991.8 < 1200 floor → no deficit
    expect(small.targets.caloriesKcal).toBe(990);
    expect(small.adjustment).toBe(0);
    expect(small.notes.join(' ')).toMatch(/kept your target at maintenance/);
  });

  it('never assigns a deficit or surplus to minors', () => {
    for (const goal of ['lose_fat', 'build_muscle'] as const) {
      const e = estimateTargets({ ...adult, ageYears: 16, goal, pace: 'moderate' });
      expect(e.isMinor).toBe(true);
      expect(e.adjustment).toBe(0);
      expect(e.targets.caloriesKcal).toBe(Math.round(e.maintenanceKcal! / 10) * 10);
      expect(e.notes.join(' ')).toMatch(/under 18/);
    }
  });

  it('caps protein for minors', () => {
    const e = estimateTargets({ ...adult, ageYears: 15, goal: 'lose_fat' });
    expect(e.targets.proteinG).toBe(110); // 1.4 * 80 = 112 → 110 (not 2.0 g/kg)
  });

  it('rejects users under 13', () => {
    expect(() => estimateTargets({ ...adult, ageYears: 12 })).toThrow(/under 13/);
  });

  it('handles missing inputs without inventing calorie numbers', () => {
    const e = estimateTargets({ ...adult, weightKg: null });
    expect(e.targets.caloriesKcal).toBeNull();
    expect(e.targets.proteinG).toBeNull();
    expect(e.targets.trackCalories).toBe(false);
    expect(e.targets.waterMl).toBe(2000);
    expect(e.missing).toEqual(['weight']);

    const noActivity = estimateTargets({ ...adult, activityLevel: null });
    expect(noActivity.targets.caloriesKcal).toBeNull();
    expect(noActivity.targets.proteinG).toBe(110); // weight known → protein still available
    expect(noActivity.targets.carbsG).toBeNull();
  });

  it('explains the sex-neutral estimate', () => {
    const e = estimateTargets({ ...adult, sex: null });
    expect(e.notes.join(' ')).toMatch(/average of the two standard formulas/);
  });
});

describe('proteinReferenceWeightKg', () => {
  it('uses actual weight up to BMI 30 and adjusted weight above', () => {
    expect(proteinReferenceWeightKg(80, 180)).toBe(80);
    const ref = proteinReferenceWeightKg(150, 180); // BMI 46
    expect(ref).toBeCloseTo(81 + 0.4 * (150 - 81), 5);
    expect(proteinReferenceWeightKg(150, null)).toBe(150);
  });
});

describe('splitMacros', () => {
  it('caps protein at 40% of energy and never returns negative carbs', () => {
    const m = splitMacros(1200, 300);
    expect(m.proteinG).toBe(120);
    expect(m.carbsG).toBeGreaterThan(0);
  });

  it('handles zero and invalid calories', () => {
    expect(splitMacros(0, 100)).toEqual({ proteinG: 0, carbsG: 0, fatG: 0 });
    expect(splitMacros(Number.NaN, 100)).toEqual({ proteinG: 0, carbsG: 0, fatG: 0 });
  });
});

describe('waterTargetMl', () => {
  it('scales with weight within safe bounds', () => {
    expect(waterTargetMl(80)).toBe(2800);
    expect(waterTargetMl(30)).toBe(1500);
    expect(waterTargetMl(200)).toBe(4000);
    expect(waterTargetMl(null)).toBe(2000);
    expect(waterTargetMl(-5)).toBe(2000);
  });
});

describe('suggestedWorkoutsPerWeek', () => {
  it('respects availability and keeps a rest day', () => {
    expect(suggestedWorkoutsPerWeek('beginner', 'maintain', null)).toBe(3);
    expect(suggestedWorkoutsPerWeek('advanced', 'build_muscle', null)).toBe(5);
    expect(suggestedWorkoutsPerWeek('beginner', 'maintain', 7)).toBe(6);
    expect(suggestedWorkoutsPerWeek('beginner', 'maintain', 2)).toBe(2);
    expect(suggestedWorkoutsPerWeek(null, 'maintain', 0)).toBe(3);
  });
});

describe('reviewManualTargets', () => {
  const ok = { caloriesKcal: 2500, proteinG: 150, carbsG: 300, fatG: 78, waterMl: 2500 };

  it('accepts consistent targets', () => {
    expect(reviewManualTargets(ok, { isMinor: false, maintenanceKcal: 2600 })).toEqual([]);
  });

  it('flags extreme or inconsistent targets', () => {
    expect(reviewManualTargets({ ...ok, caloriesKcal: 800 }, { isMinor: false, maintenanceKcal: null })).toHaveLength(2);
    expect(reviewManualTargets({ ...ok, waterMl: 100 }, { isMinor: false, maintenanceKcal: null })).toHaveLength(1);
  });

  it('blocks restrictive targets for minors', () => {
    const problems = reviewManualTargets(
      { caloriesKcal: 1800, proteinG: null, carbsG: null, fatG: null, waterMl: null },
      { isMinor: true, maintenanceKcal: 2600 },
    );
    expect(problems.join(' ')).toMatch(/under 18/);
  });
});
