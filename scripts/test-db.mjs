#!/usr/bin/env node
/**
 * Security and integrity tests against a running local Supabase stack.
 *
 *   npx supabase start && npx supabase db reset
 *   npx supabase functions serve      # optional: enables the Edge Function tests
 *   npm run test:db
 *
 * Creates two throwaway users and verifies that row-level security, constraints, triggers,
 * storage policies and Edge Functions behave as intended. Refuses to run against a non-local URL.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';

// ── Configuration ────────────────────────────────────────────────────────────

function localStatus() {
  const raw = execFileSync('npx', ['supabase', 'status', '-o', 'json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    // No CLI telemetry from test runs unless the developer has opted in explicitly.
    env: { ...process.env, DO_NOT_TRACK: process.env.DO_NOT_TRACK ?? '1' },
  });
  return JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
}

const status = process.env.SUPABASE_URL ? null : localStatus();
const URL_ = process.env.SUPABASE_URL ?? status.API_URL;
const ANON = process.env.SUPABASE_ANON_KEY ?? status.ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? status.SERVICE_ROLE_KEY;

if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(URL_)) {
  console.error(`Refusing to run destructive tests against ${URL_}. Use the local stack.`);
  process.exit(2);
}

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL_, SERVICE, opts);
const anon = createClient(URL_, ANON, opts);

// ── Tiny test harness ────────────────────────────────────────────────────────

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.log(`  ✗ ${name}\n      ${String(error?.message ?? error).split('\n').join('\n      ')}`);
  }
}
const section = (title) => console.log(`\n${title}`);

function expectError(result, pattern) {
  assert.ok(result.error, `expected an error, got data: ${JSON.stringify(result.data)?.slice(0, 200)}`);
  if (pattern) assert.match(`${result.error.code ?? ''} ${result.error.message ?? ''}`, pattern);
}
function expectOk(result) {
  assert.equal(result.error, null, `unexpected error: ${result.error?.message ?? ''} ${result.error?.details ?? ''}`);
  return result.data;
}

// ── Fixtures ─────────────────────────────────────────────────────────────────

const password = `T3st-${randomUUID()}`;
async function createUser(label) {
  const email = `${label}-${randomUUID().slice(0, 8)}@example.test`;
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: `${label[0].toUpperCase()}${label.slice(1)} Test` },
  });
  assert.equal(created.error, null, created.error?.message);
  const client = createClient(URL_, ANON, opts);
  const signedIn = await client.auth.signInWithPassword({ email, password });
  assert.equal(signedIn.error, null, signedIn.error?.message);
  return { id: created.data.user.id, email, client, jwt: signedIn.data.session.access_token };
}

const now = () => new Date().toISOString();
const food = (overrides = {}) => ({
  foodId: 'usda:173944',
  source: 'usda',
  name: 'Banana, raw',
  brand: null,
  baseUnit: 'g',
  nutrientsPer100: { energy_kcal: 89, protein_g: 1.1, carbs_g: 22.8, fat_g: 0.3 },
  servingId: 'serving',
  servingLabel: '1 medium (118 g)',
  servingAmount: 118,
  imageUrl: null,
  ...overrides,
});
const diaryEntry = (userId, overrides = {}) => ({
  id: randomUUID(),
  user_id: userId,
  day: '2026-12-16',
  meal_key: 'breakfast',
  food: food(),
  quantity: 1,
  amount: 118,
  nutrients: { energy_kcal: 105, protein_g: 1.3, carbs_g: 26.9, fat_g: 0.4 },
  updated_at: now(),
  ...overrides,
});
const snapshot = (id = 'barbell-bench-press', extra = {}) => ({
  id,
  name: 'Barbell Bench Press',
  trackingType: 'weight_reps',
  category: 'strength',
  movementPattern: 'horizontal_push',
  primaryMuscles: ['chest'],
  secondaryMuscles: ['triceps'],
  ...extra,
});
const set = (overrides = {}) => ({
  id: randomUUID(),
  setType: 'working',
  weightKg: 60,
  reps: 8,
  durationSeconds: null,
  distanceM: null,
  rpe: 8,
  rir: 2,
  toFailure: false,
  assistedReps: null,
  tempo: null,
  notes: null,
  dropSegments: [],
  inclinePct: null,
  avgHeartRate: null,
  elevationGainM: null,
  completedAt: now(),
  ...overrides,
});
const session = (userId, exercises, overrides = {}) => ({
  id: randomUUID(),
  user_id: userId,
  name: 'Push day',
  started_at: new Date(Date.now() - 3600_000).toISOString(),
  ended_at: now(),
  status: 'completed',
  exercises,
  updated_at: now(),
  ...overrides,
});
const sessionExercise = (exerciseId = 'barbell-bench-press', sets = [set()], extra = {}) => ({
  id: randomUUID(),
  exerciseId,
  snapshot: snapshot(exerciseId),
  supersetGroup: null,
  restSeconds: 120,
  notes: null,
  skipped: false,
  substitutedFromExerciseId: null,
  targets: [],
  sets,
  ...extra,
});

// ── Tests ────────────────────────────────────────────────────────────────────

const alice = await createUser('alice');
const bob = await createUser('bob');
const users = [alice, bob];

try {
  section('Anonymous access');
  for (const table of ['profiles', 'diary_entries', 'exercises', 'workout_sessions', 'food_cache', 'user_entitlements']) {
    await test(`anonymous users cannot read ${table}`, async () => {
      const res = await anon.from(table).select('*').limit(1);
      assert.ok(res.error || res.data.length === 0, 'anonymous read returned rows');
    });
  }
  await test('anonymous users cannot insert', async () => {
    expectError(await anon.from('water_logs').insert({ id: randomUUID(), user_id: alice.id, day: '2026-12-16', amount_ml: 250 }));
  });

  section('Profiles');
  await test('a profile is created on sign-up with the display name', async () => {
    const rows = expectOk(await alice.client.from('profiles').select('id, display_name'));
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, alice.id);
    assert.equal(rows[0].display_name, 'Alice Test');
  });
  await test('users cannot read another profile', async () => {
    const rows = expectOk(await bob.client.from('profiles').select('id').eq('id', alice.id));
    assert.equal(rows.length, 0);
  });
  await test('users cannot update another profile', async () => {
    const res = await bob.client.from('profiles').update({ display_name: 'Hacked' }).eq('id', alice.id).select();
    assert.ok(res.error || res.data.length === 0);
    const check = expectOk(await admin.from('profiles').select('display_name').eq('id', alice.id).single());
    assert.equal(check.display_name, 'Alice Test');
  });
  await test('users cannot create a profile for someone else', async () => {
    expectError(await bob.client.from('profiles').insert({ id: randomUUID() }));
  });
  await test('date of birth under 13 is rejected', async () => {
    const dob = new Date();
    dob.setFullYear(dob.getFullYear() - 12);
    expectError(await alice.client.from('profiles').update({ date_of_birth: dob.toISOString().slice(0, 10), updated_at: now() }).eq('id', alice.id), /13/);
  });
  await test('invalid enum and oversized values are rejected', async () => {
    expectError(await alice.client.from('profiles').update({ sex: 'robot' }).eq('id', alice.id));
    expectError(await alice.client.from('profiles').update({ display_name: 'x'.repeat(81) }).eq('id', alice.id));
    expectError(await alice.client.from('profiles').update({ height_cm: 400 }).eq('id', alice.id));
    expectError(await alice.client.from('profiles').update({ equipment: ['laser'] }).eq('id', alice.id));
  });
  await test('display names cannot hide text direction or control characters', async () => {
    for (const name of ['Alice\u202eecilA', 'Line\nbreak', 'Zero\u200bwidth', 'Bell\u0007', 'Isolate\u2066x']) {
      expectError(await alice.client.from('profiles').update({ display_name: name, updated_at: now() }).eq('id', alice.id), /display_name_plain_text|23514/);
    }
    const check = expectOk(await admin.from('profiles').select('display_name').eq('id', alice.id).single());
    assert.equal(check.display_name, 'Alice Test');
  });
  await test('sign-up strips hidden characters from the shared name', async () => {
    const created = await admin.auth.admin.createUser({
      email: `mallory-${randomUUID().slice(0, 8)}@example.test`,
      password,
      email_confirm: true,
      user_metadata: { display_name: '\u202e Mallory\u0007 \u200bTest\ufeff ' },
    });
    assert.equal(created.error, null, created.error?.message);
    try {
      const row = expectOk(await admin.from('profiles').select('display_name').eq('id', created.data.user.id).single());
      assert.equal(row.display_name, 'Mallory Test');
    } finally {
      await admin.auth.admin.deleteUser(created.data.user.id);
    }
  });
  await test('valid profile updates are accepted', async () => {
    const rows = expectOk(
      await alice.client
        .from('profiles')
        .update({ height_cm: 172.5, sex: 'female', primary_goal: 'build_muscle', equipment: ['dumbbell', 'bench'], updated_at: now() })
        .eq('id', alice.id)
        .select(),
    );
    assert.equal(rows.length, 1);
  });

  section('Ownership of synced rows');
  const aliceEntry = diaryEntry(alice.id);
  await test('owner can insert and read a diary entry', async () => {
    expectOk(await alice.client.from('diary_entries').insert(aliceEntry));
    const rows = expectOk(await alice.client.from('diary_entries').select('id').eq('id', aliceEntry.id));
    assert.equal(rows.length, 1);
  });
  await test('other users cannot read it', async () => {
    const rows = expectOk(await bob.client.from('diary_entries').select('id').eq('id', aliceEntry.id));
    assert.equal(rows.length, 0);
  });
  await test('other users cannot update it', async () => {
    const res = await bob.client.from('diary_entries').update({ quantity: 2, amount: 236 }).eq('id', aliceEntry.id).select();
    assert.ok(res.error || res.data.length === 0);
  });
  await test('other users cannot overwrite it through an upsert', async () => {
    expectError(await bob.client.from('diary_entries').upsert({ ...aliceEntry, user_id: bob.id }), /row-level security|42501/);
    const row = expectOk(await admin.from('diary_entries').select('user_id').eq('id', aliceEntry.id).single());
    assert.equal(row.user_id, alice.id);
  });
  await test('users cannot insert rows owned by someone else', async () => {
    expectError(await bob.client.from('diary_entries').insert(diaryEntry(alice.id)), /row-level security|42501/);
  });
  await test('rows cannot be handed to another user', async () => {
    expectError(await alice.client.from('diary_entries').update({ user_id: bob.id }).eq('id', aliceEntry.id));
  });
  await test('hard deletes are not allowed (tombstones only)', async () => {
    expectError(await alice.client.from('diary_entries').delete().eq('id', aliceEntry.id), /permission denied|42501/);
  });
  await test('soft delete via deleted_at works', async () => {
    const entry = diaryEntry(alice.id);
    expectOk(await alice.client.from('diary_entries').insert(entry));
    const rows = expectOk(
      await alice.client.from('diary_entries').update({ deleted_at: now(), updated_at: now() }).eq('id', entry.id).select('deleted_at'),
    );
    assert.ok(rows[0].deleted_at);
  });

  section('Sync semantics');
  await test('a stale write (older updated_at) does not overwrite newer data', async () => {
    const entry = diaryEntry(alice.id, { updated_at: new Date(Date.now() - 1000).toISOString() });
    expectOk(await alice.client.from('diary_entries').insert(entry));
    const stale = new Date(Date.now() - 60_000).toISOString();
    const rows = expectOk(
      await alice.client.from('diary_entries').upsert({ ...entry, quantity: 3, amount: 354, updated_at: stale }).select('quantity'),
    );
    assert.equal(Number(rows[0].quantity), 1, 'stale write was applied');
  });
  await test('a newer write wins and advances server_updated_at', async () => {
    const entry = diaryEntry(alice.id);
    const first = expectOk(await alice.client.from('diary_entries').insert(entry).select('server_updated_at').single());
    const newer = new Date(Date.now() + 1000).toISOString();
    const second = expectOk(
      await alice.client
        .from('diary_entries')
        .upsert({ ...entry, quantity: 2, amount: 236, updated_at: newer })
        .select('quantity, server_updated_at')
        .single(),
    );
    assert.equal(Number(second.quantity), 2);
    assert.ok(new Date(second.server_updated_at) > new Date(first.server_updated_at));
  });
  await test('the pull cursor pages strictly after (server_updated_at, id)', async () => {
    // Mirrors cursorFilter() in src/services/sync/supabase-remote.ts, against the real PostgREST.
    const entries = [0, 1, 2].map(() => diaryEntry(alice.id));
    expectOk(await alice.client.from('diary_entries').insert(entries));
    const page = (filter) => {
      let q = alice.client.from('diary_entries').select('id, server_updated_at').eq('user_id', alice.id).order('server_updated_at').order('id');
      if (filter) q = q.or(filter);
      return q;
    };
    const all = expectOk(await page(null));
    assert.ok(all.length >= 3);
    const pivot = all[all.length - 2];
    assert.match(pivot.server_updated_at, /[+-]\d{2}:\d{2}$/);
    const after = expectOk(await page(`server_updated_at.gt."${pivot.server_updated_at}",and(server_updated_at.eq."${pivot.server_updated_at}",id.gt."${pivot.id}")`));
    assert.deepEqual(
      after.map((r) => r.id),
      [all[all.length - 1].id],
    );
  });
  await test('client clocks far in the future are clamped to server time', async () => {
    const entry = diaryEntry(alice.id, { updated_at: '2099-01-01T00:00:00Z' });
    const row = expectOk(await alice.client.from('diary_entries').insert(entry).select('updated_at').single());
    assert.ok(new Date(row.updated_at) < new Date(Date.now() + 10 * 60_000));
  });

  section('Nutrition constraints');
  const badEntries = {
    'unknown nutrient key': { nutrients: { energy_kcal: 100, hacked: 1 } },
    'negative nutrient': { nutrients: { energy_kcal: -5 } },
    'string nutrient': { nutrients: { energy_kcal: '100' } },
    'zero quantity': { quantity: 0, amount: 0 },
    'more than 100 servings': { quantity: 101, amount: 101 * 118 },
    'amount not matching quantity × serving': { quantity: 1, amount: 500 },
    'non-https image url': { food: food({ imageUrl: 'javascript:alert(1)' }) },
    'unknown food source': { food: food({ source: 'evil' }) },
    'invalid meal key': { meal_key: 'Breakfast; drop table' },
    'snapshot without nutrients': { food: { ...food(), nutrientsPer100: 'lots' } },
  };
  for (const [label, overrides] of Object.entries(badEntries)) {
    await test(`diary entry rejected: ${label}`, async () => {
      expectError(await alice.client.from('diary_entries').insert(diaryEntry(alice.id, overrides)));
    });
  }
  await test('water logs: amount must be 1–5000 ml', async () => {
    expectError(await alice.client.from('water_logs').insert({ id: randomUUID(), user_id: alice.id, day: '2026-12-16', amount_ml: 0 }));
    expectError(await alice.client.from('water_logs').insert({ id: randomUUID(), user_id: alice.id, day: '2026-12-16', amount_ml: 5001 }));
    expectOk(await alice.client.from('water_logs').insert({ id: randomUUID(), user_id: alice.id, day: '2026-12-16', amount_ml: 250 }));
  });
  await test('targets: unsafe calorie targets are rejected', async () => {
    const base = { id: randomUUID(), user_id: alice.id, effective_from: '2026-12-16', primary_goal: 'lose_fat' };
    expectError(await alice.client.from('nutrition_targets').insert({ ...base, calories_kcal: 600 }));
    expectOk(await alice.client.from('nutrition_targets').insert({ ...base, calories_kcal: 1900, protein_g: 130, water_ml: 2500 }));
  });

  section('Exercises and workouts');
  await test('everyone can read the built-in catalog', async () => {
    const rows = expectOk(await bob.client.from('exercises').select('id').is('user_id', null));
    assert.ok(rows.length >= 50);
  });
  await test('users cannot modify catalog exercises', async () => {
    const res = await alice.client.from('exercises').update({ name: 'Hacked' }).eq('id', 'barbell-bench-press').select();
    assert.ok(res.error || res.data.length === 0);
    const row = expectOk(await admin.from('exercises').select('name').eq('id', 'barbell-bench-press').single());
    assert.equal(row.name, 'Barbell Bench Press');
  });
  await test('users cannot add catalog exercises', async () => {
    const res = await alice.client.from('exercises').insert({
      id: 'fake-exercise', user_id: null, name: 'Fake', primary_muscles: ['chest'], movement_pattern: 'isolation',
      category: 'strength', tracking_type: 'weight_reps',
    });
    expectError(res);
  });
  const custom = {
    id: randomUUID(), user_id: bob.id, name: "Bob's Secret Press", primary_muscles: ['chest'],
    movement_pattern: 'horizontal_push', category: 'strength', tracking_type: 'weight_reps', updated_at: now(),
  };
  await test('custom exercises need a UUID id', async () => {
    expectError(await bob.client.from('exercises').insert({ ...custom, id: 'my-press' }));
    expectOk(await bob.client.from('exercises').insert(custom));
  });
  await test("custom exercises are private to their owner", async () => {
    const rows = expectOk(await alice.client.from('exercises').select('id').eq('id', custom.id));
    assert.equal(rows.length, 0);
  });
  await test('a valid workout session is accepted', async () => {
    expectOk(await alice.client.from('workout_sessions').insert(session(alice.id, [sessionExercise()])));
  });
  const badSets = {
    'RPE not in half steps': { rpe: 7.3 },
    'fractional reps': { reps: 1.5 },
    'weight over 1000 kg': { weightKg: 1500 },
    'malformed tempo': { tempo: 'fast' },
    'heart rate out of range': { avgHeartRate: 400 },
    'unknown set type': { setType: 'mega' },
    'too many drop segments': { dropSegments: Array.from({ length: 11 }, () => ({ weightKg: 10, reps: 5 })) },
  };
  for (const [label, overrides] of Object.entries(badSets)) {
    await test(`workout rejected: ${label}`, async () => {
      expectError(await alice.client.from('workout_sessions').insert(session(alice.id, [sessionExercise('barbell-bench-press', [set(overrides)])])));
    });
  }
  await test('workout rejected: unknown exercise', async () => {
    expectError(await alice.client.from('workout_sessions').insert(session(alice.id, [sessionExercise('not-a-real-exercise')])), /Unknown exercise/);
  });
  await test("workout rejected: another user's custom exercise", async () => {
    expectError(await alice.client.from('workout_sessions').insert(session(alice.id, [sessionExercise(custom.id)])), /Unknown exercise/);
  });
  await test('workout rejected: starts in the future or lasts over 24 h', async () => {
    const future = new Date(Date.now() + 3 * 86400_000).toISOString();
    expectError(await alice.client.from('workout_sessions').insert(session(alice.id, [], { started_at: future, ended_at: null })));
    const start = new Date(Date.now() - 30 * 3600_000).toISOString();
    expectError(await alice.client.from('workout_sessions').insert(session(alice.id, [], { started_at: start, ended_at: now() })));
  });
  await test('workout rejected: more than 50 exercises', async () => {
    const many = Array.from({ length: 51 }, () => sessionExercise());
    expectError(await alice.client.from('workout_sessions').insert(session(alice.id, many)));
  });
  await test('the workout_sets view only shows your own sets', async () => {
    expectOk(await bob.client.from('workout_sessions').insert(session(bob.id, [sessionExercise(custom.id)])));
    const aliceSets = expectOk(await alice.client.from('workout_sets').select('user_id'));
    assert.ok(aliceSets.length >= 1);
    assert.ok(aliceSets.every((r) => r.user_id === alice.id));
  });
  await test("favourites cannot reference another user's custom exercise", async () => {
    expectError(await alice.client.from('exercise_favorites').insert({ id: randomUUID(), user_id: alice.id, exercise_id: custom.id }));
    expectOk(await alice.client.from('exercise_favorites').insert({ id: randomUUID(), user_id: alice.id, exercise_id: 'push-up' }));
  });
  await test('routines validate their exercise documents', async () => {
    const routine = {
      id: randomUUID(), user_id: alice.id, name: 'Upper A', scheduled_weekdays: [1, 4],
      exercises: [{ id: randomUUID(), exerciseId: 'push-up', snapshot: snapshot('push-up'), supersetGroup: null, restSeconds: 90, notes: null,
        targets: [{ setType: 'working', repsMin: 8, repsMax: 12, weightKg: null, durationSeconds: null, distanceM: null }] }],
    };
    expectOk(await alice.client.from('routines').insert(routine));
    expectError(await alice.client.from('routines').insert({ ...routine, id: randomUUID(), scheduled_weekdays: [9] }));
    expectError(await alice.client.from('routines').insert({ ...routine, id: randomUUID(), name: '   ' }));
  });

  section('Server-only tables and functions');
  await test('users cannot read or write the food cache', async () => {
    expectError(await alice.client.from('food_cache').select('id').limit(1), /permission denied|42501/);
    expectError(await alice.client.from('food_cache').insert({ id: 'off:123', source: 'off', item: {} }));
  });
  await test('users cannot grant themselves a subscription', async () => {
    expectError(await alice.client.from('user_entitlements').insert({ user_id: alice.id, plan: 'plus' }));
  });
  await test('users cannot call the rate limiter directly', async () => {
    expectError(
      await alice.client.rpc('consume_rate_limit', { p_user_id: bob.id, p_bucket: 'foods:search', p_max: 1, p_window_seconds: 60 }),
    );
  });
  await test('the service role can use the rate limiter', async () => {
    const first = expectOk(await admin.rpc('consume_rate_limit', { p_user_id: alice.id, p_bucket: 'test', p_max: 2, p_window_seconds: 60 }));
    const second = expectOk(await admin.rpc('consume_rate_limit', { p_user_id: alice.id, p_bucket: 'test', p_max: 2, p_window_seconds: 60 }));
    const third = expectOk(await admin.rpc('consume_rate_limit', { p_user_id: alice.id, p_bucket: 'test', p_max: 2, p_window_seconds: 60 }));
    assert.deepEqual([first, second, third], [true, true, false]);
  });
  await test('validation helpers are not exposed through the API', async () => {
    expectError(await alice.client.rpc('is_valid_nutrients', { doc: {}, max_value: 1 }));
  });

  section('Storage');
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  await test('users can upload to their own folder', async () => {
    expectOk(await alice.client.storage.from('avatars').upload(`${alice.id}/avatar.png`, png, { contentType: 'image/png', upsert: true }));
  });
  await test("users cannot upload into someone else's folder", async () => {
    expectError(await alice.client.storage.from('avatars').upload(`${bob.id}/avatar.png`, png, { contentType: 'image/png' }));
    expectError(await alice.client.storage.from('avatars').upload(`avatar.png`, png, { contentType: 'image/png' }));
  });
  await test("users cannot download someone else's files", async () => {
    expectError(await bob.client.storage.from('avatars').download(`${alice.id}/avatar.png`));
  });
  await test('only images are accepted', async () => {
    expectError(
      await alice.client.storage.from('avatars').upload(`${alice.id}/script.html`, new TextEncoder().encode('<script>'), {
        contentType: 'text/html',
      }),
    );
  });
  await test('oversized uploads are rejected', async () => {
    const big = new Uint8Array(2 * 1024 * 1024 + 1);
    expectError(await alice.client.storage.from('avatars').upload(`${alice.id}/big.png`, big, { contentType: 'image/png' }));
  });
  await test('buckets are private (no public URLs)', async () => {
    const res = await fetch(`${URL_}/storage/v1/object/public/avatars/${alice.id}/avatar.png`);
    assert.notEqual(res.status, 200);
    await res.text();
  });

  // ── Edge Functions (only when `supabase functions serve` is running) ──────────
  const fnUrl = (name) => `${URL_}/functions/v1/${name}`;
  const call = (name, jwt, body, headers = {}) =>
    fetch(fnUrl(name), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: ANON, ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}), ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  const probe = await call('ai-coach', alice.jwt, { messages: [{ role: 'user', content: 'hi' }] }).catch(() => null);
  const functionsUp = probe !== null && probe.status !== 404 && probe.status !== 502;
  await probe?.text().catch(() => '');

  if (!functionsUp) {
    console.log('\nEdge Functions: skipped (run `npx supabase functions serve` to include them)');
  } else {
    section('Edge Functions');
    await test('requests without a valid session are rejected', async () => {
      const res = await call('foods', null, { action: 'search', query: 'banana' });
      assert.equal(res.status, 401);
      await res.text();
      const forged = await call('foods', `${alice.jwt.slice(0, -4)}AAAA`, { action: 'search', query: 'banana' });
      assert.equal(forged.status, 401);
      await forged.text();
    });
    await test('invalid food requests get clear 4xx errors', async () => {
      for (const [body, code] of [
        [{ action: 'search', query: 'a' }, 'invalid_query'],
        [{ action: 'search', query: 'x'.repeat(200) }, 'invalid_query'],
        [{ action: 'barcode', barcode: '12345' }, 'invalid_barcode'],
        [{ action: 'details', id: 'usda:../../etc' }, 'invalid_food_id'],
        [{ action: 'drop_tables' }, 'invalid_action'],
      ]) {
        const res = await call('foods', alice.jwt, body);
        assert.equal(res.status, 400);
        assert.equal((await res.json()).error.code, code);
      }
    });
    await test('malformed and oversized bodies are rejected', async () => {
      const bad = await call('foods', alice.jwt, '{not json');
      assert.equal(bad.status, 400);
      await bad.text();
      const big = await call('foods', alice.jwt, { action: 'search', query: 'banana', pad: 'x'.repeat(10_000) });
      assert.equal(big.status, 413);
      await big.text();
      const get = await fetch(fnUrl('foods'), { headers: { Authorization: `Bearer ${alice.jwt}`, apikey: ANON } });
      assert.equal(get.status, 405);
      await get.text();
    });
    await test('food search never returns an internal error', async () => {
      const res = await call('foods', alice.jwt, { action: 'search', query: 'banana' });
      const body = await res.json();
      // 200 with results when providers are reachable; 503 when this machine has no internet access.
      assert.ok(res.status === 200 || res.status === 503, `status ${res.status}`);
      if (res.status === 200) assert.ok(Array.isArray(body.items));
      else assert.equal(body.error.code, 'food_search_unavailable');
    });
    await test('the AI coach reports that it is not configured yet', async () => {
      const res = await call('ai-coach', alice.jwt, { messages: [{ role: 'user', content: 'How do I squat?' }] });
      assert.equal(res.status, 503);
      assert.equal((await res.json()).error.code, 'ai_not_configured');
    });
    await test('data export contains only your own data', async () => {
      const res = await call('export-data', alice.jwt, {});
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-disposition') ?? '', /attachment/);
      const body = await res.json();
      assert.equal(body.account.id, alice.id);
      for (const [table, rows] of Object.entries(body.data)) {
        for (const row of rows) {
          const owner = table === 'profiles' ? row.id : row.user_id;
          assert.equal(owner, alice.id, `${table} leaked another user's row`);
        }
      }
      assert.ok(body.data.diary_entries.length >= 1);
      assert.equal(body.data.exercises.length, 0, 'catalog exercises should not be exported');
    });
    await test('account deletion requires explicit confirmation', async () => {
      const res = await call('delete-account', bob.jwt, {});
      assert.equal(res.status, 400);
      assert.equal((await res.json()).error.code, 'confirmation_required');
    });
    await test('account deletion removes the user, their rows and their files', async () => {
      const res = await call('delete-account', alice.jwt, { confirm: 'DELETE' });
      assert.equal(res.status, 200, await res.clone().text());
      await res.json();
      const left = await Promise.all(
        ['profiles', 'diary_entries', 'workout_sessions', 'water_logs', 'nutrition_targets'].map((t) =>
          admin.from(t).select('*', { count: 'exact', head: true }).eq(t === 'profiles' ? 'id' : 'user_id', alice.id),
        ),
      );
      for (const r of left) assert.equal(r.count, 0);
      const files = await admin.storage.from('avatars').list(alice.id);
      assert.equal(files.data?.length ?? 0, 0);
      const user = await admin.auth.admin.getUserById(alice.id);
      assert.ok(user.error || !user.data.user);
      const after = await call('foods', alice.jwt, { action: 'search', query: 'banana' });
      assert.equal(after.status, 401, 'a deleted user must not keep access');
      await after.text();
      users.splice(users.indexOf(alice), 1);
    });
    await test("bob's data is untouched by alice's deletion", async () => {
      const rows = expectOk(await bob.client.from('workout_sessions').select('id'));
      assert.ok(rows.length >= 1);
    });
  }
} finally {
  for (const u of users) {
    const files = await admin.storage.from('avatars').list(u.id);
    if (files.data?.length) await admin.storage.from('avatars').remove(files.data.map((f) => `${u.id}/${f.name}`));
    await admin.auth.admin.deleteUser(u.id);
  }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
