import type { ExerciseSnapshot } from '@/features/exercises/types';
import type { Weekday } from '@/utils/dates';

export const SET_TYPES = ['warmup', 'working', 'drop', 'backoff', 'amrap'] as const;
export type SetType = (typeof SET_TYPES)[number];

export const SET_TYPE_INFO: Record<SetType, { label: string; short: string; description: string }> = {
  warmup: { label: 'Warm-up', short: 'W', description: 'A lighter set to prepare. Not counted in volume or records.' },
  working: { label: 'Working set', short: '', description: 'A regular, challenging set.' },
  drop: { label: 'Drop set', short: 'D', description: 'Reduce the weight right after a set and keep going without rest.' },
  backoff: { label: 'Back-off set', short: 'B', description: 'A lighter set after your heaviest sets.' },
  amrap: { label: 'AMRAP', short: 'A', description: 'As many reps as possible with good form.' },
};

export interface DropSegment {
  weightKg: number | null;
  reps: number | null;
}

/** One logged set. Effort (to failure, RPE, RIR) is independent of the set type. */
export interface WorkoutSet {
  id: string;
  setType: SetType;
  /** Load in kg: external load, added load (weighted body weight) or assistance (assisted). */
  weightKg: number | null;
  reps: number | null;
  durationSeconds: number | null;
  distanceM: number | null;
  /** Rating of perceived exertion, 1–10 in half steps. */
  rpe: number | null;
  /** Repetitions in reserve, 0–10. */
  rir: number | null;
  toFailure: boolean;
  /** Reps completed with a spotter's help (forced reps). */
  assistedReps: number | null;
  /** Tempo notation such as "3-1-1-0" (eccentric-pause-concentric-pause). */
  tempo: string | null;
  notes: string | null;
  /** Additional weight/rep segments of a drop set, after the first segment. */
  dropSegments: DropSegment[];
  inclinePct: number | null;
  avgHeartRate: number | null;
  elevationGainM: number | null;
  /** ISO timestamp when the set was marked complete; null while pending. */
  completedAt: string | null;
}

export interface SetTarget {
  setType: SetType;
  repsMin: number | null;
  repsMax: number | null;
  weightKg: number | null;
  durationSeconds: number | null;
  distanceM: number | null;
}

export interface RoutineExercise {
  id: string;
  exerciseId: string;
  snapshot: ExerciseSnapshot;
  supersetGroup: number | null;
  restSeconds: number | null;
  notes: string | null;
  targets: SetTarget[];
}

/** A reusable template. Editing it never changes past sessions. */
export interface Routine {
  id: string;
  name: string;
  notes: string | null;
  scheduledWeekdays: Weekday[];
  position: number;
  archivedAt: string | null;
  exercises: RoutineExercise[];
  createdAt: string;
  updatedAt: string;
}

export interface SessionExercise {
  id: string;
  exerciseId: string;
  snapshot: ExerciseSnapshot;
  supersetGroup: number | null;
  restSeconds: number | null;
  notes: string | null;
  skipped: boolean;
  substitutedFromExerciseId: string | null;
  targets: SetTarget[];
  sets: WorkoutSet[];
}

export type SessionStatus = 'active' | 'completed' | 'discarded';

/** An actual performed workout — a historical record. */
export interface WorkoutSession {
  id: string;
  routineId: string | null;
  name: string;
  startedAt: string;
  endedAt: string | null;
  status: SessionStatus;
  notes: string | null;
  /** 1–5 how the session felt. */
  rating: number | null;
  /** Body weight at the time, used for body-weight exercise calculations. */
  bodyweightKg: number | null;
  exercises: SessionExercise[];
  createdAt: string;
  updatedAt: string;
}

export function emptySet(id: string, setType: SetType = 'working'): WorkoutSet {
  return {
    id,
    setType,
    weightKg: null,
    reps: null,
    durationSeconds: null,
    distanceM: null,
    rpe: null,
    rir: null,
    toFailure: false,
    assistedReps: null,
    tempo: null,
    notes: null,
    dropSegments: [],
    inclinePct: null,
    avgHeartRate: null,
    elevationGainM: null,
    completedAt: null,
  };
}
