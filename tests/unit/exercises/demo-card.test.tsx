/**
 * The exercise demonstration card and the production sign-off gate behind it.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { ExerciseDemoCard } from '@/features/exercises/components/ExerciseDemoCard';
import { EXERCISE_CATALOG } from '@/features/exercises/catalog/exercises';
import { ALL_DEMOS, demoFor } from '@/features/exercises/demos/library';
import { DEMO_REVIEWS, demoFingerprint, displayableDemo, reviewFor, type DemoReview } from '@/features/exercises/demos/review';
import type { Exercise } from '@/features/exercises/types';
import { ThemeProvider } from '@/theme/ThemeProvider';

const squat = EXERCISE_CATALOG.find((e) => e.id === 'back-squat')!;
const squatDemo = demoFor('back-squat')!;

function signOff(overrides: Partial<DemoReview> = {}): Record<string, DemoReview> {
  return { 'back-squat': { reviewer: 'A Coach', qualification: 'CSCS', date: '2027-01-15', fingerprint: demoFingerprint(squatDemo), ...overrides } };
}

async function renderCard(props: Parameters<typeof ExerciseDemoCard>[0]) {
  await render(
    <ThemeProvider>
      <ExerciseDemoCard {...props} />
    </ThemeProvider>,
  );
}

describe('demo sign-off gate', () => {
  it('shows every demo outside production, marked as awaiting review', () => {
    for (const env of ['development', 'preview', 'test'] as const) {
      expect(displayableDemo('back-squat', env, {})).toEqual({ demo: squatDemo, reviewed: false });
    }
  });

  it('hides unreviewed demos in production', () => {
    expect(displayableDemo('back-squat', 'production', {})).toBeNull();
  });

  it('shows a signed-off demo in production while it matches what was reviewed', () => {
    expect(displayableDemo('back-squat', 'production', signOff())).toEqual({ demo: squatDemo, reviewed: true });
    expect(displayableDemo('back-squat', 'production', signOff({ fingerprint: '00000000' }))).toBeNull();
  });

  it('ignores incomplete sign-offs', () => {
    for (const bad of [{ reviewer: '  ' }, { qualification: '' }, { date: '15/01/2027' }, { date: '' }]) {
      expect(reviewFor(squatDemo, signOff(bad))).toBeNull();
    }
  });

  it('has no demo for unknown or hostile ids', () => {
    for (const id of ['', 'nope', '__proto__', 'constructor', 'toString', 'back-squat '.repeat(20)]) {
      expect(displayableDemo(id, 'development', signOff())).toBeNull();
    }
  });

  it('fingerprints the poses, so any change voids the sign-off', () => {
    const print = demoFingerprint(squatDemo);
    expect(print).toMatch(/^[0-9a-f]{8}$/);
    expect(demoFingerprint(squatDemo)).toBe(print);
    const moved = { ...squatDemo, keyframes: [{ ...squatDemo.keyframes[0]!, torso: 9 }, squatDemo.keyframes[1]!] };
    expect(demoFingerprint(moved)).not.toBe(print);
    expect(demoFingerprint({ ...squatDemo, summary: `${squatDemo.summary} ` })).not.toBe(print);
    expect(new Set(ALL_DEMOS.map(demoFingerprint)).size).toBe(ALL_DEMOS.length);
  });

  it('only holds sign-offs that still match a current demo', () => {
    for (const [id, review] of Object.entries(DEMO_REVIEWS)) {
      const demo = demoFor(id);
      expect(demo).toBeDefined();
      expect(reviewFor(demo!)).toEqual(review);
    }
  });
});

describe('ExerciseDemoCard', () => {
  it('shows the start and end images first, with the positions read out', async () => {
    await renderCard({ exercise: squat, shown: { demo: squatDemo, reviewed: false } });
    expect(screen.getByLabelText(`Barbell Back Squat. Start position: ${squat.startPosition}`)).toBeTruthy();
    expect(screen.getByLabelText(`Barbell Back Squat. End position: ${squat.endPosition}`)).toBeTruthy();
    expect(screen.getByText('Start')).toBeTruthy();
    expect(screen.getByText('End')).toBeTruthy();
    expect(screen.queryByTestId('exercise-demo-player')).toBeNull();
    expect(screen.getByText('Awaiting coach review')).toBeTruthy();
    expect(screen.getByText('Main muscles')).toBeTruthy();
    expect(screen.getByText('Also works')).toBeTruthy();
  });

  it('plays the animation on request, pauses, and goes back to the stills', async () => {
    jest.useFakeTimers();
    try {
      await renderCard({ exercise: squat, shown: { demo: squatDemo, reviewed: true } });
      expect(screen.queryByText('Awaiting coach review')).toBeNull();
      await act(async () => fireEvent.press(screen.getByTestId('exercise-demo-play')));
      expect(screen.getByTestId('exercise-demo-player')).toBeTruthy();
      expect(screen.getByLabelText(/Barbell Back Squat demonstration, playing\. Side view\./)).toBeTruthy();
      await act(async () => {
        jest.advanceTimersByTime(500);
      });
      await act(async () => fireEvent.press(screen.getByLabelText('Pause demonstration')));
      expect(screen.getByLabelText(/demonstration, paused/)).toBeTruthy();
      expect(screen.getByLabelText('Play demonstration')).toBeTruthy();
      await act(async () => fireEvent.press(screen.getByTestId('exercise-demo-back')));
      expect(screen.queryByTestId('exercise-demo-player')).toBeNull();
      expect(screen.getByTestId('exercise-demo-play')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('pauses while the screen is out of view', async () => {
    await renderCard({ exercise: squat, active: false, shown: { demo: squatDemo, reviewed: true } });
    await act(async () => fireEvent.press(screen.getByTestId('exercise-demo-play')));
    expect(screen.getByLabelText(/demonstration, playing/)).toBeTruthy();
  });

  it('falls back to the written steps when this build may not show a demo', async () => {
    await renderCard({ exercise: squat, shown: null });
    expect(screen.getByTestId('exercise-media-placeholder')).toBeTruthy();
    expect(screen.queryByTestId('exercise-demo')).toBeNull();
  });

  it('never shows a built-in demo for a custom exercise', async () => {
    const custom: Exercise = { ...squat, isCustom: true };
    await renderCard({ exercise: custom });
    expect(screen.getByTestId('exercise-media-placeholder')).toBeTruthy();
  });

  it('labels the stills of looping cardio demos by their own captions', async () => {
    const running = EXERCISE_CATALOG.find((e) => e.id === 'running')!;
    await renderCard({ exercise: running, shown: { demo: demoFor('running')!, reviewed: false } });
    expect(screen.getByText('Stride')).toBeTruthy();
    expect(screen.getByText('Opposite stride')).toBeTruthy();
    expect(screen.getByLabelText('Running. Stride')).toBeTruthy();
  });
});
