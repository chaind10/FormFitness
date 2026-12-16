/**
 * The exercise and food pickers hand a choice back to the screen that asked, through a one-time
 * request id. A stale or hand-made link (`?pick=…`) must never deliver anything.
 */
import { cancelPick, completePick, openExercisePicker, pickRequestFor, usePickerStore } from '@/features/exercises/picker';
import type { Exercise } from '@/features/exercises/types';
import {
  cancelFoodPick,
  completeFoodPick,
  foodPickRequestFor,
  handedOffSnapshot,
  handOffSnapshot,
  openFoodPicker,
  useFoodPickerStore,
} from '@/features/nutrition/food-picker';

import { foodSnapshot } from '../../helpers/factories';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (href: unknown) => mockPush(href) } }));

const ex = (id: string) => ({ id, name: id }) as unknown as Exercise;

beforeEach(() => {
  usePickerStore.setState({ request: null });
  useFoodPickerStore.setState({ request: null });
});

function lastPickId(): string {
  const href = mockPush.mock.calls.at(-1)?.[0] as { params: { pick: string } };
  return href.params.pick;
}

describe('exercise picker', () => {
  it('opens the library with a one-time id and filters', () => {
    openExercisePicker({ onPick: jest.fn(), group: 'chest' as never, category: 'strength' as never });
    const href = mockPush.mock.calls[0][0];
    expect(href).toEqual({ pathname: '/exercises', params: { pick: expect.stringMatching(/^p[a-z0-9]+$/), group: 'chest', category: 'strength' } });
  });

  it('fills in sensible defaults', () => {
    openExercisePicker({ onPick: jest.fn(), max: -5 });
    expect(pickRequestFor(lastPickId())).toMatchObject({ mode: 'multiple', title: 'Add exercises', confirmVerb: 'Add', max: 1, suggestedIds: [], excludeIds: [] });
  });

  it('delivers a choice once, to the screen that asked', () => {
    const onPick = jest.fn();
    openExercisePicker({ onPick, max: 2 });
    const id = lastPickId();
    expect(completePick(id, [ex('a'), ex('b'), ex('c')])).toBe(true);
    expect(onPick).toHaveBeenCalledWith([ex('a'), ex('b')]);
    expect(completePick(id, [ex('a')])).toBe(false);
    expect(onPick).toHaveBeenCalledTimes(1);
  });

  it('delivers at most one exercise in single mode', () => {
    const onPick = jest.fn();
    openExercisePicker({ onPick, mode: 'single', max: 10 });
    completePick(lastPickId(), [ex('a'), ex('b')]);
    expect(onPick).toHaveBeenCalledWith([ex('a')]);
  });

  it.each([undefined, '', 'p123', 'anything'])('ignores a link that does not match the request (%p)', (id) => {
    const onPick = jest.fn();
    openExercisePicker({ onPick });
    expect(pickRequestFor(id)).toBeNull();
    expect(completePick(id ?? '', [ex('a')])).toBe(false);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('replaces an older request: its link stops working', () => {
    const first = jest.fn();
    openExercisePicker({ onPick: first });
    const oldId = lastPickId();
    openExercisePicker({ onPick: jest.fn() });
    expect(lastPickId()).not.toBe(oldId);
    expect(completePick(oldId, [ex('a')])).toBe(false);
    expect(first).not.toHaveBeenCalled();
  });

  it('cancels only its own request', () => {
    openExercisePicker({ onPick: jest.fn() });
    const id = lastPickId();
    cancelPick('other');
    expect(pickRequestFor(id)).not.toBeNull();
    cancelPick(id);
    expect(pickRequestFor(id)).toBeNull();
  });
});

describe('food picker', () => {
  it('opens food search with a one-time id', () => {
    openFoodPicker({ title: 'Add ingredient', confirmLabel: 'Add', onPick: jest.fn() });
    expect(mockPush.mock.calls.at(-1)?.[0]).toEqual({ pathname: '/food/search', params: { pick: expect.stringMatching(/^f[a-z0-9]+$/) } });
  });

  it('delivers the chosen food and amount once', () => {
    const onPick = jest.fn();
    openFoodPicker({ title: 'Add ingredient', confirmLabel: 'Add', onPick });
    const id = lastPickId();
    const pick = { food: foodSnapshot(), quantity: 2 };
    expect(completeFoodPick(id, pick)).toBe(true);
    expect(onPick).toHaveBeenCalledWith(pick);
    expect(completeFoodPick(id, pick)).toBe(false);
  });

  it('ignores ids it did not issue', () => {
    const onPick = jest.fn();
    openFoodPicker({ title: 'x', confirmLabel: 'Add', onPick });
    expect(foodPickRequestFor('f0')).toBeNull();
    expect(completeFoodPick('f0', { food: foodSnapshot(), quantity: 1 })).toBe(false);
    cancelFoodPick('f0');
    expect(foodPickRequestFor(lastPickId())).not.toBeNull();
    cancelFoodPick(lastPickId());
    expect(foodPickRequestFor(lastPickId())).toBeNull();
    expect(onPick).not.toHaveBeenCalled();
  });

  it('keeps handed-off snapshots in memory with a bound', () => {
    const first = foodSnapshot({ foodId: 'usda:1' });
    handOffSnapshot(first);
    expect(handedOffSnapshot('usda:1')).toEqual(first);
    expect(handedOffSnapshot('usda:2')).toBeNull();
    for (let i = 0; i < 60; i++) handOffSnapshot(foodSnapshot({ foodId: `usda:${100 + i}` }));
    // The store is cleared once it passes 50 entries rather than growing without limit.
    expect(handedOffSnapshot('usda:1')).toBeNull();
    expect(handedOffSnapshot('usda:159')).not.toBeNull();
  });
});
