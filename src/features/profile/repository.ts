import { z } from 'zod';

import { normalizeWidgets } from '@/features/profile/logic/dashboard-widgets';
import { ProfileUpdateSchema, type ProfileUpdate, type ProfileUpdateInput } from '@/features/profile/schemas';
import { createDefaultProfile, DASHBOARD_WIDGETS, REMINDER_TIME_RE, type Profile } from '@/features/profile/types';
import { NotFoundError, type RepoContext, validate } from '@/services/data/context';
import { nextUpdatedAt, readRecord, writeRecord } from '@/services/sync/local-store';
import { profilesTable } from '@/services/sync/tables';

const ExtraSchema = z
  .object({
    dashboardWidgets: z.array(z.object({ key: z.enum(DASHBOARD_WIDGETS), enabled: z.boolean() })).max(20),
    notifications: z.object({
      restTimer: z.boolean(),
      workoutReminders: z.boolean(),
      hydrationReminders: z.boolean(),
      mealReminders: z.boolean(),
      weeklySummary: z.boolean(),
      workoutReminderTime: z.string().regex(REMINDER_TIME_RE),
      mealReminderTime: z.string().regex(REMINDER_TIME_RE),
    }),
    privacy: z.object({ hideWeight: z.boolean(), hideCalories: z.boolean() }),
    onboardingCompletedAt: z.iso.datetime().nullable(),
    avatarPath: z.string().max(300).nullable(),
  })
  .partial();

export type ProfilePatch = ProfileUpdateInput & z.input<typeof ExtraSchema>;

export function createProfileRepository(ctx: RepoContext) {
  const get = () => readRecord(ctx.db, profilesTable, ctx.userId, ctx.userId);

  return {
    get,

    /** Local mode only: signed-in users receive their profile from the server. */
    async ensureLocal(): Promise<Profile> {
      const existing = await get();
      if (existing) return existing;
      const profile = createDefaultProfile(ctx.userId, ctx.now().toISOString());
      await ctx.db.transaction((tx) => writeRecord(tx, profilesTable, ctx.userId, profile));
      return profile;
    },

    async update(patch: ProfilePatch): Promise<Profile> {
      const { dashboardWidgets, notifications, privacy, onboardingCompletedAt, avatarPath, ...rest } = patch;
      const valid = validate(ProfileUpdateSchema, rest) as ProfileUpdate;
      const extra = validate(ExtraSchema, { dashboardWidgets, notifications, privacy, onboardingCompletedAt, avatarPath });
      if (extra.avatarPath && !extra.avatarPath.startsWith(`${ctx.userId}/`)) {
        throw new Error('Avatar must be stored in your own folder.');
      }
      // Stored in the same normalised form every device reads back from the server.
      if (extra.dashboardWidgets) extra.dashboardWidgets = normalizeWidgets(extra.dashboardWidgets);
      return ctx.db.transaction(async (tx) => {
        const current = await readRecord(tx, profilesTable, ctx.userId, ctx.userId);
        if (!current) throw new NotFoundError('Your profile');
        const next: Profile = {
          ...current,
          ...(Object.fromEntries(Object.entries({ ...valid, ...extra }).filter(([, v]) => v !== undefined)) as Partial<Profile>),
          id: current.id,
          createdAt: current.createdAt,
          updatedAt: nextUpdatedAt(current.updatedAt, ctx.now()),
        };
        await writeRecord(tx, profilesTable, ctx.userId, next);
        return next;
      });
    },
  };
}

export type ProfileRepository = ReturnType<typeof createProfileRepository>;
