-- FORM access control
-- ----------------------------------------------------------------------------
-- Principles
--   * Row-level security is enabled on every table. A user can only ever see and change their own
--     rows; the built-in exercise catalog is read-only.
--   * The anonymous role has no table access at all. Everything requires a signed-in user.
--   * Clients never hard-delete. They write a tombstone (deleted_at) so the deletion syncs to every
--     device. Hard deletion happens only when an account is deleted (cascade from auth.users).
--   * Tables written only by trusted server code (food cache, rate limits, entitlements) have no
--     client write policies; Edge Functions use the service role, which bypasses RLS.
-- ----------------------------------------------------------------------------

-- ── Privileges ──────────────────────────────────────────────────────────────

-- New objects created by migrations are not exposed to anonymous users by default.
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

grant select, insert, update on
  public.profiles,
  public.nutrition_targets,
  public.body_measurements,
  public.exercise_favorites,
  public.routines,
  public.workout_sessions,
  public.custom_foods,
  public.food_favorites,
  public.recipes,
  public.diary_entries,
  public.water_logs
to authenticated;

grant select, insert, update on public.exercises to authenticated;
grant select on public.user_entitlements to authenticated;
grant select on public.workout_sets to authenticated;

-- Validation helpers are called by CHECK constraints, which run with the caller's privileges.
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;

grant execute on function public.consume_rate_limit(uuid, text, integer, integer) to service_role;

-- ── Row-level security ──────────────────────────────────────────────────────

alter table public.profiles enable row level security;
alter table public.nutrition_targets enable row level security;
alter table public.body_measurements enable row level security;
alter table public.exercises enable row level security;
alter table public.exercise_favorites enable row level security;
alter table public.routines enable row level security;
alter table public.workout_sessions enable row level security;
alter table public.custom_foods enable row level security;
alter table public.food_cache enable row level security;
alter table public.food_favorites enable row level security;
alter table public.recipes enable row level security;
alter table public.diary_entries enable row level security;
alter table public.water_logs enable row level security;
alter table public.user_entitlements enable row level security;
alter table public.rate_limits enable row level security;

-- Profiles are keyed by the user id itself.
create policy "Profiles: read own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "Profiles: create own" on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));
create policy "Profiles: update own" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Owned, synced tables share the same three policies.
do $$
declare
  t text;
begin
  foreach t in array array['nutrition_targets','body_measurements','exercise_favorites','routines','workout_sessions',
    'custom_foods','food_favorites','recipes','diary_entries','water_logs']
  loop
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))',
      initcap(replace(t, '_', ' ')) || ': read own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))',
      initcap(replace(t, '_', ' ')) || ': create own', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      initcap(replace(t, '_', ' ')) || ': update own', t);
  end loop;
end;
$$;

-- Exercises: everyone signed in can read the catalog (user_id is null); custom exercises are private.
create policy "Exercises: read catalog and own" on public.exercises
  for select to authenticated using (user_id is null or user_id = (select auth.uid()));
create policy "Exercises: create own" on public.exercises
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Exercises: update own" on public.exercises
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "Entitlements: read own" on public.user_entitlements
  for select to authenticated using (user_id = (select auth.uid()));

-- food_cache and rate_limits intentionally have no policies: only the service role may use them.

-- ── Storage ─────────────────────────────────────────────────────────────────
-- Private buckets. Objects must live under a folder named after the owner's user id, for example
-- avatars/<user-id>/avatar.jpg. Files are served with short-lived signed URLs.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('progress-photos', 'progress-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']),
  ('meal-photos', 'meal-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "Storage: read own files" on storage.objects
  for select to authenticated
  using (
    bucket_id in ('avatars', 'progress-photos', 'meal-photos')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Storage: upload own files" on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('avatars', 'progress-photos', 'meal-photos')
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and array_length(storage.foldername(name), 1) between 1 and 3
    and name !~ '(^|/)\.\.?(/|$)'
  );

create policy "Storage: update own files" on storage.objects
  for update to authenticated
  using (
    bucket_id in ('avatars', 'progress-photos', 'meal-photos')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id in ('avatars', 'progress-photos', 'meal-photos')
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name !~ '(^|/)\.\.?(/|$)'
  );

create policy "Storage: delete own files" on storage.objects
  for delete to authenticated
  using (
    bucket_id in ('avatars', 'progress-photos', 'meal-photos')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
