import { EXERCISE_CATALOG, getCatalogExercise } from '@/features/exercises/catalog/exercises';
import { filterExercises, findAlternatives, normalizeSearchText, scoreExercise } from '@/features/exercises/logic/library';
import { EXERCISE_CATEGORIES, MOVEMENT_PATTERNS, MUSCLES, TRACKING_TYPES } from '@/features/exercises/types';
import { EQUIPMENT, EXPERIENCE_LEVELS } from '@/features/profile/types';

describe('exercise catalog integrity', () => {
  it('has unique, URL-safe, stable ids', () => {
    const ids = EXERCISE_CATALOG.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('uses only known enum values', () => {
    for (const e of EXERCISE_CATALOG) {
      for (const m of [...e.primaryMuscles, ...e.secondaryMuscles]) expect(MUSCLES).toContain(m);
      for (const eq of e.equipment) expect(EQUIPMENT).toContain(eq);
      expect(EXPERIENCE_LEVELS).toContain(e.difficulty);
      expect(MOVEMENT_PATTERNS).toContain(e.movementPattern);
      expect(EXERCISE_CATEGORIES).toContain(e.category);
      expect(TRACKING_TYPES).toContain(e.trackingType);
    }
  });

  it('has complete, beginner-readable content', () => {
    for (const e of EXERCISE_CATALOG) {
      expect(e.name.length).toBeGreaterThan(2);
      expect(e.description.length).toBeGreaterThan(10);
      expect(e.instructions.length).toBeGreaterThanOrEqual(2);
      expect(e.primaryMuscles.length).toBeGreaterThan(0);
      expect(e.equipment.length).toBeGreaterThan(0);
      expect(e.startPosition).toBeTruthy();
      expect(e.endPosition).toBeTruthy();
      // A muscle is never both primary and secondary.
      expect(e.primaryMuscles.filter((m) => e.secondaryMuscles.includes(m))).toEqual([]);
      // Cardio exercises are categorised consistently.
      expect(e.category === 'cardio').toBe(e.movementPattern === 'cardio');
      // No unlicensed media ships in the catalog.
      expect(e.media).toBeNull();
    }
  });

  it('has unique names', () => {
    const names = EXERCISE_CATALOG.map((e) => e.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it('looks up by id', () => {
    expect(getCatalogExercise('barbell-bench-press')?.name).toBe('Barbell Bench Press');
    expect(getCatalogExercise('does-not-exist')).toBeUndefined();
  });
});

describe('search', () => {
  it('normalises punctuation and accents', () => {
    expect(normalizeSearchText('Push-Up')).toBe('pushup');
    expect(normalizeSearchText('Développé')).toBe('developpe');
  });

  it('ranks exact and prefix matches first', () => {
    const results = filterExercises(EXERCISE_CATALOG, { query: 'bench press' });
    expect(results[0]!.name.toLowerCase()).toContain('bench press');
    expect(results.map((r) => r.id)).toEqual(expect.arrayContaining(['barbell-bench-press', 'dumbbell-bench-press']));
  });

  it('matches forgiving spellings and aliases', () => {
    expect(filterExercises(EXERCISE_CATALOG, { query: 'pushup' })[0]!.id).toBe('push-up');
    expect(filterExercises(EXERCISE_CATALOG, { query: 'military press' })[0]!.id).toBe('overhead-press');
    expect(filterExercises(EXERCISE_CATALOG, { query: 'erg' }).map((e) => e.id)).toContain('rowing-machine');
  });

  it('matches by muscle words', () => {
    expect(scoreExercise(getCatalogExercise('leg-curl')!, 'hamstrings')).toBeGreaterThan(0);
  });

  it('filters by group, equipment, difficulty and category', () => {
    const legs = filterExercises(EXERCISE_CATALOG, { muscleGroup: 'legs', category: 'strength' });
    expect(legs.length).toBeGreaterThan(5);
    expect(legs.every((e) => e.category === 'strength')).toBe(true);
    const dumbbellBeginner = filterExercises(EXERCISE_CATALOG, { equipment: 'dumbbell', difficulty: 'beginner' });
    expect(dumbbellBeginner.every((e) => e.equipment.includes('dumbbell') && e.difficulty === 'beginner')).toBe(true);
    expect(filterExercises(EXERCISE_CATALOG, { category: 'cardio' }).every((e) => e.category === 'cardio')).toBe(true);
  });

  it('filters favourites and handles no matches', () => {
    expect(filterExercises(EXERCISE_CATALOG, { favoriteIds: new Set(['plank']) }).map((e) => e.id)).toEqual(['plank']);
    expect(filterExercises(EXERCISE_CATALOG, { query: 'zzzzzz' })).toEqual([]);
  });

  it('tolerates hostile or huge queries', () => {
    expect(() => filterExercises(EXERCISE_CATALOG, { query: '%'.repeat(10000) })).not.toThrow();
    expect(() => filterExercises(EXERCISE_CATALOG, { query: '.*(a+)+$' })).not.toThrow();
  });
});

describe('findAlternatives', () => {
  it('suggests exercises for the same muscles', () => {
    const alts = findAlternatives(getCatalogExercise('barbell-bench-press')!, EXERCISE_CATALOG);
    expect(alts.length).toBeGreaterThan(0);
    expect(alts.every((a) => a.primaryMuscles.includes('chest') || a.primaryMuscles.includes('triceps'))).toBe(true);
    expect(alts.map((a) => a.id)).not.toContain('barbell-bench-press');
  });

  it('respects available equipment', () => {
    const alts = findAlternatives(getCatalogExercise('barbell-bench-press')!, EXERCISE_CATALOG, { availableEquipment: ['dumbbell', 'bench'] });
    expect(alts.map((a) => a.id)).toContain('dumbbell-bench-press');
    expect(alts.every((a) => a.equipment.every((eq) => ['dumbbell', 'bench', 'bodyweight'].includes(eq)))).toBe(true);
  });

  it('never mixes cardio and strength', () => {
    const alts = findAlternatives(getCatalogExercise('running')!, EXERCISE_CATALOG);
    expect(alts.every((a) => a.category === 'cardio')).toBe(true);
  });
});
