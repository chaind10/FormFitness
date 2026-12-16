/**
 * Rule-based coaching insights.
 *
 * These run on-device without any AI provider. Each rule is deliberately conservative,
 * evidence-informed and phrased supportively: no shaming, no alarming language, and no
 * weight-loss or restriction messages for anyone under 18.
 */

import type { PrimaryGoal } from '@/features/profile/types';
import type { PatternBalance } from '@/features/progress/logic/progress';
import type { DayKey } from '@/utils/dates';

export type InsightCategory = 'getting_started' | 'training' | 'nutrition' | 'hydration' | 'recovery' | 'consistency';

export interface Insight {
  id: string;
  category: InsightCategory;
  title: string;
  body: string;
  /** Higher shows first. */
  priority: number;
  action?: { label: string; href: string };
}

export interface DayNutrition {
  dayKey: DayKey;
  entries: number;
  caloriesKcal: number | null;
  proteinG: number | null;
  waterMl: number;
}

export interface InsightContext {
  today: DayKey;
  isMinor: boolean;
  goal: PrimaryGoal | null;
  hideWeight: boolean;
  hideCalories: boolean;
  targets: {
    caloriesKcal: number | null;
    proteinG: number | null;
    waterMl: number | null;
    workoutsPerWeek: number | null;
    trackCalories: boolean;
    trackMacros: boolean;
    trackWater: boolean;
  };
  /** Previous days (not today), most recent first, up to 7. */
  recentDays: readonly DayNutrition[];
  sessionsLast28Days: number;
  sessionsLast14Days: number;
  balanceLast14Days: PatternBalance;
  weeklyStreak: number;
  consecutiveTrainingDays: number;
  /** Trend change per week in kg, or null when unknown. */
  weightRateKgPerWeek: number | null;
  latestTrendKg: number | null;
}

type Rule = (ctx: InsightContext) => Insight | null;

