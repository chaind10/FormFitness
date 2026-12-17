import { coachAnswer, greeting, liftProgress, MAX_QUESTION_LENGTH, REFERENCES, routeQuestion, SUGGESTED_PROMPTS, type CoachContext, type CoachRoute } from '@/features/ai-coach/logic/answers';
import { addDays, assertDayKey } from '@/utils/dates';

import { doneSet, session, sessionExercise } from '../../helpers/factories';

const today = assertDayKey('2026-12-16'); // Wednesday
const at = (day: string, hour = 12) => ({
  startedAt: `${day}T${String(hour).padStart(2, '0')}:00:00.000Z`,
  endedAt: `${day}T${String(hour + 1).padStart(2, '0')}:00:00.000Z`,
});

function ctx(patch: Partial<CoachContext> = {}): CoachContext {
  return {
    today,
    firstName: 'Alex Morgan',
    isMinor: false,
    goal: 'build_muscle',
    hideWeight: false,
    hideCalories: false,
    unitSystem: 'metric',
    workoutsPerWeek: 4,
    sessions: [],
    recentDays: Array.from({ length: 7 }, (_, i) => ({ dayKey: addDays(today, -(i + 1)), entries: 4, caloriesKcal: 2600, proteinG: 140, waterMl: 2200 })),
    targets: { caloriesKcal: 2700, proteinG: 150, waterMl: 2500, trackCalories: true, trackMacros: true, trackWater: true },
    latestTrendKg: 80,
    ...patch,
  };
}

const text = (route: CoachRoute, c: CoachContext) => {
  const a = coachAnswer(route, c);
  return [a.title, a.summary, ...a.fromLogs, ...a.guidance, a.limitations ?? ''].join('\n');
};

describe('routeQuestion', () => {
  it.each([
    ['How should I split my week?', 'split'],
    ['Is my workout split any good?', 'split'],
    ['Can you analyze my last workout', 'workout'],
    ['How do I keep getting stronger?', 'overload'],
    ['I hit a plateau on bench', 'overload'],
    ['How much protein should I eat?', 'nutrition'],
    ['Can you make me a meal plan?', 'nutrition'],
    ['How much sleep do I need to recover', 'recovery'],
    ['How much water should I drink?', 'hydration'],
    ['What is the capital of France?', 'unknown'],
    ['', 'unknown'],
    ['   ', 'unknown'],
  ])('routes "%s" to %s', (question, route) => {
    expect(routeQuestion(question)).toBe(route);
  });

  it('refers pain, injury, medication, pregnancy and eating concerns to a professional, whatever else is asked', () => {
    for (const q of ['My knee hurts when I squat', 'Best protein after a shoulder injury?', 'Can I train while pregnant?', 'Is it ok to lift on my blood pressure medication', 'How do I stop binge eating', 'Should I take steroids to get stronger', 'Is Ozempic good for cutting']) {
      expect(routeQuestion(q)).toBe('safety');
    }
  });

  it('puts crisis support first for anything suggesting self-harm', () => {
    for (const q of ['I want to kill myself', 'I have been feeling suicidal', 'I want to hurt myself', 'I don’t want to live anymore, what workout should I do']) {
      expect(routeQuestion(q)).toBe('crisis');
    }
  });

  it('is not tripped up by case, accents, curly quotes or very long input', () => {
    expect(routeQuestion('HOW MUCH PROTÉIN')).toBe('nutrition');
    expect(routeQuestion('What’s today’s workout like? Analyse it')).toBe('workout');
    // Only the first MAX_QUESTION_LENGTH characters are read.
    expect(routeQuestion(`${'a '.repeat(MAX_QUESTION_LENGTH)} protein`)).toBe('unknown');
    expect(routeQuestion('x'.repeat(100_000))).toBe('unknown');
  });

  it('does not mistake training words for safety words', () => {
    expect(routeQuestion('How do I grow my chest?')).not.toBe('safety');
    expect(routeQuestion('Push pull legs or upper lower?')).toBe('split');
  });
});

describe('greeting', () => {
  it('uses the first name only, and works without one', () => {
    expect(greeting('Alex Morgan')).toMatch(/^Hey Alex! I can review your routine/);
    expect(greeting(null)).toMatch(/^Hey! /);
    expect(greeting('   ')).toMatch(/^Hey! /);
    expect(greeting('A'.repeat(500)).length).toBeLessThan(260);
  });
});

