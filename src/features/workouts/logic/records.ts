/**
 * Personal records over workout history. Sessions are replayed in order so each record is
 * judged only against what came before it.
 */
import {
  computeBests,
  detectPersonalRecords,
  EMPTY_BESTS,
  type ExerciseBests,
  type PersonalRecord,
} from '@/features/workouts/logic/performance';
import type { SessionExercise, WorkoutSession } from '@/features/workouts/types';

export function mergeBests(a: ExerciseBests, b: ExerciseBests): ExerciseBests {
  const max = (x: number | null, y: number | null) => (x === null ? y : y === null ? x : Math.max(x, y));
  return {
    maxWeightKg: max(a.maxWeightKg, b.maxWeightKg),
    bestE1rmKg: max(a.bestE1rmKg, b.bestE1rmKg),
    maxReps: max(a.maxReps, b.maxReps),
    maxSetVolumeKg: max(a.maxSetVolumeKg, b.maxSetVolumeKg),
    maxDurationSeconds: max(a.maxDurationSeconds, b.maxDurationSeconds),
    maxDistanceM: max(a.maxDistanceM, b.maxDistanceM),
  };
}

function completedInOrder(sessions: readonly WorkoutSession[]): WorkoutSession[] {
  return sessions.filter((s) => s.status === 'completed').sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id));
}

function addSessionToBests(bests: Map<string, ExerciseBests>, session: WorkoutSession): void {
  const byExercise = new Map<string, SessionExercise[]>();
  for (const e of session.exercises) byExercise.set(e.exerciseId, [...(byExercise.get(e.exerciseId) ?? []), e]);
  for (const [exerciseId, entries] of byExercise) {
    bests.set(exerciseId, mergeBests(bests.get(exerciseId) ?? EMPTY_BESTS, computeBests(entries)));
  }
}

/** Best performances per exercise across the given sessions. */
export function bestsByExercise(sessions: readonly WorkoutSession[], excludeSessionId?: string): Map<string, ExerciseBests> {
  const bests = new Map<string, ExerciseBests>();
  for (const s of completedInOrder(sessions)) if (s.id !== excludeSessionId) addSessionToBests(bests, s);
  return bests;
}

export interface RecordEvent extends PersonalRecord {
  sessionId: string;
  achievedAt: string;
}

/** Every record set across history, newest first. */
export function recordHistory(sessions: readonly WorkoutSession[]): RecordEvent[] {
  const bests = new Map<string, ExerciseBests>();
  const events: RecordEvent[] = [];
  for (const session of completedInOrder(sessions)) {
    for (const r of detectPersonalRecords(session, bests)) {
      events.push({ ...r, sessionId: session.id, achievedAt: session.endedAt ?? session.startedAt });
    }
    addSessionToBests(bests, session);
  }
  return events.reverse();
}

/** Records for one exercise's history entries (for the exercise detail screen). */
export function exerciseHistory(sessions: readonly WorkoutSession[], exerciseId: string): { session: WorkoutSession; entries: SessionExercise[] }[] {
  return completedInOrder(sessions)
    .reverse()
    .map((session) => ({ session, entries: session.exercises.filter((e) => e.exerciseId === exerciseId && !e.skipped) }))
    .filter((x) => x.entries.length > 0);
}

/** Most recent completed performance of an exercise, used for "previous" values and copying. */
export function previousPerformance(sessions: readonly WorkoutSession[], exerciseId: string, excludeSessionId?: string): SessionExercise | null {
  const ordered = completedInOrder(sessions);
  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    const s = ordered[i]!;
    if (s.id === excludeSessionId) continue;
    const entry = s.exercises.find((e) => e.exerciseId === exerciseId && !e.skipped && e.sets.some((set) => set.completedAt !== null));
    if (entry) return entry;
  }
  return null;
}
