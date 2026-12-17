/**
 * On-device answers for the Coach tab.
 *
 * No AI service is connected yet, so the coach answers a fixed set of topics from the person's own
 * logs, each with the research it leans on and its limits. Free-form questions are routed to the
 * closest topic by keywords, or answered honestly with what the coach can do today. Questions
 * about pain, illness, medication, pregnancy or eating concerns are referred to a professional and
 * never answered, and anything suggesting self-harm gets crisis contacts first.
 *
 * Every answer is phrased supportively, and nobody under 18 is given weight-loss or calorie advice.
 */
import type { DayNutrition } from '@/features/ai-coach/logic/insights';
import { MUSCLE_GROUP_LABELS, MUSCLE_GROUPS, type MuscleGroup } from '@/features/exercises/types';
import type { PrimaryGoal } from '@/features/profile/types';
import { formatLoad, formatPercentChange } from '@/features/progress/logic/overview';
import { consecutiveTrainingDays, sessionDayKey } from '@/features/progress/logic/progress';
import { detectPersonalRecords, estimateOneRepMax, RECORD_LABELS, summarizeSession } from '@/features/workouts/logic/performance';
import { bestsByExercise } from '@/features/workouts/logic/records';
import type { SessionExercise, WorkoutSession } from '@/features/workouts/types';
import { addDays, compareDayKeys, diffInDays, formatDayShort, relativeDayPhrase, type DayKey } from '@/utils/dates';
import { formatDurationWords, formatNumber, formatVolume, formatWeight, type UnitSystem } from '@/utils/units';

export type CoachTopic = 'workout' | 'split' | 'nutrition' | 'overload' | 'recovery' | 'hydration';
export type CoachRoute = CoachTopic | 'crisis' | 'safety' | 'unknown';

export interface CoachReference {
  source: string;
  finding: string;
}

export interface CoachAnswer {
  route: CoachRoute;
  title: string;
  summary: string;
  /** What the person's own logs show. */
  fromLogs: string[];
  /** Evidence-informed guidance. */
  guidance: string[];
  references: CoachReference[];
  limitations: string | null;
  action: { label: string; href: string } | null;
}

export interface CoachContext {
  today: DayKey;
  firstName: string | null;
  isMinor: boolean;
  goal: PrimaryGoal | null;
  hideWeight: boolean;
  hideCalories: boolean;
  unitSystem: UnitSystem;
  /** The weekly workout target. */
  workoutsPerWeek: number | null;
  /** Workouts in any order; only completed ones are used. */
  sessions: readonly WorkoutSession[];
  /** The days before today, most recent first (up to 7). */
  recentDays: readonly DayNutrition[];
  targets: {
    caloriesKcal: number | null;
    proteinG: number | null;
    waterMl: number | null;
    trackCalories: boolean;
    trackMacros: boolean;
    trackWater: boolean;
  };
  latestTrendKg: number | null;
}

/** The prompts offered under the chat, in the order of the designs. */
export const SUGGESTED_PROMPTS: readonly { topic: CoachTopic; label: string }[] = [
  { topic: 'split', label: 'Improve my split' },
  { topic: 'nutrition', label: 'Review my nutrition' },
  { topic: 'overload', label: 'Explain progressive overload' },
];

/** Longest question the coach reads; anything after it is ignored. */
export const MAX_QUESTION_LENGTH = 300;

