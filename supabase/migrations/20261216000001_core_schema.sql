-- FORM core schema
-- ----------------------------------------------------------------------------
-- Conventions for every user-owned, synced table:
--   id                uuid primary key (generated on the client so rows can be created offline)
--   user_id           owner, defaults to auth.uid(), cascades on account deletion
--   updated_at        client modification time used for last-write-wins conflict resolution
--   deleted_at        tombstone; rows are soft-deleted so deletions sync across devices
--   server_updated_at set by trigger on every accepted write; the incremental pull cursor
-- Validation limits mirror the client (src/**/schemas.ts) so both sides always agree.
-- ----------------------------------------------------------------------------

create extension if not exists pgcrypto with schema extensions;

-- Helper functions live in a schema the Data API does not expose.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- ── Shared helpers ──────────────────────────────────────────────────────────

create or replace function private.tg_sync_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Clamp client clocks that run ahead so a bad clock cannot win every future conflict.
  if new.updated_at is null or new.updated_at > now() + interval '5 minutes' then
    new.updated_at := now();
  end if;

  if tg_op = 'INSERT' then
    new.created_at := coalesce(new.created_at, now());
    if new.created_at > now() + interval '5 minutes' then
      new.created_at := now();
    end if;
    new.server_updated_at := clock_timestamp();
    return new;
  end if;

  -- Immutable columns.
  if new.id is distinct from old.id then
    raise exception 'id is immutable' using errcode = '42501';
  end if;
  new.created_at := old.created_at;

  -- Last write wins: a stale write (older than what is stored) is ignored, not applied.
  if new.updated_at < old.updated_at then
    return old;
  end if;

  new.server_updated_at := clock_timestamp();
  return new;
end;
$$;

create or replace function private.tg_owner_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'user_id is immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Validates a flat object of nutrient amounts: known keys only, numeric, within [0, max].
create or replace function private.is_valid_nutrients(doc jsonb, max_value numeric)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select doc is not null
    and jsonb_typeof(doc) = 'object'
    and not exists (
      select 1
      from jsonb_each(doc) as e(key, value)
      where e.key not in (
          'energy_kcal','protein_g','carbs_g','fat_g','fiber_g','sugars_g','added_sugars_g',
          'saturated_fat_g','trans_fat_g','monounsaturated_fat_g','polyunsaturated_fat_g',
          'cholesterol_mg','sodium_mg','potassium_mg','calcium_mg','iron_mg','magnesium_mg',
          'zinc_mg','vitamin_a_ug','vitamin_c_mg','vitamin_d_ug','vitamin_b12_ug','caffeine_mg','alcohol_g')
        or jsonb_typeof(e.value) <> 'number'
        or (e.value)::numeric < 0
        or (e.value)::numeric > max_value
    );
$$;

