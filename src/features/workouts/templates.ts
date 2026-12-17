/**
 * Starter routines built from the bundled exercise catalog. They are ordinary, editable routines
 * once added. Set and rep ranges follow common evidence-based guidance for general strength and
 * hypertrophy (moderate volume, 6–15 reps for most lifts, longer rests for big compound lifts).
 */
import type { Exercise } from '@/features/exercises/types';
import { toExerciseSnapshot } from '@/features/exercises/types';
import type { Equipment, ExperienceLevel } from '@/features/profile/types';
import type { RoutineDraft } from '@/features/workouts/repository';
import type { RoutineExercise, SetTarget } from '@/features/workouts/types';

interface TemplateExercise {
  exerciseId: string;
  sets: number;
  reps: [number, number] | null;
  /** For timed holds and cardio. */
  seconds?: number;
  restSeconds: number;
  superset?: number;
}

export interface RoutineTemplate {
  id: string;
  name: string;
  description: string;
  level: ExperienceLevel;
  daysPerWeek: string;
  exercises: TemplateExercise[];
}

const ex = (exerciseId: string, sets: number, reps: [number, number] | null, restSeconds: number, extra: Partial<TemplateExercise> = {}): TemplateExercise => ({
  exerciseId,
  sets,
  reps,
  restSeconds,
  ...extra,
});

export const ROUTINE_TEMPLATES: readonly RoutineTemplate[] = [
  {
    id: 'full-body-a',
    name: 'Full body A',
    description: 'A simple start: one exercise per major movement. Alternate with Full body B.',
    level: 'beginner',
    daysPerWeek: '2–3 days a week',
    exercises: [
      ex('goblet-squat', 3, [8, 12], 90),
      ex('dumbbell-bench-press', 3, [8, 12], 90),
      ex('lat-pulldown', 3, [10, 12], 90),
      ex('dumbbell-romanian-deadlift', 3, [8, 12], 90),
      ex('plank', 3, null, 60, { seconds: 30 }),
    ],
  },
  {
    id: 'full-body-b',
    name: 'Full body B',
    description: 'The second full-body day, with different exercises for the same muscles.',
    level: 'beginner',
    daysPerWeek: '2–3 days a week',
    exercises: [
      ex('leg-press', 3, [10, 12], 90),
      ex('push-up', 3, [6, 15], 60),
      ex('seated-cable-row', 3, [10, 12], 90),
      ex('glute-bridge', 3, [10, 15], 60),
      ex('dead-bug', 3, [8, 12], 45),
    ],
  },
  {
    id: 'home-bodyweight',
    name: 'Bodyweight at home',
    description: 'No equipment needed. Make it harder by slowing down each rep.',
    level: 'beginner',
    daysPerWeek: '2–4 days a week',
    exercises: [
      ex('push-up', 3, [6, 15], 60),
      ex('walking-lunge', 3, [8, 12], 60),
      ex('glute-bridge', 3, [12, 15], 45),
      ex('inverted-row', 3, [6, 12], 60),
      ex('side-plank', 2, null, 45, { seconds: 30 }),
    ],
  },
  {
    id: 'upper',
    name: 'Upper body A',
    description: 'Heavier presses and rows. Day 1 of the Upper / Lower split.',
    level: 'intermediate',
    daysPerWeek: '1 of 4 days',
    exercises: [
      ex('barbell-bench-press', 3, [6, 8], 150),
      ex('barbell-row', 3, [6, 10], 120),
      ex('overhead-press', 3, [6, 10], 120),
      ex('lat-pulldown', 3, [8, 12], 90),
      ex('dumbbell-curl', 2, [10, 12], 60, { superset: 1 }),
      ex('triceps-pushdown', 2, [10, 12], 60, { superset: 1 }),
    ],
  },
  {
    id: 'lower',
    name: 'Lower body A',
    description: 'Squat, hinge and single-leg work, plus calves and core. Day 2 of the Upper / Lower split.',
    level: 'intermediate',
    daysPerWeek: '1 of 4 days',
    exercises: [
      ex('back-squat', 3, [5, 8], 180),
      ex('romanian-deadlift', 3, [6, 10], 150),
      ex('bulgarian-split-squat', 3, [8, 12], 90),
      ex('leg-curl', 3, [10, 12], 75),
      ex('standing-calf-raise', 3, [10, 15], 60),
      ex('hanging-knee-raise', 3, [8, 12], 60),
    ],
  },
  {
    id: 'upper-b',
    name: 'Upper body B',
    description: 'Incline pressing, pull-ups and arms. Day 3 of the Upper / Lower split.',
    level: 'intermediate',
    daysPerWeek: '1 of 4 days',
    exercises: [
      ex('incline-dumbbell-press', 3, [8, 12], 120),
      ex('pull-up', 3, [5, 10], 150),
      ex('dumbbell-shoulder-press', 3, [8, 12], 90),
      ex('seated-cable-row', 3, [10, 12], 90),
      ex('lateral-raise', 3, [12, 15], 60),
      ex('hammer-curl', 2, [10, 12], 60, { superset: 1 }),
      ex('skull-crusher', 2, [10, 12], 60, { superset: 1 }),
    ],
  },
  {
    id: 'lower-b',
    name: 'Lower body B',
    description: 'Deadlifts, lunges and hip thrusts. Day 4 of the Upper / Lower split.',
    level: 'intermediate',
    daysPerWeek: '1 of 4 days',
    exercises: [
      ex('deadlift', 3, [4, 6], 180),
      ex('leg-press', 3, [8, 12], 120),
      ex('walking-lunge', 3, [8, 12], 90),
      ex('hip-thrust', 3, [8, 12], 90),
      ex('leg-extension', 2, [12, 15], 60),
      ex('cable-crunch', 3, [10, 15], 60),
    ],
  },
  {
    id: 'push',
    name: 'Push',
    description: 'Chest, shoulders and triceps. Part of a push/pull/legs split.',
    level: 'intermediate',
    daysPerWeek: '1–2 days a week',
    exercises: [
      ex('barbell-bench-press', 4, [5, 8], 150),
      ex('dumbbell-shoulder-press', 3, [8, 10], 120),
      ex('incline-dumbbell-press', 3, [8, 12], 90),
      ex('lateral-raise', 3, [12, 15], 60),
      ex('overhead-triceps-extension', 3, [10, 12], 60),
    ],
  },
  {
    id: 'pull',
    name: 'Pull',
    description: 'Back and biceps, with rear shoulders for balance.',
    level: 'intermediate',
    daysPerWeek: '1–2 days a week',
    exercises: [
      ex('pull-up', 4, [5, 10], 150),
      ex('chest-supported-row', 3, [8, 12], 90),
      ex('face-pull', 3, [12, 15], 60),
      ex('hammer-curl', 3, [10, 12], 60),
      ex('dumbbell-shrug', 2, [10, 15], 60),
    ],
  },
  {
    id: 'legs',
    name: 'Legs',
    description: 'Quads, hamstrings, glutes and calves.',
    level: 'intermediate',
    daysPerWeek: '1–2 days a week',
    exercises: [
      ex('back-squat', 4, [5, 8], 180),
      ex('hip-thrust', 3, [8, 12], 120),
      ex('leg-press', 3, [10, 12], 90),
      ex('leg-curl', 3, [10, 12], 75),
      ex('standing-calf-raise', 4, [10, 15], 60),
    ],
  },
  {
    id: 'easy-cardio',
    name: 'Easy cardio',
    description: 'Steady, conversational pace. Great for recovery days.',
    level: 'beginner',
    daysPerWeek: 'Any day',
    exercises: [ex('walking', 1, null, 0, { seconds: 30 * 60 })],
  },
];