/** Published sources the answers lean on. Findings are paraphrased in plain language. */
export const REFERENCES = {
  frequency2016: {
    source: 'Schoenfeld, Ogborn & Krieger (2016), Sports Medicine',
    finding: 'Training a muscle at least twice a week produced more growth than training it once a week.',
  },
  frequency2019: {
    source: 'Schoenfeld, Grgic & Krieger (2019), Journal of Sports Sciences',
    finding: 'With the same weekly sets, how often a muscle was trained made little difference, so frequency mainly helps fit the sets in.',
  },
  volume2017: {
    source: 'Schoenfeld, Ogborn & Krieger (2017), Journal of Sports Sciences',
    finding: 'More weekly sets led to more muscle growth, with 10 or more sets per muscle a week showing the largest gains.',
  },
  who2020: {
    source: 'World Health Organization guidelines on physical activity (Bull et al., 2020), British Journal of Sports Medicine',
    finding: 'Adults should do muscle-strengthening activities that work all major muscle groups on two or more days a week.',
  },
  acsm2009: {
    source: 'American College of Sports Medicine position stand on progression models in resistance training (2009), Medicine & Science in Sports & Exercise',
    finding: 'Increase the load by about 2–10% once you can do one or two reps more than your target on two sessions in a row.',
  },
  failure2023: {
    source: 'Refalo et al. (2023), Sports Medicine',
    finding: 'Sets stopped a few reps short of failure built muscle about as well as sets taken to failure.',
  },
  protein2018: {
    source: 'Morton et al. (2018), British Journal of Sports Medicine',
    finding: 'Extra protein stopped adding measurable muscle gains at about 1.6 g per kg of body weight a day, on average.',
  },
  issn2017: {
    source: 'International Society of Sports Nutrition position stand on protein and exercise (Jäger et al., 2017)',
    finding: 'About 1.4–2.0 g of protein per kg a day suits most people who exercise, spread over meals of roughly 20–40 g.',
  },
  cut2014: {
    source: 'Helms, Aragon & Fitschen (2014), Journal of the International Society of Sports Nutrition',
    finding: 'Losing about 0.5–1% of body weight a week helps keep muscle while dieting.',
  },
  bulk2019: {
    source: 'Iraki et al. (2019), Sports',
    finding: 'Gaining about 0.25–0.5% of body weight a week is enough for most people building muscle, and limits extra fat gain.',
  },
  sleep2015: {
    source: 'American Academy of Sleep Medicine and Sleep Research Society consensus (Watson et al., 2015), Sleep',
    finding: 'Adults should regularly sleep 7 or more hours a night.',
  },
  rest2016: {
    source: 'Schoenfeld et al. (2016), Journal of Strength and Conditioning Research',
    finding: 'In trained men, resting 3 minutes between sets led to more strength and muscle gains than resting 1 minute.',
  },
  water2010: {
    source: 'European Food Safety Authority, dietary reference values for water (2010), EFSA Journal',
    finding: 'Adequate total water intake is about 2.0 L a day for women and 2.5 L for men, from drinks and food together.',
  },
} as const satisfies Record<string, CoachReference>;

/* ------------------------------------------------------------------ routing */

