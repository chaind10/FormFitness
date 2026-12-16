/**
 * Lets a screen (the routine builder or the active workout) ask the exercise library for a choice.
 *
 * The request lives in memory, keyed by a one-time id that is also put in the route, so a stale
 * or hand-made link (`/exercises?pick=…`) can never deliver a choice to a screen that didn't ask:
 * without a matching request, the library simply opens in browse mode.
 */
import { router } from 'expo-router';
import { create } from 'zustand';

import type { Exercise, ExerciseCategory, MuscleGroup } from '@/features/exercises/types';

export interface PickRequest {
  id: string;
  mode: 'single' | 'multiple';
  title: string;
  /** Verb for the confirm button, e.g. "Add" or "Swap". */
  confirmVerb: string;
  /** Exercises shown first, e.g. alternatives for a substitution. */
  suggestedIds: readonly string[];
  /** Already chosen exercises (for example the current one being replaced). */
  excludeIds: readonly string[];
  /** Upper bound for multi-select. */
  max: number;
  onPick: (exercises: Exercise[]) => void;
}

interface PickerState {
  request: PickRequest | null;
}

export const usePickerStore = create<PickerState>(() => ({ request: null }));

let sequence = 0;

export interface OpenPickerOptions {
  mode?: 'single' | 'multiple';
  title?: string;
  confirmVerb?: string;
  suggestedIds?: readonly string[];
  excludeIds?: readonly string[];
  max?: number;
  group?: MuscleGroup;
  category?: ExerciseCategory;
  onPick: (exercises: Exercise[]) => void;
}

export function openExercisePicker(options: OpenPickerOptions): void {
  sequence += 1;
  const id = `p${Date.now().toString(36)}${sequence}`;
  usePickerStore.setState({
    request: {
      id,
      mode: options.mode ?? 'multiple',
      title: options.title ?? 'Add exercises',
      confirmVerb: options.confirmVerb ?? 'Add',
      suggestedIds: options.suggestedIds ?? [],
      excludeIds: options.excludeIds ?? [],
      max: Math.max(1, options.max ?? 20),
      onPick: options.onPick,
    },
  });
  const params: Record<string, string> = { pick: id };
  if (options.group) params.group = options.group;
  if (options.category) params.category = options.category;
  router.push({ pathname: '/exercises', params });
}

/** The pending request for this id, if any. */
export function pickRequestFor(id: string | undefined): PickRequest | null {
  const request = usePickerStore.getState().request;
  return id && request && request.id === id ? request : null;
}

/** Delivers the choice to whoever asked. Returns false when the request is gone. */
export function completePick(id: string, exercises: Exercise[]): boolean {
  const request = pickRequestFor(id);
  if (!request) return false;
  usePickerStore.setState({ request: null });
  request.onPick(exercises.slice(0, request.mode === 'single' ? 1 : request.max));
  return true;
}

export function cancelPick(id: string | undefined): void {
  if (pickRequestFor(id)) usePickerStore.setState({ request: null });
}
