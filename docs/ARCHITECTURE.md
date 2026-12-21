# Architecture

## Principles

- **Local first.** Every read and write goes to the on-device database. The network is used to back
  up and sync, never to show a screen. Logging works on a plane.
- **Pure logic, thin screens.** Calculations (targets, nutrients, volume, records, streaks, unit
  conversion) are plain TypeScript functions with unit tests. Screens compose them.
- **Validate at every boundary.** Forms (Zod), repositories (Zod), data from the server
  (`services/sync/tables.ts`), deep links (`utils/href.ts`), Edge Function input, and Postgres
  constraints and triggers each check what they receive, without trusting the layer in front.
- **Inject what varies.** Repositories take a `RepoContext` (`db`, `userId`, `now`, `createId`);
  the sync engine takes a `RemoteStore`; Edge Function handlers take their dependencies as an
  object. Tests swap in SQLite-in-memory (sql.js), a fake server or fake fetch.

## Layers

```
src/app/                Routes. Each screen gathers hooks and components; no business logic.
src/features/<name>/    components/  hooks.ts  repository.ts  schemas.ts  logic/  types.ts
src/components/         Design-system primitives (ui/), form fields (form/), charts (charts/).
src/services/           database/  sync/  supabase/  data/  storage/  notifications  haptics
src/theme/              tokens.ts (colours, type scale, spacing, radii) and ThemeProvider.
src/utils/              Pure helpers shared across features.
supabase/functions/_shared/   Edge Function logic in plain TypeScript, imported by both Deno
                        (the functions) and Jest (as @shared/*), so it is tested like app code.
```

Routes live only in `src/app/`. Feature code never imports from `src/app/`.

## Navigation

Expo Router, file based. `src/app/_layout.tsx` sets up providers and two protected stacks:

- `(auth)`: welcome, sign in, sign up, check email, forgot password. Shown when signed out.
- `(signed-in)`: `onboarding/` (three steps, until it is completed) and `(app)/`, which holds the
  five tabs (`(tabs)/`: Today, Train, Nutrition, Progress, Coach) and the pushed screens (profile
  and settings, food, recipes, exercises, routines, workouts).
- `auth/callback` and `auth/reset-password` handle links from emails and OAuth.
- `+not-found` catches unknown addresses.

The tab bar (`features/app-shell`) is custom: it renders `role="tablist"`, hides itself during an
active workout, and shows the compact active-workout bar when a workout is minimised. Android's
back button and the predictive back gesture follow the stack.

Links that carry a destination are checked by `utils/href.ts`: only known in-app paths are followed,
so a crafted link can't send someone to another site.

## Data

### On the device

