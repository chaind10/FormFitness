/**
 * Lets the recipe builder ask food search for an ingredient. Same one-time-id pattern as the
 * exercise picker: without a matching in-memory request, search simply logs to the diary.
 */
import { router } from 'expo-router';
import { create } from 'zustand';

import type { FoodSnapshot } from '@/features/nutrition/types';

export interface FoodPickRequest {
  id: string;
  title: string;
  confirmLabel: string;
  /** Foods that can't be chosen, such as the recipe being edited. */
  excludeFoodIds?: readonly string[];
  onPick: (pick: { food: FoodSnapshot; quantity: number }) => void;
}

export const useFoodPickerStore = create<{ request: FoodPickRequest | null }>(() => ({ request: null }));

let sequence = 0;

export function openFoodPicker(options: Omit<FoodPickRequest, 'id'>): void {
  sequence += 1;
  const id = `f${Date.now().toString(36)}${sequence}`;
  useFoodPickerStore.setState({ request: { ...options, id } });
  router.push({ pathname: '/food/search', params: { pick: id } });
}

export function foodPickRequestFor(id: string | undefined): FoodPickRequest | null {
  const request = useFoodPickerStore.getState().request;
  return id && request && request.id === id ? request : null;
}

export function completeFoodPick(id: string, pick: { food: FoodSnapshot; quantity: number }): boolean {
  const request = foodPickRequestFor(id);
  if (!request) return false;
  useFoodPickerStore.setState({ request: null });
  request.onPick(pick);
  return true;
}

export function cancelFoodPick(id: string | undefined): void {
  if (foodPickRequestFor(id)) useFoodPickerStore.setState({ request: null });
}

/**
 * Snapshots handed to the food screen so a saved food (recent or favourite) can still be shown
 * when its source is gone or offline. Kept in memory only.
 */
const handoff = new Map<string, FoodSnapshot>();

export function handOffSnapshot(snapshot: FoodSnapshot): void {
  if (handoff.size > 50) handoff.clear();
  handoff.set(snapshot.foodId, snapshot);
}

export function handedOffSnapshot(foodId: string): FoodSnapshot | null {
  return handoff.get(foodId) ?? null;
}