-- Validates the food snapshot stored with diary entries, favourites and recipe ingredients.
create or replace function private.is_valid_food_snapshot(doc jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select doc is not null
    and jsonb_typeof(doc) = 'object'
    and octet_length(doc::text) <= 20000
    and jsonb_typeof(doc -> 'foodId') = 'string' and char_length(doc ->> 'foodId') between 1 and 120
    and jsonb_typeof(doc -> 'name') = 'string' and char_length(doc ->> 'name') between 1 and 200
    and (doc ->> 'source') in ('usda','off','custom','recipe','bundled')
    and (doc ->> 'baseUnit') in ('g','ml')
    and jsonb_typeof(doc -> 'servingAmount') = 'number'
    and (doc ->> 'servingAmount')::numeric > 0 and (doc ->> 'servingAmount')::numeric <= 10000
    and jsonb_typeof(doc -> 'servingLabel') = 'string' and char_length(doc ->> 'servingLabel') between 1 and 120
    and private.is_valid_nutrients(doc -> 'nutrientsPer100', 100000)
    and (doc -> 'imageUrl' is null or jsonb_typeof(doc -> 'imageUrl') = 'null'
         or ((doc ->> 'imageUrl') like 'https://%' and char_length(doc ->> 'imageUrl') <= 500));
$$;

-- ── Profiles ────────────────────────────────────────────────────────────────

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or char_length(btrim(display_name)) between 1 and 80),
  avatar_path text check (avatar_path is null or (char_length(avatar_path) <= 300 and avatar_path not like '%..%')),
  date_of_birth date check (date_of_birth is null or date_of_birth >= date '1900-01-01'),
  sex text check (sex in ('male', 'female', 'unspecified')),
  height_cm numeric(5, 1) check (height_cm between 100 and 250),
  unit_system text not null default 'metric' check (unit_system in ('metric', 'imperial')),
  activity_level text check (activity_level in ('sedentary', 'light', 'moderate', 'active', 'very_active')),
  experience_level text check (experience_level in ('beginner', 'intermediate', 'advanced')),
  equipment text[] not null default '{}' check (
    cardinality(equipment) <= 20 and equipment <@ array['barbell','dumbbell','kettlebell','machine','cable','bodyweight',
      'band','bench','pull_up_bar','ez_bar','smith_machine','cardio_machine']::text[]),
  training_days_per_week smallint check (training_days_per_week between 1 and 7),
  dietary_preferences text[] not null default '{}' check (
    dietary_preferences <@ array['vegetarian','vegan','pescatarian','halal','kosher','gluten_free','dairy_free','low_carb']::text[]),
  allergies text[] not null default '{}' check (
    allergies <@ array['peanuts','tree_nuts','milk','eggs','fish','shellfish','soy','wheat','sesame']::text[]),
  limitations text check (limitations is null or char_length(limitations) <= 1000),
  primary_goal text check (primary_goal in ('build_muscle', 'lose_fat', 'maintain', 'improve_fitness', 'unsure')),
  secondary_goals text[] not null default '{}' check (
    cardinality(secondary_goals) <= 4
    and secondary_goals <@ array['build_muscle','lose_fat','maintain','improve_fitness','unsure']::text[]),
  goal_pace text not null default 'gentle' check (goal_pace in ('gentle', 'moderate')),
  week_starts_on smallint not null default 1 check (week_starts_on between 0 and 6),
  theme text not null default 'system' check (theme in ('system', 'dark', 'light')),
  haptics_enabled boolean not null default true,
  auto_start_rest_timer boolean not null default true,
  default_rest_seconds integer not null default 120 check (default_rest_seconds between 0 and 3600),
  meal_slots jsonb not null default '[{"key":"breakfast","name":"Breakfast"},{"key":"lunch","name":"Lunch"},{"key":"dinner","name":"Dinner"},{"key":"snacks","name":"Snacks"}]'::jsonb
    check (jsonb_typeof(meal_slots) = 'array' and jsonb_array_length(meal_slots) between 1 and 8 and octet_length(meal_slots::text) <= 2000),
  dashboard_widgets jsonb not null default '[]'::jsonb
    check (jsonb_typeof(dashboard_widgets) = 'array' and jsonb_array_length(dashboard_widgets) <= 20),
  notifications jsonb not null default '{}'::jsonb check (jsonb_typeof(notifications) = 'object' and octet_length(notifications::text) <= 2000),
  privacy jsonb not null default '{}'::jsonb check (jsonb_typeof(privacy) = 'object' and octet_length(privacy::text) <= 1000),
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now()
);

comment on table public.profiles is 'One row per user. Health-related fields are optional and user-editable.';

-- FORM is available from age 13. Checked in a trigger because it depends on the current date.
create or replace function private.tg_profiles_validate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.date_of_birth is not null and new.date_of_birth > (current_date - interval '13 years')::date then
    raise exception 'FORM is available for people aged 13 and over' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger profiles_validate before insert or update on public.profiles
  for each row execute function private.tg_profiles_validate();
create trigger profiles_sync before insert or update on public.profiles
  for each row execute function private.tg_sync_columns();

-- Creates the profile row when an auth user is created. SECURITY DEFINER is required because the
-- auth schema owner, not the end user, performs the insert.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'full_name', '')), 80), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ── Targets ─────────────────────────────────────────────────────────────────

