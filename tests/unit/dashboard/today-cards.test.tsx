/**
 * The Today and Train cards from the designs: the four-segment rings, the week strip, "Today's
 * training" and "Current program", in each of their states.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { RING_SEGMENTS, segmentFills } from '@/components/charts/ProgressRing';
import { WeekCalendar } from '@/components/charts/WeekCalendar';
import { buildRings } from '@/features/dashboard/components/NutritionRings';
import { routineSummary, TodayWorkoutCard } from '@/features/dashboard/components/TodayWorkoutCard';
import type { ConsistencyDay } from '@/features/progress/logic/progress';
import { ProgramCard, whenPhrase } from '@/features/workouts/components/ProgramCard';
import { currentPlan } from '@/features/workouts/programs';
import type { Routine, RoutineExercise, SetTarget, WorkoutSession } from '@/features/workouts/types';
import { ThemeProvider } from '@/theme/ThemeProvider';
import type { DayKey, Weekday } from '@/utils/dates';

import { doneSet, session, sessionExercise, snapshot } from '../../helpers/factories';

const mockStart = {
  active: null as WorkoutSession | null,
  startEmpty: jest.fn(),
  startRoutine: jest.fn(),
  resume: jest.fn(),
};
jest.mock('@/features/workouts/active/useStartWorkout', () => ({ useStartWorkout: () => mockStart }));

const mockPush = jest.fn();
const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (href: unknown) => mockPush(href), navigate: (href: unknown) => mockNavigate(href) },
}));

const day = (d: string) => d as DayKey;
// 2026-12-17 is a Thursday.
const TODAY = day('2026-12-17');

function target(repsMin: number, repsMax: number): SetTarget {
  return { setType: 'working', repsMin, repsMax, weightKg: null, durationSeconds: null, distanceM: null };
}

function exercise(id: string, targets: SetTarget[]): RoutineExercise {
  return { id: `re-${id}`, exerciseId: id, snapshot: snapshot(id), supersetGroup: null, restSeconds: 90, notes: null, targets };
}

let n = 0;
function routine(name: string, weekdays: Weekday[], exercises: RoutineExercise[] = [exercise('barbell-bench-press', [target(8, 12)])]): Routine {
  n += 1;
  return {
    id: `routine-${n}`,
    name,
    notes: null,
    scheduledWeekdays: weekdays,
    position: n,
    archivedAt: null,
    exercises,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

beforeEach(() => {
  mockStart.active = null;
  jest.clearAllMocks();
});

async function show(ui: React.ReactElement) {
  return render(<ThemeProvider>{ui}</ThemeProvider>);
}

describe('ring segments', () => {
  it('fills the four segments one after another', () => {
    expect(RING_SEGMENTS).toBe(4);
    expect(segmentFills(0)).toEqual([0, 0, 0, 0]);
    expect(segmentFills(0.125)).toEqual([0.5, 0, 0, 0]);
    expect(segmentFills(0.5)).toEqual([1, 1, 0, 0]);
    expect(segmentFills(0.8)[2]).toBe(1);
    expect(segmentFills(0.8)[3]).toBeCloseTo(0.2);
    expect(segmentFills(1)).toEqual([1, 1, 1, 1]);
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])('stays within the ring for %p', (bad) => {
    for (const fill of segmentFills(bad)) {
      expect(fill).toBeGreaterThanOrEqual(0);
      expect(fill).toBeLessThanOrEqual(1);
    }
  });

  it('supports other segment counts', () => {
    expect(segmentFills(0.5, 2)).toEqual([1, 0]);
    expect(segmentFills(0.5, 1)).toEqual([0.5]);
  });
});

describe('ring labels', () => {
  const targets = { caloriesKcal: 2700, proteinG: 160, waterMl: 2500, trackCalories: true, trackMacros: true, trackWater: true };

  it('shows the amount inside the ring and the target below it, as in the designs', () => {
    const [calories, protein, water] = buildRings({ caloriesKcal: 1840, proteinG: 124, waterMl: 1500, targets, hideCalories: false, unitSystem: 'metric' });
    expect([calories?.displayValue, calories?.caption, calories?.targetLabel]).toEqual(['1,840', 'kcal', '2,700']);
    expect([protein?.displayValue, protein?.caption, protein?.targetLabel]).toEqual(['124 g', 'protein', '160 g']);
    expect([water?.displayValue, water?.caption, water?.targetLabel]).toEqual(['1.5 L', 'water', '2.5 L']);
  });

  it('never puts a hidden calorie amount in any label', () => {
    const [calories] = buildRings({ caloriesKcal: 1840, proteinG: 124, waterMl: 1500, targets, hideCalories: true, unitSystem: 'metric' });
    expect(calories?.displayValue).toBe('');
    expect(JSON.stringify(calories)).not.toMatch(/1,?840|2,?700/);
  });
});

describe('week strip', () => {
  function weekDay(dayKey: string, weekday: Weekday, extra: Partial<ConsistencyDay>): ConsistencyDay {
    const d: ConsistencyDay = { dayKey: day(dayKey), weekday, isToday: false, isFuture: false, completed: false, planned: false, status: 'rest', ...extra };
    return { ...d, status: d.completed ? 'completed' : d.planned ? 'planned' : 'rest' };
  }

  it('describes every day for screen readers, never as a miss', async () => {
    await show(
      <WeekCalendar
        days={[
          weekDay('2026-12-14', 1, { completed: true, planned: true }),
          weekDay('2026-12-15', 2, { planned: true }),
          weekDay('2026-12-16', 3, {}),
          weekDay('2026-12-17', 4, { isToday: true, planned: true }),
          weekDay('2026-12-18', 5, { isFuture: true, planned: true }),
        ]}
      />,
    );
    expect(screen.getByLabelText(/Monday.*14.*workout completed/)).toBeOnTheScreen();
    expect(screen.getByLabelText(/Tuesday.*15.*, planned$/)).toBeOnTheScreen();
    expect(screen.getByLabelText(/Wednesday.*16.*rest day/)).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Today, Thursday.*17.*workout planned/)).toBeOnTheScreen();
    expect(screen.getByLabelText(/Friday.*18.*workout planned/)).toBeOnTheScreen();
    expect(screen.queryByLabelText(/missed|failed/i)).toBeNull();
  });
});

describe("Today's training card", () => {
  const upper = routine('Upper body A', [4], [
    exercise('barbell-bench-press', [target(4, 6), target(4, 6), target(4, 6)]),
    exercise('barbell-row', [target(8, 12), target(8, 12), target(8, 12)]),
  ]);
  const lower = routine('Lower body A', [6]);

  it('summarises a routine by exercises and focus, falling back to sets', () => {
    expect(routineSummary(upper)).toBe('2 exercises · Strength & hypertrophy');
    const timed = routine('Plank day', [1], [exercise('plank', [{ ...target(1, 1), repsMin: null, repsMax: null, durationSeconds: 60 }])]);
    expect(routineSummary(timed)).toBe('1 exercise · 1 sets');
  });

  it('offers to start the routine planned for today', async () => {
    await show(<TodayWorkoutCard routine={upper} completedToday={[]} next={{ routine: lower, day: day('2026-12-19') }} today={TODAY} />);
    expect(screen.getByText("Today's training")).toBeOnTheScreen();
    expect(screen.getByText('Upper body A')).toBeOnTheScreen();
    await act(async () => fireEvent.press(screen.getByTestId('start-planned')));
    expect(mockStart.startRoutine).toHaveBeenCalledWith(upper);
  });

  it('cannot start an empty routine', async () => {
    await show(<TodayWorkoutCard routine={routine('Empty', [4], [])} completedToday={[]} next={null} today={TODAY} />);
    expect(screen.getByTestId('start-planned')).toBeDisabled();
  });

  it('shows the workout in progress before anything else', async () => {
    mockStart.active = session([sessionExercise('push-up', [doneSet(null, 10), { ...doneSet(null, 10), completedAt: null }])], {
      status: 'active',
      endedAt: null,
      name: 'Evening session',
    });
    await show(<TodayWorkoutCard routine={upper} completedToday={[]} next={null} today={TODAY} />);
    expect(screen.getByText('Workout in progress')).toBeOnTheScreen();
    expect(screen.getByText(/1 set done$/)).toBeOnTheScreen();
    await act(async () => fireEvent.press(screen.getByTestId('continue-workout')));
    expect(mockStart.resume).toHaveBeenCalled();
  });

  it('celebrates a finished workout and links to it', async () => {
    const done = session([sessionExercise('push-up', [doneSet(null, 10)])], { id: 'done-1', name: 'Upper body A' });
    await show(<TodayWorkoutCard routine={null} completedToday={[done]} next={{ routine: lower, day: day('2026-12-18') }} today={TODAY} />);
    expect(screen.getByText('Workout done')).toBeOnTheScreen();
    expect(screen.getByText('Nice work. Next up: Lower body A tomorrow.')).toBeOnTheScreen();
    await act(async () => fireEvent.press(screen.getByTestId('view-today-workout')));
    expect(mockPush).toHaveBeenCalledWith('/workout/done-1');
  });

  it('calls a day without training a rest day when a plan exists', async () => {
    await show(<TodayWorkoutCard routine={null} completedToday={[]} next={{ routine: lower, day: day('2026-12-19') }} today={TODAY} />);
    expect(screen.getByText('Rest day')).toBeOnTheScreen();
    expect(screen.getByText(/Next up: Lower body A on Saturday\./)).toBeOnTheScreen();
    expect(screen.queryByTestId('today-choose-program')).toBeNull();
  });

  it('points to the programs when there is no plan', async () => {
    await show(<TodayWorkoutCard routine={null} completedToday={[]} next={null} today={TODAY} />);
    expect(screen.getByText('No workout planned')).toBeOnTheScreen();
    await act(async () => fireEvent.press(screen.getByTestId('today-choose-program')));
    expect(mockNavigate).toHaveBeenCalledWith('/train');
    await act(async () => fireEvent.press(screen.getByTestId('quick-start')));
    expect(mockStart.startEmpty).toHaveBeenCalled();
  });
});

describe('Current program card', () => {
  const days = [routine('Upper body A', [1]), routine('Lower body A', [2]), routine('Upper body B', [4]), routine('Lower body B', [5])];
  const plan = currentPlan(days)!;
  const onChoose = jest.fn();

  it('words the next workout', () => {
    expect(whenPhrase(day('2026-12-18'), TODAY)).toBe('tomorrow');
    expect(whenPhrase(day('2026-12-21'), TODAY)).toBe('on Monday');
  });

  it("names the program and starts today's workout", async () => {
    await show(<ProgramCard plan={plan} todaysRoutine={days[2]!} doneToday={false} next={{ routine: days[3]!, day: day('2026-12-18') }} today={TODAY} experienceLevel={null} onChoose={onChoose} />);
    expect(screen.getByText('Upper / Lower split')).toBeOnTheScreen();
    expect(screen.getByText('4 days per week · Intermediate')).toBeOnTheScreen();
    expect(screen.getByText('Today: Upper body B')).toBeOnTheScreen();
    await act(async () => fireEvent.press(screen.getByTestId('start-today')));
    expect(mockStart.startRoutine).toHaveBeenCalledWith(days[2]);
    await act(async () => fireEvent.press(screen.getByTestId('change-program')));
    expect(onChoose).toHaveBeenCalled();
  });

  it('offers the next workout on a rest day', async () => {
    await show(<ProgramCard plan={plan} todaysRoutine={null} doneToday={false} next={{ routine: days[3]!, day: day('2026-12-18') }} today={TODAY} experienceLevel={null} onChoose={onChoose} />);
    expect(screen.getByText('Rest day today. Next: Lower body B tomorrow.')).toBeOnTheScreen();
    await act(async () => fireEvent.press(screen.getByTestId('start-next')));
    expect(mockStart.startRoutine).toHaveBeenCalledWith(days[3]);
  });

  it('says when today is done', async () => {
    await show(<ProgramCard plan={plan} todaysRoutine={null} doneToday next={{ routine: days[3]!, day: day('2026-12-18') }} today={TODAY} experienceLevel={null} onChoose={onChoose} />);
    expect(screen.getByText('Done for today. Next: Lower body B tomorrow.')).toBeOnTheScreen();
  });

  it('labels a custom schedule with the person’s own level', async () => {
    const custom = currentPlan([routine('Mobility', [0, 3])])!;
    await show(<ProgramCard plan={custom} todaysRoutine={null} doneToday={false} next={null} today={TODAY} experienceLevel="beginner" onChoose={onChoose} />);
    expect(screen.getByText('Your weekly plan')).toBeOnTheScreen();
    expect(screen.getByText('2 days per week · Beginner')).toBeOnTheScreen();
  });

  it('asks for a program when there is none', async () => {
    await show(<ProgramCard plan={null} todaysRoutine={null} doneToday={false} next={null} today={TODAY} experienceLevel={null} onChoose={onChoose} />);
    expect(screen.getByText('No program yet')).toBeOnTheScreen();
    expect(screen.queryByTestId('change-program')).toBeNull();
    await act(async () => fireEvent.press(screen.getByTestId('choose-program')));
    expect(onChoose).toHaveBeenCalled();
  });

  it('continues a workout in progress instead of starting another', async () => {
    mockStart.active = session([], { status: 'active', endedAt: null, name: 'Upper body B' });
    await show(<ProgramCard plan={plan} todaysRoutine={days[2]!} doneToday={false} next={null} today={TODAY} experienceLevel={null} onChoose={onChoose} />);
    expect(screen.queryByTestId('start-today')).toBeNull();
    await act(async () => fireEvent.press(screen.getByTestId('continue-workout')));
    expect(mockStart.resume).toHaveBeenCalled();
  });
});