const rules: Rule[] = [
  (ctx) =>
    ctx.sessionsLast28Days === 0
      ? {
          id: 'start-training',
          category: 'getting_started',
          title: 'Start with one short workout',
          body: 'A 20–30 minute session is a great first step. Pick a beginner routine and go at your own pace.',
          priority: 50,
          action: { label: 'Browse plans', href: '/train' },
        }
      : null,

  (ctx) => {
    const anyFood = ctx.recentDays.some((d) => d.entries > 0);
    if (anyFood || !(ctx.targets.trackCalories || ctx.targets.trackMacros)) return null;
    return {
      id: 'start-logging',
      category: 'getting_started',
      title: 'Log one meal today',
      body: 'You don’t need to track everything. Logging a single meal shows you how your day is shaping up.',
      priority: 45,
      action: { label: 'Add food', href: '/food/search' },
    };
  },

  (ctx) => {
    if (ctx.consecutiveTrainingDays < 6) return null;
    return {
      id: 'recovery-days-in-a-row',
      category: 'recovery',
      title: 'Consider a rest day',
      body: `You’ve trained ${ctx.consecutiveTrainingDays} days in a row. Rest is when your body adapts — a lighter day or a walk can help you come back stronger.`,
      priority: 75,
    };
  },

  (ctx) => {
    if (ctx.isMinor || ctx.hideWeight || ctx.weightRateKgPerWeek === null || ctx.latestTrendKg === null) return null;
    const pct = (ctx.weightRateKgPerWeek / ctx.latestTrendKg) * 100;
    if (ctx.goal === 'lose_fat' && pct < -1) {
      return {
        id: 'weight-dropping-fast',
        category: 'nutrition',
        title: 'Your progress is faster than needed',
        body: 'Your trend weight is dropping by more than 1% a week. Eating a little more can protect your muscle, energy and mood while you keep making progress.',
        priority: 80,
        action: { label: 'Review targets', href: '/settings/targets' },
      };
    }
    if (ctx.goal === 'build_muscle' && pct > 0.5) {
      return {
        id: 'weight-gaining-fast',
        category: 'nutrition',
        title: 'Your weight is climbing quickly',
        body: 'Muscle is built slowly, so a gain of around 0.25–0.5% a week is usually plenty. A small reduction in calories can limit extra fat gain.',
        priority: 55,
        action: { label: 'Review targets', href: '/settings/targets' },
      };
    }
    return null;
  },

  (ctx) => {
    const target = ctx.targets.caloriesKcal;
    if (!ctx.targets.trackCalories || target === null) return null;
    const logged = ctx.recentDays.filter((d) => d.entries >= 2 && d.caloriesKcal !== null);
    if (logged.length < 4) return null;
    const low = logged.filter((d) => d.caloriesKcal! < target * 0.7).length;
    if (low < Math.ceil(logged.length * 0.6)) return null;
    return {
      id: 'under-fueling',
      category: 'nutrition',
      title: ctx.isMinor ? 'Make sure you’re fuelling your growth' : 'You may be under-fuelling',
      body: ctx.isMinor
        ? 'Your logged meals have been lighter than your estimated needs. Regular meals and snacks help you grow, train and focus. If you’re unsure, talk to a parent, doctor or dietitian.'
        : 'On most recent days you logged well under your target. Eating too little for long periods can affect energy, recovery and training. If you just forgot to log, no worries.',
      priority: 68,
    };
  },

  (ctx) => {
    const target = ctx.targets.proteinG;
    if (!ctx.targets.trackMacros || target === null || target <= 0) return null;
    const logged = ctx.recentDays.filter((d) => d.entries >= 2 && d.proteinG !== null);
    if (logged.length < 3) return null;
    const low = logged.filter((d) => d.proteinG! < target * 0.8).length;
    if (low < Math.ceil(logged.length * 0.6)) return null;
    return {
      id: 'protein-below-target',
      category: 'nutrition',
      title: 'Protein has room to grow',
      body: `Protein was below your target on ${low} of your last ${logged.length} logged days. Adding a protein source to each meal — eggs, yogurt, beans, fish or meat — is an easy way to close the gap.`,
      priority: 70,
    };
  },

  (ctx) => {
    const { pushSets, pullSets } = ctx.balanceLast14Days;
    if (pushSets + pullSets < 12) return null;
    if (pushSets >= pullSets * 1.5 && pushSets - pullSets >= 6) {
      return {
        id: 'push-pull-balance',
        category: 'training',
        title: 'Balance your pushing and pulling',
        body: `In the last two weeks you did ${pushSets} pushing sets and ${pullSets} pulling sets. Adding rows or pull-downs helps keep your shoulders healthy and your posture balanced.`,
        priority: 65,
        action: { label: 'Find pulling exercises', href: '/exercise/library?pattern=horizontal_pull' },
      };
    }
    if (pullSets >= pushSets * 1.5 && pullSets - pushSets >= 6) {
      return {
        id: 'push-pull-balance',
        category: 'training',
        title: 'Balance your pushing and pulling',
        body: `In the last two weeks you did ${pullSets} pulling sets and ${pushSets} pushing sets. A few presses or push-ups would round out your upper body training.`,
        priority: 60,
        action: { label: 'Find pushing exercises', href: '/exercise/library?pattern=horizontal_push' },
      };
    }
    return null;
  },

  (ctx) => {
    const { lowerSets, upperSets } = ctx.balanceLast14Days;
    if (upperSets < 12 || lowerSets > 0) return null;
    return {
      id: 'lower-body-gap',
      category: 'training',
      title: 'Your legs are waiting',
      body: 'You haven’t trained your lower body in two weeks. Squats, lunges or hip hinges build strength you use every day.',
      priority: 60,
      action: { label: 'Find leg exercises', href: '/exercise/library?group=legs' },
    };
  },

  (ctx) => {
    const target = ctx.targets.waterMl;
    if (!ctx.targets.trackWater || target === null || target <= 0) return null;
    const days = ctx.recentDays.filter((d) => d.waterMl > 0).slice(0, 6);
    if (days.length < 4) return null;
    const low = days.filter((d) => d.waterMl < target * 0.7).length;
    if (low < 4) return null;
    return {
      id: 'hydration-low',
      category: 'hydration',
      title: 'Keep water within reach',
      body: 'Water intake has been under your target on most recent days. Keeping a bottle nearby and drinking with each meal makes it easier.',
      priority: 55,
    };
  },

  (ctx) =>
    ctx.weeklyStreak >= 2
      ? {
          id: 'weekly-streak',
          category: 'consistency',
          title: `${ctx.weeklyStreak} weeks of consistency`,
          body: 'You’ve met your weekly training goal several weeks in a row. Consistency like this is what drives long-term results.',
          priority: 40,
        }
      : null,

  (ctx) =>
    ctx.sessionsLast14Days >= 3
      ? {
          id: 'volume-distribution',
          category: 'training',
          title: 'Check your training balance',
          body: 'Review how your training volume is distributed across muscle groups to spot anything you might be missing.',
          priority: 20,
          action: { label: 'View progress', href: '/progress' },
        }
      : null,
];

export function generateInsights(ctx: InsightContext): Insight[] {
  const out: Insight[] = [];
  const seen = new Set<string>();
  for (const rule of rules) {
    const insight = rule(ctx);
    if (insight && !seen.has(insight.id)) {
      seen.add(insight.id);
      out.push(insight);
    }
  }
  return out.sort((a, b) => b.priority - a.priority);
}

export function topInsight(ctx: InsightContext): Insight | null {
  return generateInsights(ctx)[0] ?? null;
}
