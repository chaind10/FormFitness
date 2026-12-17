import { GOAL_LABELS, GOAL_TAGS, goalTag } from '@/features/profile/labels';
import { PRIMARY_GOALS } from '@/features/profile/types';

const adult = { isMinor: false, hideCalories: false, hideWeight: false };

describe('goal tag', () => {
  it('names each goal as in the designs, and nothing for "not sure"', () => {
    expect(goalTag('build_muscle', adult)).toBe('Lean bulk');
    expect(goalTag('lose_fat', adult)).toBe('Fat loss');
    expect(goalTag('maintain', adult)).toBe('Maintenance');
    expect(goalTag('improve_fitness', adult)).toBe('Fitness');
    expect(goalTag('unsure', adult)).toBeNull();
    expect(goalTag(null, adult)).toBeNull();
    expect(goalTag(undefined, adult)).toBeNull();
  });

  it('stays hidden for minors and for anyone hiding calories or weight', () => {
    for (const goal of PRIMARY_GOALS) {
      expect(goalTag(goal, { ...adult, isMinor: true })).toBeNull();
      expect(goalTag(goal, { ...adult, hideCalories: true })).toBeNull();
      expect(goalTag(goal, { ...adult, hideWeight: true })).toBeNull();
    }
  });

  it('covers every goal with a title and description', () => {
    for (const goal of PRIMARY_GOALS) {
      expect(GOAL_LABELS[goal].title.length).toBeGreaterThan(0);
      expect(GOAL_LABELS[goal].description).toMatch(/\.$/);
      expect(goal in GOAL_TAGS).toBe(true);
    }
  });
});