const CRISIS = /\b(suicid\w*|kill(ing)? (my ?self|myself)|end(ing)? (it all|my life)|self[- ]?harm\w*|(want|going|try(ing)?) to hurt myself|want to die|don'?t want to (live|be alive))\b/;
const SAFETY =
  /\b(pain|pains|painful|hurts?|hurting|injur\w*|dizz\w*|faint\w*|pregnan\w*|breastfeed\w*|medication\w*|meds|prescri\w*|doctor|diabet\w*|blood pressure|heart (condition|problem|disease)|eating disorder\w*|anorexi\w*|bulimi\w*|binge\w*|purg\w*|starv\w*|laxative\w*|steroid\w*|sarms?|ozempic|semaglutide)\b/;
/** Checked in this order, so the first topic wins a tie. */
const TOPIC_PATTERNS: readonly [CoachTopic, RegExp][] = [
  ['split', /\b(split|routine|program\w*|(training|workout|gym) plans?|schedule|frequency|full[- ]body|push|pull|legs|upper|lower|days? (a|per) week|times (a|per) week|how often)\b/g],
  ['workout', /\b(analy[sz]\w*|last (workout|session)|latest (workout|session)|my (workout|session)|today'?s (workout|session))\b/g],
  ['overload', /\b(overload|progressive|progression|progressing|stronger|strength|plateau\w*|stall\w*|stuck|heavier|add(ing)? weight|increase (the )?weight)\b/g],
  ['nutrition', /\b(nutrition|diet\w*|food|eat|eating|meal plans?|meals?|calorie\w*|kcal|protein|macros?|carb\w*|fats?|bulk\w*|cut|cutting|lose weight|weight loss|gain weight|surplus|deficit)\b/g],
  ['recovery', /\b(recover\w*|rest|resting|sleep\w*|sore|soreness|tired|fatigue\w*|deload\w*|overtrain\w*)\b/g],
  ['hydration', /\b(water|hydrat\w*|drink\w*|thirst\w*|electrolyte\w*|fluids?)\b/g],
];

function normalize(text: string): string {
  return text
    .slice(0, MAX_QUESTION_LENGTH)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Picks what a typed question is about. Crisis and safety come first, whatever else it mentions. */
export function routeQuestion(text: string): CoachRoute {
  const q = normalize(text);
  if (!q) return 'unknown';
  if (CRISIS.test(q)) return 'crisis';
  if (SAFETY.test(q)) return 'safety';
  let best: CoachTopic | null = null;
  let bestScore = 0;
  for (const [topic, pattern] of TOPIC_PATTERNS) {
    const score = q.match(pattern)?.length ?? 0;
    if (score > bestScore) {
      best = topic;
      bestScore = score;
    }
  }
  return best ?? 'unknown';
}

/* ------------------------------------------------------------------ helpers */

function count(n: number, one: string, many = `${one}s`): string {
  return `${formatNumber(n)} ${n === 1 ? one : many}`;
}

function timesAWeek(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  if (rounded === 1) return 'once a week';
  if (rounded === 2) return 'twice a week';
  return `${formatNumber(rounded, 1)} times a week`;
}

/** "today", "yesterday" or "on Tue, Dec 15", to follow a workout's name. */
function onDay(day: DayKey, today: DayKey): string {
  const phrase = relativeDayPhrase(day, today);
  return Math.abs(diffInDays(today, day)) <= 1 ? phrase : `on ${phrase}`;
}

/** Lower-cases only the first letter, so "Best estimated 1RM" keeps its "1RM". */
function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function listWords(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function completedNewestFirst(sessions: readonly WorkoutSession[]): WorkoutSession[] {
  return sessions.filter((s) => s.status === 'completed').sort((a, b) => b.startedAt.localeCompare(a.startedAt) || b.id.localeCompare(a.id));
}

function inLastDays(sessions: readonly WorkoutSession[], today: DayKey, days: number): WorkoutSession[] {
  const from = addDays(today, -(days - 1));
  return sessions.filter((s) => {
    const day = sessionDayKey(s);
    return compareDayKeys(day, from) >= 0 && compareDayKeys(day, today) <= 0;
  });
}

function workingSets(entry: SessionExercise) {
  return entry.skipped ? [] : entry.sets.filter((s) => s.completedAt !== null && s.setType !== 'warmup');
}

/** Average reps in reserve over sets that recorded it, using RIR, or 10 − RPE. */
function averageReserve(session: WorkoutSession): { average: number; sets: number } | null {
  const values: number[] = [];
  for (const entry of session.exercises) {
    for (const set of workingSets(entry)) {
      if (set.rir !== null && Number.isFinite(set.rir)) values.push(set.rir);
      else if (set.rpe !== null && Number.isFinite(set.rpe)) values.push(Math.max(0, 10 - set.rpe));
      else if (set.toFailure) values.push(0);
    }
  }
  if (values.length < 3) return null;
  return { average: values.reduce((a, b) => a + b, 0) / values.length, sets: values.length };
}

function answer(route: CoachRoute, parts: Partial<Omit<CoachAnswer, 'route'>> & { title: string; summary: string }): CoachAnswer {
  return { route, fromLogs: [], guidance: [], references: [], limitations: null, action: null, ...parts };
}

/* ------------------------------------------------------------------ answers */

export function greeting(firstName: string | null): string {
  const name = firstName?.trim().split(/\s+/)[0]?.slice(0, 40);
  return `Hey${name ? ` ${name}` : ''}! I can review your routine, explain training concepts or help you explore nutrition strategies. For now I answer from what you log, worked out on your device.`;
}

function analyzeWorkout(ctx: CoachContext): CoachAnswer {
  const sessions = completedNewestFirst(ctx.sessions);
  const latest = sessions[0];
  if (!latest) {
    return answer('workout', {
      title: 'No workout to analyze yet',
      summary: 'Finish a workout and I’ll break it down: sets, volume, records and how it compares with last time.',
      action: { label: 'Go to Train', href: '/train' },
    });
  }
  const summary = summarizeSession(latest);
  const day = sessionDayKey(latest);
  const earlier = sessions.slice(1);
  const ids = new Set(latest.exercises.map((e) => e.exerciseId));
  const previous = (latest.routineId ? earlier.find((s) => s.routineId === latest.routineId) : undefined) ?? earlier.find((s) => s.exercises.some((e) => ids.has(e.exerciseId))) ?? null;
  const records = detectPersonalRecords(latest, bestsByExercise(earlier));
  const fromLogs: string[] = [];
  const guidance: string[] = [];
  // Each reference is added with the advice it supports.
  const references: CoachReference[] = [];

  const duration = summary.durationSeconds > 0 ? ` in ${formatDurationWords(summary.durationSeconds)}` : '';
  fromLogs.push(`${latest.name} ${onDay(day, ctx.today)}: ${count(summary.workingSets, 'working set')} across ${count(summary.exercisesCompleted, 'exercise')}${duration}.`);

  let change: number | null = null;
  if (previous) {
    const before = summarizeSession(previous).volumeKg;
    if (before > 0 && summary.volumeKg > 0) change = ((summary.volumeKg - before) / before) * 100;
  }
  if (summary.volumeKg > 0) {
    const versus = previous && change !== null ? `${formatPercentChange(change)} compared with your ${previous.name} ${onDay(sessionDayKey(previous), ctx.today)}` : null;
    if (!ctx.hideWeight) fromLogs.push(`Volume: ${formatLoad(summary.volumeKg, ctx.unitSystem)}${versus ? `, ${versus}` : ''}.`);
    else if (versus) fromLogs.push(`Volume ${versus}.`);
  }
  if (records.length > 0) {
    // One mention per exercise, with all of its records: "Barbell Bench Press (heaviest weight and best set volume)".
    const lifts = new Map<string, { name: string; kinds: string[] }>();
    for (const r of records) {
      const lift = lifts.get(r.exerciseId) ?? { name: r.exerciseName, kinds: [] };
      lift.kinds.push(lowerFirst(RECORD_LABELS[r.kind]));
      lifts.set(r.exerciseId, lift);
    }
    const named = [...lifts.values()].map((l) => `${l.name} (${listWords(l.kinds)})`);
    const shown = named.length > 3 ? `${named.slice(0, 3).join(', ')} and ${count(named.length - 3, 'more exercise')}` : listWords(named);
    fromLogs.push(`New ${records.length === 1 ? 'record' : 'records'}: ${shown}.`);
  }
  const groups = summary.groupSets;
  const top = MUSCLE_GROUPS.filter((g) => groups[g] >= 1)
    .sort((a, b) => groups[b] - groups[a])
    .slice(0, 3);
  if (top.length > 0) fromLogs.push(`Most of the work went to ${listWords(top.map((g) => MUSCLE_GROUP_LABELS[g].toLowerCase()))}.`);

  const reserve = averageReserve(latest);
  if (reserve) {
    fromLogs.push(`Average reps in reserve: ${formatNumber(reserve.average, 1)} over ${count(reserve.sets, 'set')}.`);
    references.push(REFERENCES.failure2023);
    if (reserve.average <= 3) guidance.push('Most sets ended within about three reps of failure, a range research links with good muscle growth. There’s no need to go all the way to failure on every set.');
    else if (reserve.average > 4) guidance.push('Many sets stopped well short of failure. Taking some of them to about 1–3 reps in reserve, with good form, may help you progress.');
    else guidance.push('Your effort sits around 3–4 reps in reserve. Taking your last set of each exercise a little closer to failure, with good form, can add a useful push.');
  } else {
    guidance.push('Log reps in reserve (RIR) or RPE on your sets and I can comment on your effort too.');
  }
  if (change !== null && change <= -15) guidance.push('Volume was well below last time. An easier day now and then is fine; if it keeps happening, look at sleep, food and stress.');
  else if (change !== null && change >= 10) {
    guidance.push('You did more total work than last time. More weekly sets are linked to more growth, but add them gradually so your recovery keeps up.');
    references.push(REFERENCES.volume2017);
  }
  guidance.push(
    records.length > 0
      ? 'New records are a good sign your training is working. Keep adding reps or weight in small steps.'
      : 'Next time, aim to beat this session by one rep or a small amount of weight on your main lifts.',
  );
  references.push(REFERENCES.acsm2009);

  return answer('workout', {
    title: `Your ${latest.name}`,
    summary: previous ? `Here’s how it went, compared with your previous ${previous.name}.` : 'Here’s how it went. Log the same workout again and I’ll compare the two.',
    fromLogs,
    guidance,
    references,
    limitations: 'Volume (weight × reps) is a rough measure of work: it doesn’t capture effort, tempo or technique, and it isn’t comparable between different exercises.',
    action: { label: 'Open workout', href: `/workout/${encodeURIComponent(latest.id)}` },
  });
}

const SPLIT_LIMITATIONS = 'These studies mostly followed young, healthy adults for 6–12 weeks, and people respond very differently. Set counts come from your logs, with secondary muscles counted as half a set.';

function splitAnswer(ctx: CoachContext): CoachAnswer {
  const recent = inLastDays(completedNewestFirst(ctx.sessions), ctx.today, 28);
  if (recent.length === 0) {
    return answer('split', {
      title: 'Let’s build your split',
      summary: 'You haven’t logged a workout in the last four weeks, so here’s a simple place to start.',
      guidance: [
        'Two or three full-body workouts a week train every major muscle about twice a week, a time-efficient way to start.',
        'Doing muscle-strengthening work on two or more days a week is part of the WHO physical activity guidelines.',
        'Begin with a few hard sets per muscle and add more as you recover well.',
      ],
      references: [REFERENCES.who2020, REFERENCES.frequency2016],
      limitations: SPLIT_LIMITATIONS,
      action: { label: 'Browse plans', href: '/train' },
    });
  }
  const perWeek = recent.length / 4;
  const totals: Record<MuscleGroup, number> = { chest: 0, back: 0, shoulders: 0, arms: 0, core: 0, legs: 0 };
  const sessionsHitting: Record<MuscleGroup, number> = { chest: 0, back: 0, shoulders: 0, arms: 0, core: 0, legs: 0 };
  for (const s of recent) {
    const groups = summarizeSession(s).groupSets;
    for (const g of MUSCLE_GROUPS) {
      totals[g] += groups[g];
      if (groups[g] >= 1) sessionsHitting[g] += 1;
    }
  }
  const weekly = (g: MuscleGroup) => totals[g] / 4;
  const label = (g: MuscleGroup) => MUSCLE_GROUP_LABELS[g].toLowerCase();
  const none = MUSCLE_GROUPS.filter((g) => weekly(g) < 0.5);
  const low = MUSCLE_GROUPS.filter((g) => weekly(g) >= 0.5 && weekly(g) < 10);
  const onceAWeek = MUSCLE_GROUPS.filter((g) => weekly(g) >= 0.5 && sessionsHitting[g] / 4 < 1.5);
  const target = ctx.workoutsPerWeek;

  const fromLogs = [
    `You trained ${timesAWeek(perWeek)} over the last 4 weeks${target ? ` (your target is ${target})` : ''}.`,
    `Hard sets per week: ${MUSCLE_GROUPS.map((g) => `${MUSCLE_GROUP_LABELS[g]} ${formatNumber(weekly(g), weekly(g) % 1 === 0 ? 0 : 1)}`).join(' · ')}.`,
  ];
  if (none.length > 0) fromLogs.push(`No direct work: ${listWords(none.map(label))}.`);
  if (onceAWeek.length > 0) fromLogs.push(`Trained about once a week: ${listWords(onceAWeek.map(label))}.`);

  const guidance: string[] = [];
  const references: CoachReference[] = [];
  if (onceAWeek.length > 0) {
    guidance.push('Training each muscle about twice a week tends to beat once a week, mostly because it makes room for more good-quality sets. Split those sets over two sessions rather than piling more into one day.');
    references.push(REFERENCES.frequency2016, REFERENCES.frequency2019);
  }
  if (low.length > 0 || none.length > 0) {
    guidance.push(
      recent.length < 8
        ? 'You’re still building the habit, and even a few hard sets per muscle a week bring good gains. Add sets gradually as your recovery allows.'
        : `More weekly sets generally means more growth, with 10 or more hard sets per muscle a week linked to the largest gains. Add one or two sets a week to the muscles you most want to bring up${low.length > 0 ? `, such as ${listWords(low.slice(0, 2).map(label))}` : ''}, rather than all at once.`,
    );
    references.push(REFERENCES.volume2017);
  }
  if (target && perWeek < target - 0.5) guidance.push('You’re training less often than your target. A shorter plan you can keep up beats a longer one you miss.');
  if (guidance.length === 0) {
    guidance.push('Your split already trains every muscle group about twice a week with solid volume. Keep it, and focus on progressing your main lifts.');
    references.push(REFERENCES.frequency2016, REFERENCES.volume2017);
  }
  return answer('split', {
    title: 'Your training split',
    summary: 'Here’s how your last four weeks spread across your muscles, and what the research suggests.',
    fromLogs,
    guidance,
    references,
    limitations: SPLIT_LIMITATIONS,
    action: { label: 'See your plans', href: '/train' },
  });
}

function nutritionAnswer(ctx: CoachContext): CoachAnswer {
  const logged = ctx.recentDays.slice(0, 7).filter((d) => d.entries > 0);
  const fromLogs: string[] = [];
  const guidance: string[] = [];
  const references: CoachReference[] = [];
  const limitations =
    'Averages only include days you logged, and food logs are often incomplete. Targets are estimates, and needs vary with body size, age, activity and health. This isn’t a meal plan; a registered dietitian can give personal advice.';

  if (logged.length > 0) {
    fromLogs.push(`You logged food on ${logged.length} of the last 7 days.`);
    const kcalDays = logged.filter((d) => d.caloriesKcal !== null && Number.isFinite(d.caloriesKcal));
    if (!ctx.hideCalories && kcalDays.length > 0) {
      const avg = kcalDays.reduce((t, d) => t + d.caloriesKcal!, 0) / kcalDays.length;
      const target = ctx.targets.trackCalories ? ctx.targets.caloriesKcal : null;
      fromLogs.push(`Average ${formatNumber(avg)} kcal a day${target ? `, against your ${formatNumber(target)} kcal target` : ''}.`);
    }
  }
  const proteinDays = logged.filter((d) => d.proteinG !== null && Number.isFinite(d.proteinG));
  const avgProtein = proteinDays.length > 0 ? proteinDays.reduce((t, d) => t + d.proteinG!, 0) / proteinDays.length : null;
  if (avgProtein !== null) {
    const target = ctx.targets.trackMacros ? ctx.targets.proteinG : null;
    const hits = target ? proteinDays.filter((d) => d.proteinG! >= target).length : 0;
    fromLogs.push(`Average protein ${formatNumber(avgProtein)} g a day${target ? `; you reached your ${formatNumber(target)} g target on ${hits} of ${proteinDays.length} days` : ''}.`);
  }

  if (ctx.isMinor) {
    guidance.push(
      'While you’re still growing, regular meals and snacks matter more than exact numbers. Include protein foods like eggs, dairy, beans, fish or meat through the day.',
      'If you’re unsure whether you’re eating enough, talk to a parent, doctor or dietitian.',
    );
  } else {
    const perKg = avgProtein !== null && ctx.latestTrendKg !== null && ctx.latestTrendKg > 0 && !ctx.hideWeight ? avgProtein / ctx.latestTrendKg : null;
    if (perKg !== null) {
      fromLogs.push(`That’s about ${formatNumber(perKg, 1)} g of protein per kg of body weight.`);
      if (perKg < 1.4) guidance.push('Your protein is below the 1.4–2.0 g per kg range that suits most active people. Adding a protein source to each meal is an easy way to close the gap.');
      else if (perKg >= 1.6) guidance.push('You’re at or above about 1.6 g per kg, the point where extra protein stops adding measurable muscle on average, so there’s no need to push it higher.');
      else guidance.push('You’re in the range that suits most active people. About 1.6 g per kg is a good everyday aim.');
    } else {
      guidance.push('About 1.6 g of protein per kg of body weight a day is where extra protein stops adding measurable muscle on average; 1.4–2.0 g per kg suits most active people.');
    }
    guidance.push('Spreading it over three or four meals of roughly 20–40 g each makes it easier to reach.');
    references.push(REFERENCES.protein2018, REFERENCES.issn2017);
    if (ctx.goal === 'lose_fat') {
      guidance.push('Aim to lose about 0.5–1% of your body weight a week. Faster loss makes it harder to keep muscle and energy.');
      references.push(REFERENCES.cut2014);
    } else if (ctx.goal === 'build_muscle') {
      guidance.push('A small surplus is enough: gaining about 0.25–0.5% of your body weight a week limits extra fat gain.');
      references.push(REFERENCES.bulk2019);
    }
  }
  if (logged.length > 0 && logged.length < 4) guidance.push('With only a few days logged, treat these numbers as a rough guide.');

  return answer('nutrition', {
    title: logged.length > 0 ? 'Your nutrition this week' : 'Let’s look at your food',
    summary: logged.length > 0 ? 'Here’s what your last seven days of logs show.' : 'You haven’t logged any food in the last 7 days, so here are the basics. Log a few days and I’ll look at your own numbers.',
    fromLogs,
    guidance,
    references,
    limitations,
    action: logged.length > 0 ? { label: 'Open food diary', href: '/nutrition' } : { label: 'Add food', href: '/food/search' },
  });
}

interface BestSet {
  day: DayKey;
  weightKg: number | null;
  reps: number;
  /** Estimated 1RM for weighted sets, otherwise the reps. */
  score: number;
}

function bestSetOf(entry: SessionExercise, day: DayKey): BestSet | null {
  let best: BestSet | null = null;
  const weighted = entry.snapshot.trackingType === 'weight_reps' || entry.snapshot.trackingType === 'weighted_bodyweight';
  for (const set of workingSets(entry)) {
    if (set.reps === null || !Number.isFinite(set.reps) || set.reps < 1) continue;
    const score = weighted ? estimateOneRepMax(set.weightKg, set.reps) : set.reps;
    if (score === null || !Number.isFinite(score)) continue;
    if (!best || score > best.score) best = { day, weightKg: weighted ? set.weightKg : null, reps: set.reps, score };
  }
  return best;
}

/** First and latest best sets of the most-logged exercises over the last eight weeks. */
export function liftProgress(sessions: readonly WorkoutSession[], today: DayKey, limit = 3): { name: string; first: BestSet; last: BestSet }[] {
  const recent = inLastDays(completedNewestFirst(sessions), today, 56).reverse();
  const byExercise = new Map<string, { name: string; sets: BestSet[] }>();
  for (const session of recent) {
    const day = sessionDayKey(session);
    for (const entry of session.exercises) {
      const type = entry.snapshot.trackingType;
      if (type !== 'weight_reps' && type !== 'weighted_bodyweight' && type !== 'bodyweight_reps') continue;
      const best = bestSetOf(entry, day);
      if (!best) continue;
      const item = byExercise.get(entry.exerciseId) ?? { name: entry.snapshot.name, sets: [] };
      item.sets.push(best);
      byExercise.set(entry.exerciseId, item);
    }
  }
  return [...byExercise.values()]
    .filter((x) => x.sets.length >= 2)
    .sort((a, b) => b.sets.length - a.sets.length || a.name.localeCompare(b.name))
    .slice(0, Math.max(0, limit))
    .map((x) => ({ name: x.name, first: x.sets[0]!, last: x.sets[x.sets.length - 1]! }));
}

function overloadAnswer(ctx: CoachContext): CoachAnswer {
  const step = ctx.unitSystem === 'imperial' ? '5 lb' : '2.5 kg';
  const fromLogs = liftProgress(ctx.sessions, ctx.today).map(({ name, first, last }) => {
    const since = `since ${formatDayShort(first.day)}`;
    if (first.weightKg === null || last.weightKg === null) return `${name}: ${count(first.reps, 'rep')} → ${count(last.reps, 'rep')} ${since}.`;
    if (ctx.hideWeight) return `${name}: estimated strength ${formatPercentChange(((last.score - first.score) / first.score) * 100)} ${since}.`;
    return `${name}: ${formatWeight(first.weightKg, ctx.unitSystem)} × ${first.reps} → ${formatWeight(last.weightKg, ctx.unitSystem)} × ${last.reps} ${since}.`;
  });
  if (fromLogs.length === 0) fromLogs.push('Log the same exercise a few times and I’ll show how it’s progressing here.');
  return answer('overload', {
    title: 'Progressive overload',
    summary: 'Progressive overload means gradually asking a little more of your muscles over time, so they keep a reason to adapt.',
    fromLogs,
    guidance: [
      'A simple way is double progression: pick a rep range such as 8–12, add reps at the same weight each session, and once every set reaches the top of the range, add a little weight and build back up.',
      `Add about 2–10% load once you can do one or two reps more than your target on two sessions in a row. That’s usually about ${step} on bigger lifts.`,
      'More reps, an extra set or cleaner technique at the same weight all count as progress too.',
      'Sets that stop a rep or a few short of failure build muscle about as well as going to failure, with less fatigue.',
    ],
    references: [REFERENCES.acsm2009, REFERENCES.failure2023],
    limitations: 'Progress isn’t a straight line: sleep, stress, food and technique all play a part. Only add weight when your form holds, and stop if something hurts.',
    action: { label: 'View progress', href: '/progress' },
  });
}

function recoveryAnswer(ctx: CoachContext): CoachAnswer {
  const sessions = completedNewestFirst(ctx.sessions);
  const days = new Set(inLastDays(sessions, ctx.today, 7).map(sessionDayKey));
  const streak = consecutiveTrainingDays(ctx.today, sessions.map(sessionDayKey));
  const fromLogs = [`You trained on ${days.size} of the last 7 days${streak >= 3 ? `, including ${streak} days in a row` : ''}.`];
  const guidance: string[] = [];
  if (streak >= 6) guidance.push('Consider an easier day or a rest day soon. Your body adapts while it recovers, not only while you train.');
  else if (days.size >= 6) guidance.push('That’s a lot of training days. Make sure at least one or two of them are easier.');
  guidance.push(
    'Most adults need 7 or more hours of sleep a night, and much of your recovery happens then.',
    'Between hard sets of big lifts, resting 2–3 minutes helps you keep your reps and weight up.',
    'Soreness after new exercises is normal and usually fades within a few days. Sharp or lasting pain is a reason to stop and get it checked.',
  );
  return answer('recovery', {
    title: 'Recovery and rest',
    summary: 'Training is the stimulus; recovery is when you adapt.',
    fromLogs,
    guidance,
    references: [REFERENCES.sleep2015, REFERENCES.rest2016],
    limitations: 'Recovery needs vary with age, training history, stress and health. Ongoing fatigue or poor sleep is worth raising with a doctor.',
    action: { label: 'Rest timer settings', href: '/profile/preferences' },
  });
}

function hydrationAnswer(ctx: CoachContext): CoachAnswer {
  const days = ctx.recentDays.slice(0, 7).filter((d) => d.waterMl > 0 && Number.isFinite(d.waterMl));
  const target = ctx.targets.trackWater ? ctx.targets.waterMl : null;
  const fromLogs =
    days.length > 0
      ? [
          `You logged water on ${days.length} of the last 7 days, averaging ${formatVolume(days.reduce((t, d) => t + d.waterMl, 0) / days.length, ctx.unitSystem)}${target ? ` against your ${formatVolume(target, ctx.unitSystem)} target` : ''}.`,
        ]
      : ['You haven’t logged any water in the last 7 days.'];
  const guidance = ctx.isMinor
    ? ['Drink regularly through the day, with meals and around training, and more when it’s hot.', 'Pale yellow urine is a simple everyday check.']
    : [
        'Total water needs are about 2.0 L a day for women and 2.5 L for men, from drinks and food together. Drinks usually supply most of it.',
        'You need more in hot weather and during long or sweaty sessions. Pale yellow urine is a practical everyday check.',
      ];
  return answer('hydration', {
    title: 'Water and hydration',
    summary: 'Small, regular drinks through the day are easier than catching up at night.',
    fromLogs,
    guidance,
    references: ctx.isMinor ? [] : [REFERENCES.water2010],
    limitations: 'Needs vary with body size, climate and activity. Some health conditions mean limiting fluids; if you’ve been told to, follow your doctor’s advice.',
    action: { label: 'Log water', href: '/nutrition' },
  });
}

/** The coach's answer to a topic or a routed question. */
export function coachAnswer(route: CoachRoute, ctx: CoachContext): CoachAnswer {
  switch (route) {
    case 'workout':
      return analyzeWorkout(ctx);
    case 'split':
      return splitAnswer(ctx);
    case 'nutrition':
      return nutritionAnswer(ctx);
    case 'overload':
      return overloadAnswer(ctx);
    case 'recovery':
      return recoveryAnswer(ctx);
    case 'hydration':
      return hydrationAnswer(ctx);
    case 'crisis':
      return answer('crisis', {
        title: 'You don’t have to face this alone',
        summary:
          'If you’re thinking about harming yourself, please reach out to someone now. If you’re in immediate danger, call your local emergency number. In the US and Canada you can call or text 988; in the UK and Ireland you can call Samaritans on 116 123. Talking to someone you trust can help too.',
      });
    case 'safety':
      return answer('safety', {
        title: 'That’s one for a professional',
        summary:
          'I can’t give advice about pain, injury, illness, medication, pregnancy or concerns about eating. A doctor, physiotherapist or registered dietitian can look at your situation properly. If you have chest pain, trouble breathing or feel faint, stop exercising and get medical help right away.',
      });
    case 'unknown':
      return answer('unknown', {
        title: 'I can’t answer that one yet',
        summary:
          'Free-form questions need the full AI coach, which isn’t connected yet. For now I can answer from your own logs about your last workout, your split, nutrition, progressive overload, recovery and hydration. Try one of the suggestions.',
      });
  }
}
