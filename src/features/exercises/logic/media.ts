import type { Exercise } from '@/features/exercises/types';

export interface ReviewedMedia {
  start: string | null;
  end: string | null;
  attribution: string;
  license: string;
}

/**
 * Exercise images are shown only after a qualified reviewer has signed them off (anatomy and
 * technique are checked by a person, never assumed), and only from https URLs.
 */
export function reviewedMedia(exercise: Exercise): ReviewedMedia | null {
  const media = exercise.media;
  if (!media?.reviewedAt) return null;
  const safe = (uri: string | undefined) => (uri && /^https:\/\//i.test(uri) ? uri : null);
  const start = safe(media.startImage);
  const end = safe(media.endImage);
  if (!start && !end) return null;
  return { start, end, attribution: media.attribution, license: media.license };
}
