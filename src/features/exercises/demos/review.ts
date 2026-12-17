/**
 * The production gate for exercise demonstrations.
 *
 * The figures are generated illustrations, so a qualified person (a strength coach or
 * physiotherapist) must check each one for anatomy and technique before it ships. Development and
 * preview builds show every demo with an "awaiting review" badge so it can be checked on a device;
 * production builds show a demo only once it is signed off here, and only while it is unchanged
 * since the sign-off. See docs/EXERCISE_MEDIA.md for the review steps.
 */
import { demoFor } from '@/features/exercises/demos/library';
import type { ExerciseDemo } from '@/features/exercises/demos/types';
import type { AppEnv } from '@/services/config/env';

/**
 * Bump when the figure drawing changes in a way a reviewer would need to see again (proportions,
 * muscle placement). Every sign-off then needs renewing.
 */
export const DEMO_ENGINE_VERSION = 1;

export interface DemoReview {
  /** Full name of the reviewer. */
  readonly reviewer: string;
  /** Their qualification, such as a coaching certification or physiotherapy registration. */
  readonly qualification: string;
  /** Date of the sign-off, YYYY-MM-DD. */
  readonly date: string;
  /** The demo's fingerprint as printed on the review sheet. */
  readonly fingerprint: string;
}

/**
 * Sign-offs by exercise id. Empty until a qualified reviewer has checked the demos on the review
 * sheet (`npm run demos:sheet`); an entry looks like:
 *
 *   'back-squat': { reviewer: 'Name Surname', qualification: 'CSCS', date: '2027-01-15', fingerprint: '1a2b3c4d' },
 */
export const DEMO_REVIEWS: Readonly<Record<string, DemoReview>> = {};

/** FNV-1a, 32-bit, as 8 hex digits. */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * A short fingerprint of everything a reviewer judges: the view, every authored pose, the timing,
 * the stills and their captions, and the spoken description. Any change to these voids a sign-off.
 */
export function demoFingerprint(demo: ExerciseDemo): string {
  return fnv1a(
    JSON.stringify({
      engine: DEMO_ENGINE_VERSION,
      id: demo.exerciseId,
      view: demo.view,
      keyframes: demo.keyframes,
      timing: demo.timing,
      stills: demo.stills ?? null,
      labels: demo.stillLabels ?? null,
      summary: demo.summary,
    }),
  );
}

const VALID_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The sign-off for a demo, if there is one and it still matches the demo as it is now. */
export function reviewFor(demo: ExerciseDemo, reviews: Readonly<Record<string, DemoReview>> = DEMO_REVIEWS): DemoReview | null {
  const review = Object.prototype.hasOwnProperty.call(reviews, demo.exerciseId) ? reviews[demo.exerciseId] : undefined;
  if (!review) return null;
  if (!review.reviewer.trim() || !review.qualification.trim() || !VALID_DATE.test(review.date)) return null;
  return review.fingerprint === demoFingerprint(demo) ? review : null;
}

export interface DisplayableDemo {
  readonly demo: ExerciseDemo;
  /** False in development and preview builds for demos still awaiting review. */
  readonly reviewed: boolean;
}

/**
 * The demo to show for an exercise in this build, or null. Production builds get only signed-off
 * demos; every other build gets all of them, marked as unreviewed where they are.
 */
export function displayableDemo(
  exerciseId: string,
  appEnv: AppEnv,
  reviews: Readonly<Record<string, DemoReview>> = DEMO_REVIEWS,
): DisplayableDemo | null {
  const demo = demoFor(exerciseId);
  if (!demo) return null;
  const reviewed = reviewFor(demo, reviews) !== null;
  if (!reviewed && appEnv === 'production') return null;
  return { demo, reviewed };
}