function targetsFor(t: TemplateExercise, exercise: Exercise): SetTarget[] {
  const timed = exercise.trackingType === 'duration' || exercise.trackingType === 'weight_duration' || exercise.trackingType === 'distance_duration';
  return Array.from({ length: t.sets }, () => ({
    setType: 'working' as const,
    repsMin: timed ? null : (t.reps?.[0] ?? null),
    repsMax: timed ? null : (t.reps?.[1] ?? null),
    weightKg: null,
    durationSeconds: timed ? (t.seconds ?? null) : null,
    distanceM: null,
  }));
}

/** Equipment a template needs, from its exercises (body weight is always available). */
export function templateEquipment(template: RoutineTemplate, catalog: ReadonlyMap<string, Exercise>): Equipment[] {
  const needed = new Set<Equipment>();
  for (const t of template.exercises) for (const eq of catalog.get(t.exerciseId)?.equipment ?? []) if (eq !== 'bodyweight') needed.add(eq);
  return [...needed];
}

/** Builds an editable routine from a template. Exercises missing from the catalog are skipped. */
export function templateToDraft(template: RoutineTemplate, catalog: ReadonlyMap<string, Exercise>, createId: () => string): RoutineDraft {
  const exercises: RoutineExercise[] = [];
  for (const t of template.exercises) {
    const exercise = catalog.get(t.exerciseId);
    if (!exercise) continue;
    exercises.push({
      id: createId(),
      exerciseId: exercise.id,
      snapshot: toExerciseSnapshot(exercise),
      supersetGroup: t.superset ?? null,
      restSeconds: t.restSeconds,
      notes: null,
      targets: targetsFor(t, exercise),
    });
  }
  return { name: template.name, notes: template.description, scheduledWeekdays: [], exercises };
}