create table public.nutrition_targets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  effective_from date not null,
  primary_goal text not null check (primary_goal in ('build_muscle', 'lose_fat', 'maintain', 'improve_fitness', 'unsure')),
  goal_pace text not null default 'gentle' check (goal_pace in ('gentle', 'moderate')),
  calories_kcal integer check (calories_kcal between 1000 and 6000),
  protein_g integer check (protein_g between 0 and 400),
  carbs_g integer check (carbs_g between 0 and 1000),
  fat_g integer check (fat_g between 0 and 400),
  water_ml integer check (water_ml between 500 and 8000),
  workouts_per_week smallint check (workouts_per_week between 1 and 7),
  track_calories boolean not null default true,
  track_macros boolean not null default true,
  track_water boolean not null default true,
  approved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now()
);

-- Not unique: two offline devices may both set a target for the same day. Readers take the latest
-- effective_from, then the latest updated_at.
create index nutrition_targets_user_day on public.nutrition_targets (user_id, effective_from desc);

-- ── Body measurements ───────────────────────────────────────────────────────

create table public.body_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  measured_on date not null check (measured_on >= date '1900-01-01'),
  weight_kg numeric(6, 2) check (weight_kg between 20 and 400),
  body_fat_pct numeric(4, 1) check (body_fat_pct between 2 and 70),
  waist_cm numeric(5, 1) check (waist_cm between 30 and 300),
  notes text check (notes is null or char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now(),
  constraint body_measurements_has_value check (weight_kg is not null or body_fat_pct is not null or waist_cm is not null)
);

create index body_measurements_user_day on public.body_measurements (user_id, measured_on);

-- ── Exercises (catalog + custom) ────────────────────────────────────────────

create table public.exercises (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(id) <= 80),
  -- null for the built-in catalog; the owner for custom exercises
  user_id uuid references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  aliases text[] not null default '{}' check (cardinality(aliases) <= 10),
  description text not null default '' check (char_length(description) <= 2000),
  instructions text[] not null default '{}' check (cardinality(instructions) <= 20),
  start_position text not null default '' check (char_length(start_position) <= 500),
  end_position text not null default '' check (char_length(end_position) <= 500),
  primary_muscles text[] not null check (cardinality(primary_muscles) between 0 and 8 and primary_muscles <@ array[
    'chest','front_delts','side_delts','rear_delts','triceps','biceps','forearms','upper_back','lats','traps',
    'lower_back','abs','obliques','glutes','quads','hamstrings','adductors','abductors','calves']::text[]),
  secondary_muscles text[] not null default '{}' check (cardinality(secondary_muscles) <= 12 and secondary_muscles <@ array[
    'chest','front_delts','side_delts','rear_delts','triceps','biceps','forearms','upper_back','lats','traps',
    'lower_back','abs','obliques','glutes','quads','hamstrings','adductors','abductors','calves']::text[]),
  equipment text[] not null default '{}' check (cardinality(equipment) <= 6 and equipment <@ array['barbell','dumbbell','kettlebell',
    'machine','cable','bodyweight','band','bench','pull_up_bar','ez_bar','smith_machine','cardio_machine']::text[]),
  difficulty text not null default 'beginner' check (difficulty in ('beginner', 'intermediate', 'advanced')),
  movement_pattern text not null check (movement_pattern in ('horizontal_push','vertical_push','horizontal_pull','vertical_pull',
    'squat','hinge','lunge','carry','core','isolation','cardio')),
  category text not null check (category in ('strength', 'cardio')),
  tracking_type text not null check (tracking_type in ('weight_reps','bodyweight_reps','weighted_bodyweight',
    'assisted_bodyweight','duration','weight_duration','distance_duration')),
  common_mistakes text[] not null default '{}' check (cardinality(common_mistakes) <= 10),
  safety_notes text[] not null default '{}' check (cardinality(safety_notes) <= 10),
  media jsonb check (media is null or (jsonb_typeof(media) = 'object' and octet_length(media::text) <= 4000)),
  source text not null default 'user' check (char_length(source) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now(),
  -- Custom exercises use UUID ids so they can never collide with catalog slugs.
  constraint exercises_custom_id check (
    user_id is null or id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
);

create index exercises_user on public.exercises (user_id, server_updated_at) where user_id is not null;

create table public.exercise_favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  exercise_id text not null references public.exercises (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now()
);

-- Not unique for the same offline-sync reason; clients treat favourites as a set.
create index exercise_favorites_user on public.exercise_favorites (user_id, exercise_id);

create or replace function private.tg_check_favorite_exercise()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.exercises x
    where x.id = new.exercise_id and (x.user_id is null or x.user_id = new.user_id)
  ) then
    raise exception 'Unknown exercise' using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger exercise_favorites_visible before insert or update of exercise_id on public.exercise_favorites
  for each row execute function private.tg_check_favorite_exercise();