- **Native:** Expo SQLite with SQLCipher. Each database file has its own random 256-bit key, stored
  only in the Keychain/Keystore (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`), so the file is useless if
  copied off the device. Android backups are disabled.
- **Web:** sql.js (SQLite compiled to WebAssembly) in memory, saved to IndexedDB shortly after each
  change.
- Both sit behind one `SqlDatabase` interface (`services/database/types.ts`) with a write mutex and
  numbered migrations (`services/database/migrations.ts`). A database written by a newer app version
  is never opened by an older one.

Each signed-in person gets their own database (`form-<uuid>`); device-only mode uses a separate
`local` database. Signing out runs a final sync, warns if any change still hasn't reached the
account, and then erases this device's copy, so the next person to use the device can't see it.
Leaving device-only mode keeps its data on the device. Signing out is blocked while a workout is in
progress.

### Repositories and queries

Each feature has a `repository.ts` that validates input, writes the record and its outbox entry in
one transaction, and returns typed results. Screens use TanStack Query hooks (`hooks.ts`).
`useRepoMutation` refreshes the affected tables' queries and schedules an upload after each change.
The active workout, which changes every second, is a Zustand store
(`features/workouts/active/store.ts`) that saves to the database at each meaningful step.

### Sync

`services/sync/engine.ts` syncs 12 tables: profiles, exercises, exercise favourites, nutrition
targets, body measurements, routines, workout sessions, custom foods, food favourites, recipes, diary
entries and water logs.

- **Push.** Every local change goes into an `outbox` and is upserted in dependency order. The
  server keeps whichever version has the newer `updated_at` (last write wins) and returns what it
  stored, so a device that lost a conflict adopts the winner at once. A record the server rejects is
  retried 3 times and then parked, so one bad record can't block the rest. Parked changes are
  listed in Profile → Sync, where they can be discarded.
- **Pull.** Each table is read in pages by a keyset cursor on `(server_updated_at, id)`, so rows that
  share a timestamp are never skipped at a page edge. Each pull starts 60 seconds before the last
  one ended, so a slow concurrent transaction can't be missed. Applying a row is idempotent.
- **Deletes** are tombstones (`deleted_at`), so they reach every device.
- **When.** On start, when the app becomes active, when it goes to the background, after local
  changes, and periodically while in use.
- Rows from the server are parsed and cleaned (`services/sync/tables.ts`): wrong types, out-of-range
  numbers, hidden control characters and unknown widget or meal keys are dropped or normalised
  before they reach the database.

`server_updated_at` is set by a Postgres trigger with `clock_timestamp()`; clients can't set it.

## Backend (Supabase)

- **Migrations** (`supabase/migrations/`): the schema with CHECK constraints on every column,
  validation triggers for JSON documents (sets, snapshots, nutrients), sync triggers, row-level
  security on every table, private storage buckets, rate limiting, and the exercise catalog.
- **Edge Functions** (`supabase/functions/`):
  - `foods`: searches USDA FoodData Central and Open Food Facts, looks up barcodes, normalises
    nutrients and caches results for 30 days. API keys stay on the server.
  - `export-data`: a JSON export of everything the person has stored.
  - `delete-account`: removes the person's files from every bucket, then the account; their rows
    are deleted by cascade.
  - `ai-coach`: answers typed Coach questions with Claude, with per-user limits (see below).
  - All of them check the JWT, rate-limit per person, cap request sizes, and return generic errors.
    See [SECURITY.md](SECURITY.md).

## AI coach

The Coach tab shows rule-based insights (`features/ai-coach/logic/insights.ts`) worked out from the
person's own logs: getting started, rest after several training days in a row, weight changing
faster than is healthy, eating well under target, protein below target, push/pull balance, gaps in
lower-body training, low water intake and weekly streaks. They are phrased cautiously and never
prescribe aggressive deficits.

Typed questions can be answered by Claude through the `ai-coach` Edge Function:

- `supabase/functions/_shared/ai-coach-prompt.ts` (pure, unit-tested) builds the system prompt
  (safety rules, then format rules, then the person's log summary as tagged data), allow-lists and
  range-checks that summary, and turns the model's response into reply text. It handles refusals,
  empty replies and replies that were cut off.
- `supabase/functions/_shared/handlers/ai-coach.ts` validates the conversation, refuses members
  under 18 (from the profile's date of birth), applies per-user limits per minute, hour and day,
  and maps provider failures to `503 ai_busy` or `502 ai_unavailable`.
- `supabase/functions/_shared/deno/claude.ts` calls the Messages API with the official SDK
  (`npm:@anthropic-ai/sdk`), with effort `low`, server-side fallback, a token cap, and a hashed
  user id for abuse reports.
- In the app, `features/ai-coach/ai-service.ts` builds the summary (never the name, email or hidden
  values), asks for consent once per device, sends the last three exchanges as context, and maps
  every failure to the on-device answer with a short note. Crisis and health-safety questions,
  suggested prompts and "Analyze my workout" always stay on the device.

With no `ANTHROPIC_API_KEY` secret the function answers `503 ai_not_configured` and the app keeps
to its on-device answers. Setup: [SETUP_AI_AND_SIGN_IN.md](SETUP_AI_AND_SIGN_IN.md).

## Errors

Code throws typed errors (`ValidationError`, `NotFoundError`, `InputRangeError`,
`DataUnavailableError`, `SyncError`, `AuthFlowError` and others). Screens show
`friendlyError(error, fallback)` from `utils/errors.ts`, which passes through only the messages
written for people and replaces everything else with the fallback. Stack traces and server details
never reach the screen.

## Theming and accessibility

`theme/tokens.ts` defines dark and light palettes, the Inter type scale (scales with the system text
size, with sensible caps), the 8-point spacing grid, radii and minimum touch sizes. Components read
colours from `useTheme()`. Animations check the reduce-motion setting. Every control has an
accessible role and label. Rings and charts have spoken summaries, and hidden values ("Calories
hidden") are spoken as such.

## Platform differences

Platform-specific files use the `.web.ts` suffix: database opening, secure storage, device
preferences, notifications (no-ops on the web) and file export. Everything else is shared.