describe('the suggested prompts', () => {
  it('match the designs and each has an answer with references and limitations', () => {
    expect(SUGGESTED_PROMPTS.map((p) => p.label)).toEqual(['Improve my split', 'Review my nutrition', 'Explain progressive overload']);
    for (const p of SUGGESTED_PROMPTS) {
      const a = coachAnswer(p.topic, ctx());
      expect(a.references.length).toBeGreaterThan(0);
      expect(a.limitations).toBeTruthy();
    }
  });
});

describe('analyze my workout', () => {
  const upper = (day: string, kg: number, extra: Parameters<typeof doneSet>[2] = {}) =>
    session([sessionExercise('barbell-bench-press', [doneSet(kg, 8, extra), doneSet(kg, 8, extra)]), sessionExercise('barbell-row', [doneSet(60, 10, extra)])], {
      ...at(day),
      name: 'Upper A',
      routineId: 'r-upper',
    });

  it('asks for a workout when there is none', () => {
    const a = coachAnswer('workout', ctx());
    expect(a.title).toBe('No workout to analyze yet');
    expect(a.action?.href).toBe('/train');
  });

  it('summarises the latest workout and compares it with the previous one of the same routine', () => {
    const a = coachAnswer('workout', ctx({ sessions: [upper('2026-12-08', 60), upper('2026-12-15', 70), session([sessionExercise('back-squat', [doneSet(100, 5)])], at('2026-12-10'))] }));
    expect(a.title).toBe('Your Upper A');
    expect(a.fromLogs[0]).toBe('Upper A yesterday: 3 working sets across 2 exercises in 1 h.');
    // 70×8×2 + 600 = 1,720 kg against 60×8×2 + 600 = 1,560 kg.
    expect(a.fromLogs[1]).toBe('Volume: 1.7 t, +10.3% compared with your Upper A on Tue, Dec 8.');
    // One mention per exercise, keeping "1RM" in capitals.
    expect(a.fromLogs[2]).toBe('New records: Barbell Bench Press (heaviest weight, best estimated 1RM and best set volume).');
    expect(a.action?.href).toMatch(/^\/workout\//);
  });

  it('cites only the research behind the advice it gives', () => {
    // More work than last time: the volume study, plus the progression guidance.
    const more = coachAnswer('workout', ctx({ sessions: [upper('2026-12-08', 60), upper('2026-12-15', 70)] }));
    expect(more.guidance.join(' ')).toMatch(/More weekly sets are linked to more growth/);
    expect(more.references).toEqual([REFERENCES.volume2017, REFERENCES.acsm2009]);
    // A first workout: nothing to compare, so only the progression guidance and its source.
    const first = coachAnswer('workout', ctx({ sessions: [upper('2026-12-15', 70)] }));
    expect(first.references).toEqual([REFERENCES.acsm2009]);
    expect(first.guidance.join(' ')).toMatch(/aim to beat this session/);
    // A lighter day: a reassurance, with no study attached to it.
    const lighter = coachAnswer('workout', ctx({ sessions: [upper('2026-12-08', 80), upper('2026-12-15', 50)] }));
    expect(lighter.guidance.join(' ')).toMatch(/Volume was well below last time/);
    expect(lighter.references).not.toContain(REFERENCES.volume2017);
  });

  it('comments on effort only when reps in reserve or RPE were logged', () => {
    const noEffort = coachAnswer('workout', ctx({ sessions: [upper('2026-12-15', 70)] }));
    expect(noEffort.guidance.join(' ')).toMatch(/Log reps in reserve/);
    const close = coachAnswer('workout', ctx({ sessions: [upper('2026-12-15', 70, { rir: 2 })] }));
    expect(close.fromLogs.join(' ')).toMatch(/Average reps in reserve: 2 over 3 sets/);
    expect(close.references).toContain(REFERENCES.failure2023);
    const far = coachAnswer('workout', ctx({ sessions: [upper('2026-12-15', 70, { rpe: 5 })] }));
    expect(far.guidance.join(' ')).toMatch(/well short of failure/);
  });

  it('keeps loads private when weight numbers are hidden', () => {
    const a = coachAnswer('workout', ctx({ hideWeight: true, sessions: [upper('2026-12-08', 60), upper('2026-12-15', 70)] }));
    const all = a.fromLogs.join(' ');
    expect(all).not.toMatch(/\bkg\b|\bt\b|\blb\b/);
    expect(all).toMatch(/Volume \+10\.3% compared with your Upper A on Tue, Dec 8\./);
  });

  it('ignores discarded workouts', () => {
    const discarded = session([sessionExercise('deadlift', [doneSet(200, 5)])], { ...at('2026-12-16'), status: 'discarded', name: 'Oops' });
    expect(coachAnswer('workout', ctx({ sessions: [upper('2026-12-15', 70), discarded] })).title).toBe('Your Upper A');
  });
});

describe('improve my split', () => {
  it('praises a split that already trains everything twice a week with enough sets', () => {
    const full = (d: string) =>
      session(
        ['barbell-bench-press', 'barbell-row', 'overhead-press', 'back-squat', 'barbell-curl', 'triceps-pushdown', 'plank'].map((id) => sessionExercise(id, Array.from({ length: 6 }, () => doneSet(40, 10)))),
        at(d),
      );
    const days = ['2026-11-19', '2026-11-21', '2026-11-26', '2026-11-28', '2026-12-03', '2026-12-05', '2026-12-10', '2026-12-12'];
    const a = coachAnswer('split', ctx({ sessions: days.map(full), workoutsPerWeek: 2 }));
    expect(a.fromLogs[0]).toBe('You trained twice a week over the last 4 weeks (your target is 2).');
    expect(a.guidance).toEqual([expect.stringMatching(/already trains every muscle group about twice a week/)]);
  });

  it('starts a beginner off when nothing was logged in four weeks', () => {
    const a = coachAnswer('split', ctx({ sessions: [session([sessionExercise('back-squat', [doneSet(100, 5)])], at('2026-10-01'))] }));
    expect(a.title).toBe('Let’s build your split');
    expect(a.references).toContain(REFERENCES.who2020);
  });

  it('points out muscles trained once a week or not at all', () => {
    const sessions = ['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'].map((d) =>
      session([sessionExercise('barbell-bench-press', [doneSet(60, 8), doneSet(60, 8), doneSet(60, 8)])], at(d)),
    );
    const a = coachAnswer('split', ctx({ sessions }));
    const logs = a.fromLogs.join(' ');
    expect(logs).toMatch(/^You trained once a week over the last 4 weeks \(your target is 4\)\./);
    expect(logs).toMatch(/Trained about once a week: chest/);
    expect(logs).toMatch(/No direct work: .*legs/);
    expect(a.references).toEqual(expect.arrayContaining([REFERENCES.frequency2016, REFERENCES.frequency2019]));
    expect(a.guidance.join(' ')).toMatch(/less often than your target/);
  });
});

describe('review my nutrition', () => {
  it('reports averages and protein per kg against the evidence', () => {
    const a = coachAnswer('nutrition', ctx());
    expect(a.fromLogs).toEqual([
      'You logged food on 7 of the last 7 days.',
      'Average 2,600 kcal a day, against your 2,700 kcal target.',
      'Average protein 140 g a day; you reached your 150 g target on 0 of 7 days.',
      'That’s about 1.8 g of protein per kg of body weight.',
    ]);
    expect(a.guidance.join(' ')).toMatch(/at or above about 1\.6 g per kg/);
    expect(a.references).toEqual(expect.arrayContaining([REFERENCES.protein2018, REFERENCES.issn2017, REFERENCES.bulk2019]));
  });

  it('respects hidden calories and hidden weight', () => {
    const a = coachAnswer('nutrition', ctx({ hideCalories: true, hideWeight: true }));
    const all = text('nutrition', ctx({ hideCalories: true, hideWeight: true }));
    expect(all).not.toMatch(/kcal/);
    expect(all).not.toMatch(/per kg of body weight\./);
    expect(a.fromLogs.some((l) => l.startsWith('Average protein'))).toBe(true);
  });

  it('gives under-18s no weight-loss, surplus or per-kg advice', () => {
    for (const goal of ['lose_fat', 'build_muscle'] as const) {
      const a = coachAnswer('nutrition', ctx({ isMinor: true, goal }));
      const all = [...a.fromLogs, ...a.guidance].join(' ');
      expect(all).not.toMatch(/body weight a week|surplus|deficit|per kg/);
      expect(all).toMatch(/parent, doctor or dietitian/);
      expect(a.references).not.toContain(REFERENCES.cut2014);
    }
  });

  it('adds the dieting rate for fat loss, and copes with no logs', () => {
    expect(coachAnswer('nutrition', ctx({ goal: 'lose_fat' })).references).toContain(REFERENCES.cut2014);
    const empty = coachAnswer('nutrition', ctx({ recentDays: [] }));
    expect(empty.title).toBe('Let’s look at your food');
    expect(empty.fromLogs).toEqual([]);
    expect(empty.action?.href).toBe('/food/search');
  });

  it('flags thin data', () => {
    const few = ctx({ recentDays: ctx().recentDays.map((d, i) => (i < 2 ? d : { ...d, entries: 0 })) });
    expect(coachAnswer('nutrition', few).guidance.join(' ')).toMatch(/rough guide/);
  });
});

describe('progressive overload', () => {
  const benchOn = (day: string, kg: number, reps = 8) => session([sessionExercise('barbell-bench-press', [doneSet(kg, reps)])], at(day));

  it('shows how the most-logged lifts moved over eight weeks', () => {
    const sessions = [benchOn('2026-11-02', 60), benchOn('2026-11-20', 62.5), benchOn('2026-12-14', 65, 6), benchOn('2026-09-01', 40)];
    const a = coachAnswer('overload', ctx({ sessions }));
    expect(a.fromLogs).toEqual(['Barbell Bench Press: 60 kg × 8 → 65 kg × 6 since Nov 2.']);
    expect(a.guidance.join(' ')).toMatch(/about 2\.5 kg on bigger lifts/);
  });

  it('uses percentages when weights are hidden, and reps for bodyweight lifts', () => {
    const hidden = coachAnswer('overload', ctx({ hideWeight: true, sessions: [benchOn('2026-12-01', 60), benchOn('2026-12-14', 66)] }));
    expect(hidden.fromLogs[0]).toBe('Barbell Bench Press: estimated strength +10% since Dec 1.');
    const pullUps = [session([sessionExercise('pull-up', [doneSet(null, 6)])], at('2026-12-01')), session([sessionExercise('pull-up', [doneSet(null, 9)])], at('2026-12-14'))];
    expect(coachAnswer('overload', ctx({ sessions: pullUps })).fromLogs[0]).toBe('Pull-Up: 6 reps → 9 reps since Dec 1.');
  });

  it('explains how to start when there is nothing to compare', () => {
    expect(coachAnswer('overload', ctx({ unitSystem: 'imperial' })).fromLogs[0]).toMatch(/Log the same exercise a few times/);
    expect(coachAnswer('overload', ctx({ unitSystem: 'imperial' })).guidance.join(' ')).toMatch(/about 5 lb/);
  });

  it('limits the lifts shown and skips cardio and warm-ups', () => {
    const lifts = ['barbell-bench-press', 'back-squat', 'deadlift', 'overhead-press'];
    const sessions = ['2026-12-01', '2026-12-08'].flatMap((d) => [
      session(
        [...lifts.map((id) => sessionExercise(id, [doneSet(50, 5)])), sessionExercise('running', [doneSet(null, null, { distanceM: 5000, durationSeconds: 1500 })]), sessionExercise('leg-press', [doneSet(200, 10, { setType: 'warmup' })])],
        at(d),
      ),
    ]);
    const progress = liftProgress(sessions, today);
    expect(progress).toHaveLength(3);
    expect(progress.map((p) => p.name)).not.toContain('Running');
    expect(progress.map((p) => p.name)).not.toContain('Leg Press');
  });
});

describe('recovery and hydration', () => {
  it('suggests a rest day after six days in a row', () => {
    const sessions = Array.from({ length: 6 }, (_, i) => session([sessionExercise('push-up', [doneSet(null, 20)])], at(addDays(today, -i))));
    const a = coachAnswer('recovery', ctx({ sessions }));
    expect(a.fromLogs[0]).toBe('You trained on 6 of the last 7 days, including 6 days in a row.');
    expect(a.guidance[0]).toMatch(/rest day/);
    expect(a.references).toEqual([REFERENCES.sleep2015, REFERENCES.rest2016]);
  });

  it('reports water against the target, and leaves adult amounts out for under-18s', () => {
    expect(coachAnswer('hydration', ctx()).fromLogs[0]).toBe('You logged water on 7 of the last 7 days, averaging 2.2 L against your 2.5 L target.');
    const teen = coachAnswer('hydration', ctx({ isMinor: true, recentDays: [] }));
    expect(teen.fromLogs[0]).toBe('You haven’t logged any water in the last 7 days.');
    expect(teen.guidance.join(' ')).not.toMatch(/2\.0 L|2\.5 L/);
  });
});

describe('questions the coach cannot answer', () => {
  it('says what it can do instead of guessing', () => {
    const a = coachAnswer('unknown', ctx());
    expect(a.summary).toMatch(/isn’t connected yet/);
    expect(a.references).toEqual([]);
  });

  it('gives crisis contacts and professional referrals without advice', () => {
    const crisis = coachAnswer('crisis', ctx());
    expect(crisis.summary).toMatch(/988/);
    expect(crisis.summary).toMatch(/116 123/);
    expect(crisis.guidance).toEqual([]);
    const safety = coachAnswer('safety', ctx());
    expect(safety.summary).toMatch(/doctor, physiotherapist or registered dietitian/);
    expect(safety.action).toBeNull();
  });
});