-- ── Routines & workout sessions ─────────────────────────────────────────────
-- Routines and sessions are stored as validated JSON documents: one row is one atomic unit of
-- sync, so a device never sees half a workout. The `workout_sets` view expands them for SQL.

-- True when doc[key] is absent/null, or a number in [lo, hi] (optionally a whole number).
create or replace function private.num_between(doc jsonb, key text, lo numeric, hi numeric, integral boolean default false)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select doc -> key is null
    or jsonb_typeof(doc -> key) = 'null'
    or (jsonb_typeof(doc -> key) = 'number'
        and (doc ->> key)::numeric between lo and hi
        and (not integral or (doc ->> key)::numeric = trunc((doc ->> key)::numeric)));
$$;

create or replace function private.is_valid_set_target(doc jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(doc) = 'object'
    and (doc ->> 'setType') in ('warmup','working','drop','backoff','amrap')
    and private.num_between(doc, 'repsMin', 0, 1000, true)
    and private.num_between(doc, 'repsMax', 0, 1000, true)
    and private.num_between(doc, 'weightKg', 0, 1000)
    and private.num_between(doc, 'durationSeconds', 0, 86400, true)
    and private.num_between(doc, 'distanceM', 0, 1000000);
$$;

create or replace function private.is_valid_workout_set(doc jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(doc) = 'object'
    and jsonb_typeof(doc -> 'id') = 'string' and char_length(doc ->> 'id') <= 64
    and (doc ->> 'setType') in ('warmup','working','drop','backoff','amrap')
    and private.num_between(doc, 'weightKg', 0, 1000)
    and private.num_between(doc, 'reps', 0, 1000, true)
    and private.num_between(doc, 'durationSeconds', 0, 86400, true)
    and private.num_between(doc, 'distanceM', 0, 1000000)
    and private.num_between(doc, 'rpe', 1, 10)
    and (jsonb_typeof(doc -> 'rpe') is distinct from 'number' or ((doc ->> 'rpe')::numeric * 2) = trunc((doc ->> 'rpe')::numeric * 2))
    and private.num_between(doc, 'rir', 0, 10, true)
    and private.num_between(doc, 'assistedReps', 0, 100, true)
    and private.num_between(doc, 'inclinePct', -10, 40)
    and private.num_between(doc, 'avgHeartRate', 30, 250, true)
    and private.num_between(doc, 'elevationGainM', 0, 10000)
    and (doc -> 'toFailure' is null or jsonb_typeof(doc -> 'toFailure') = 'boolean')
    and (doc -> 'notes' is null or jsonb_typeof(doc -> 'notes') = 'null' or char_length(doc ->> 'notes') <= 500)
    and (doc -> 'tempo' is null or jsonb_typeof(doc -> 'tempo') = 'null' or (doc ->> 'tempo') ~ '^[0-9X]{1,2}(-[0-9X]{1,2}){3}$')
    and (doc -> 'completedAt' is null or jsonb_typeof(doc -> 'completedAt') = 'null'
         or (doc ->> 'completedAt') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$')
    and (doc -> 'dropSegments' is null or (
      jsonb_typeof(doc -> 'dropSegments') = 'array'
      and jsonb_array_length(doc -> 'dropSegments') <= 10
      and not exists (
        select 1 from jsonb_array_elements(doc -> 'dropSegments') s(seg)
        where jsonb_typeof(s.seg) <> 'object'
           or not private.num_between(s.seg, 'weightKg', 0, 1000)
           or not private.num_between(s.seg, 'reps', 0, 1000, true))));
$$;

create or replace function private.is_valid_exercise_snapshot(doc jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(doc) = 'object'
    and jsonb_typeof(doc -> 'id') = 'string' and char_length(doc ->> 'id') <= 80
    and jsonb_typeof(doc -> 'name') = 'string' and char_length(doc ->> 'name') between 1 and 120
    and (doc ->> 'trackingType') in ('weight_reps','bodyweight_reps','weighted_bodyweight','assisted_bodyweight','duration','weight_duration','distance_duration')
    and (doc ->> 'category') in ('strength','cardio')
    and jsonb_typeof(doc -> 'primaryMuscles') = 'array' and jsonb_array_length(doc -> 'primaryMuscles') <= 8
    and jsonb_typeof(doc -> 'secondaryMuscles') = 'array' and jsonb_array_length(doc -> 'secondaryMuscles') <= 12;
$$;

create or replace function private.is_valid_routine_exercises(doc jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(doc) = 'array'
    and jsonb_array_length(doc) <= 50
    and octet_length(doc::text) <= 200000
    and not exists (
      select 1 from jsonb_array_elements(doc) e(item)
      where jsonb_typeof(e.item) <> 'object'
         or jsonb_typeof(e.item -> 'id') <> 'string'
         or jsonb_typeof(e.item -> 'exerciseId') <> 'string'
         or not private.is_valid_exercise_snapshot(e.item -> 'snapshot')
         or not private.num_between(e.item, 'restSeconds', 0, 3600, true)
         or not private.num_between(e.item, 'supersetGroup', 1, 50, true)
         or (e.item -> 'notes' is not null and jsonb_typeof(e.item -> 'notes') <> 'null' and char_length(e.item ->> 'notes') > 1000)
         or jsonb_typeof(e.item -> 'targets') <> 'array'
         or jsonb_array_length(e.item -> 'targets') > 30
         or exists (select 1 from jsonb_array_elements(e.item -> 'targets') t(target) where not private.is_valid_set_target(t.target)));
$$;

create or replace function private.is_valid_session_exercises(doc jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(doc) = 'array'
    and jsonb_array_length(doc) <= 50
    and octet_length(doc::text) <= 500000
    and not exists (
      select 1 from jsonb_array_elements(doc) e(item)
      where jsonb_typeof(e.item) <> 'object'
         or jsonb_typeof(e.item -> 'id') <> 'string'
         or jsonb_typeof(e.item -> 'exerciseId') <> 'string'
         or jsonb_typeof(e.item -> 'skipped') <> 'boolean'
         or not private.is_valid_exercise_snapshot(e.item -> 'snapshot')
         or not private.num_between(e.item, 'restSeconds', 0, 3600, true)
         or not private.num_between(e.item, 'supersetGroup', 1, 50, true)
         or (e.item -> 'notes' is not null and jsonb_typeof(e.item -> 'notes') <> 'null' and char_length(e.item ->> 'notes') > 1000)
         or jsonb_typeof(e.item -> 'sets') <> 'array'
         or jsonb_array_length(e.item -> 'sets') > 30
         or exists (select 1 from jsonb_array_elements(e.item -> 'sets') s(set_doc) where not private.is_valid_workout_set(s.set_doc)));
$$;

-- Every exercise referenced by a document must exist and be visible to the owner
-- (a catalog exercise or one of the owner's custom exercises).
create or replace function private.tg_check_exercise_refs()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  missing text;
begin
  select ref.id into missing
  from (
    select distinct e.item ->> 'exerciseId' as id
    from jsonb_array_elements(new.exercises) e(item)
  ) ref
  where not exists (
    select 1 from public.exercises x
    where x.id = ref.id and (x.user_id is null or x.user_id = new.user_id)
  )
  limit 1;
  if missing is not null then
    raise exception 'Unknown exercise: %', left(missing, 80) using errcode = '23503';
  end if;
  return new;
end;
$$;

create table public.routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  notes text check (notes is null or char_length(notes) <= 2000),
  scheduled_weekdays smallint[] not null default '{}' check (
    cardinality(scheduled_weekdays) <= 7 and scheduled_weekdays <@ array[0,1,2,3,4,5,6]::smallint[]),
  position integer not null default 0 check (position between 0 and 10000),
  archived_at timestamptz,
  exercises jsonb not null default '[]'::jsonb check (private.is_valid_routine_exercises(exercises)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now()
);

create table public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  routine_id uuid,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  started_at timestamptz not null,
  ended_at timestamptz,
  status text not null check (status in ('completed', 'discarded')),
  notes text check (notes is null or char_length(notes) <= 2000),
  rating smallint check (rating between 1 and 5),
  bodyweight_kg numeric(6, 2) check (bodyweight_kg between 20 and 400),
  exercises jsonb not null default '[]'::jsonb check (private.is_valid_session_exercises(exercises)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now(),
  constraint workout_sessions_time check (
    started_at >= timestamptz '2000-01-01'
    and (ended_at is null or (ended_at >= started_at and ended_at <= started_at + interval '24 hours')))
);

create index workout_sessions_user_started on public.workout_sessions (user_id, started_at desc);

-- Time-relative rules live in a trigger: CHECK constraints must not depend on the current time.
create or replace function private.tg_workout_sessions_validate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.started_at > now() + interval '1 day' then
    raise exception 'A workout cannot start in the future' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger workout_sessions_validate before insert or update on public.workout_sessions
  for each row execute function private.tg_workout_sessions_validate();

create trigger routines_exercise_refs before insert or update of exercises on public.routines
  for each row execute function private.tg_check_exercise_refs();
create trigger workout_sessions_exercise_refs before insert or update of exercises on public.workout_sessions
  for each row execute function private.tg_check_exercise_refs();

-- Relational view of logged sets for server-side analytics. security_invoker makes it respect
-- the caller's row-level security.
create view public.workout_sets with (security_invoker = true) as
select
  s.user_id,
  s.id as session_id,
  s.started_at,
  e.ordinality::integer as exercise_position,
  e.item ->> 'exerciseId' as exercise_id,
  st.ordinality::integer as set_position,
  st.set_doc ->> 'setType' as set_type,
  (st.set_doc ->> 'weightKg')::numeric as weight_kg,
  (st.set_doc ->> 'reps')::integer as reps,
  (st.set_doc ->> 'durationSeconds')::integer as duration_seconds,
  (st.set_doc ->> 'distanceM')::numeric as distance_m,
  (st.set_doc ->> 'rpe')::numeric as rpe,
  (st.set_doc ->> 'rir')::integer as rir,
  coalesce((st.set_doc ->> 'toFailure')::boolean, false) as to_failure,
  (st.set_doc ->> 'completedAt')::timestamptz as completed_at
from public.workout_sessions s
cross join lateral jsonb_array_elements(s.exercises) with ordinality as e(item, ordinality)
cross join lateral jsonb_array_elements(e.item -> 'sets') with ordinality as st(set_doc, ordinality)
where s.deleted_at is null and s.status = 'completed';

-- ── Nutrition ───────────────────────────────────────────────────────────────

create table public.custom_foods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  brand text check (brand is null or char_length(brand) <= 80),
  barcode text check (barcode is null or barcode ~ '^\d{8,14}$'),
  base_unit text not null check (base_unit in ('g', 'ml')),
  nutrients_per_100 jsonb not null check (private.is_valid_nutrients(nutrients_per_100, 100000)),
  servings jsonb not null check (jsonb_typeof(servings) = 'array' and jsonb_array_length(servings) between 1 and 12
    and octet_length(servings::text) <= 4000),
  default_serving_id text not null check (char_length(default_serving_id) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now()
);

create index custom_foods_user_barcode on public.custom_foods (user_id, barcode) where barcode is not null;

-- Cache of normalised provider foods (USDA, Open Food Facts). Written only by Edge Functions.
create table public.food_cache (
  id text primary key check (id ~ '^(usda|off):[0-9]{1,14}$'),
  source text not null check (source in ('usda', 'off')),
  barcode text check (barcode is null or barcode ~ '^\d{8,14}$'),
  item jsonb not null check (jsonb_typeof(item) = 'object' and octet_length(item::text) <= 50000),
  fetched_at timestamptz not null default now()
);

create index food_cache_barcode on public.food_cache (barcode) where barcode is not null;

create table public.food_favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  food_id text not null check (char_length(food_id) between 1 and 120),
  food jsonb not null check (private.is_valid_food_snapshot(food)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now()
);

create index food_favorites_user on public.food_favorites (user_id, food_id);

create or replace function private.is_valid_recipe_ingredients(doc jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(doc) = 'array'
    and jsonb_array_length(doc) between 1 and 60
    and octet_length(doc::text) <= 300000
    and not exists (
      select 1 from jsonb_array_elements(doc) i(item)
      where jsonb_typeof(i.item) <> 'object'
         or jsonb_typeof(i.item -> 'id') <> 'string'
         or not private.is_valid_food_snapshot(i.item -> 'food')
         or jsonb_typeof(i.item -> 'quantity') <> 'number'
         or (i.item ->> 'quantity')::numeric <= 0
         or (i.item ->> 'quantity')::numeric > 100
         or jsonb_typeof(i.item -> 'amount') <> 'number'
         or (i.item ->> 'amount')::numeric <= 0
         or (i.item ->> 'amount')::numeric > 10000);
$$;

create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  servings smallint not null check (servings between 1 and 100),
  cooked_weight_g numeric(8, 1) check (cooked_weight_g > 0 and cooked_weight_g <= 50000),
  instructions text check (instructions is null or char_length(instructions) <= 5000),
  ingredients jsonb not null check (private.is_valid_recipe_ingredients(ingredients)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now()
);

create table public.diary_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null check (day >= date '2000-01-01'),
  meal_key text not null check (meal_key ~ '^[a-z0-9_]{1,40}$'),
  food jsonb not null check (private.is_valid_food_snapshot(food)),
  quantity numeric(9, 3) not null check (quantity > 0 and quantity <= 100),
  amount numeric(9, 3) not null check (amount > 0 and amount <= 10000),
  nutrients jsonb not null check (private.is_valid_nutrients(nutrients, 10000000)),
  position integer not null default 0 check (position between 0 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now(),
  -- amount = quantity × serving size (allowing for rounding to 3 decimals)
  constraint diary_entries_amount check (
    abs(amount - quantity * (food ->> 'servingAmount')::numeric) <= 0.01 * amount + 0.01)
);

create index diary_entries_user_day on public.diary_entries (user_id, day);

create table public.water_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null check (day >= date '2000-01-01'),
  amount_ml integer not null check (amount_ml between 1 and 5000),
  logged_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now()
);

create index water_logs_user_day on public.water_logs (user_id, day);

-- ── Entitlements (subscriptions) ────────────────────────────────────────────
-- Written only by trusted server code (billing webhooks). Users may read their own row.

create table public.user_entitlements (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'plus')),
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);

-- ── Rate limiting (used by Edge Functions) ──────────────────────────────────

create table public.rate_limits (
  user_id uuid not null references auth.users (id) on delete cascade,
  bucket text not null check (char_length(bucket) <= 60),
  window_start timestamptz not null,
  request_count integer not null default 0,
  primary key (user_id, bucket, window_start)
);

-- Atomically counts a request and reports whether it is within the limit.
create or replace function public.consume_rate_limit(p_user_id uuid, p_bucket text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_count integer;
begin
  if p_user_id is null or p_max < 1 or p_window_seconds < 1 then
    return false;
  end if;
  insert into public.rate_limits as r (user_id, bucket, window_start, request_count)
  values (p_user_id, p_bucket, v_window, 1)
  on conflict (user_id, bucket, window_start)
  do update set request_count = r.request_count + 1
  returning request_count into v_count;
  -- Opportunistic cleanup of old windows for this user.
  delete from public.rate_limits
  where user_id = p_user_id and bucket = p_bucket and window_start < v_window - make_interval(secs => p_window_seconds * 2);
  return v_count <= p_max;
end;
$$;

revoke all on function public.consume_rate_limit(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(uuid, text, integer, integer) to service_role;

-- ── Triggers for synced tables ──────────────────────────────────────────────

do $$
declare
  t text;
begin
  foreach t in array array['nutrition_targets','body_measurements','exercises','exercise_favorites','routines',
    'workout_sessions','custom_foods','food_favorites','recipes','diary_entries','water_logs']
  loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function private.tg_sync_columns()', t || '_sync', t);
    execute format('create trigger %I before update on public.%I for each row execute function private.tg_owner_immutable()', t || '_owner', t);
    execute format('create index %I on public.%I (user_id, server_updated_at)', t || '_pull', t);
  end loop;
end;
$$;
