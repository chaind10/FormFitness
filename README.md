# FORM — fitness and nutrition

FORM is a cross-platform (iOS, Android, web) app for training, nutrition and progress tracking.
It works offline first: everything is saved on the device and synced to a Supabase backend when
the person has an account and a connection.

> "Your stronger self starts here." Train, fuel and grow at your own pace.

## What's in the app

| Tab           | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Today**     | Calorie, protein and water rings, quick add (food, water, barcode), today's workout, weekly calendar, one coaching tip. The widgets can be reordered and hidden.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **Train**     | Four weekly programs, a routine builder, 9 starter routines, 66 built-in exercises plus custom ones, each with an animated demo (start and end positions, then the motion), the active-workout screen one exercise at a time or as a list (sets, set types, rest timer, previous performance, supersets, cardio), workout history.                                                                                                                                                                                                                                                                                                                    |
| **Nutrition** | Food diary by meal, search (USDA FoodData Central and Open Food Facts through the server, 59 offline reference foods), barcode scanning, custom foods, recipes, water, copy a day, daily micronutrients. Foods are shown with drawn illustrations.                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Progress**  | Week, month, 3-month and year views of the body weight trend, workout consistency against the schedule, the weekly streak, training volume and its change, personal records, muscles trained, nutrition averages and body measurements.                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Coach**     | "Analyze my workout" and answers to suggested questions (split, nutrition, progressive overload, recovery, hydration), worked out on the device from what the person logs, each with research references and limitations. Questions about pain, medication, eating disorders or a crisis are referred to professionals or helplines. Typed questions can be answered by Claude (after a one-time consent), with per-user limits per minute, hour and day; crisis and health-safety questions always stay on the device. It switches on when the `ANTHROPIC_API_KEY` secret is set (see [docs/SETUP_AI_AND_SIGN_IN.md](docs/SETUP_AI_AND_SIGN_IN.md)). |

The profile, which opens from the avatar in each tab's header, holds the fitness goal, personal
information, dietary preferences and injuries, units and accessibility, connected devices (health
syncing isn't available yet), one switch to hide calories and weight, privacy and data (export,
deletion), and more settings: targets, notifications, the Today screen, meals, account (email,
password, linked Google/Apple sign-in), sync status and sign-out.

During onboarding and an active workout the tab bar is hidden. A minimised workout shows a
compact bar above the tabs.

**Not done yet:** Apple Health / Health Connect (the steps, sleep and recovery widgets say
"coming later"), food and progress photos, remote push notifications (local reminders work),
billing (the `user_entitlements` table exists and only the server can write it), and the AI chat.
The exercise demos are built, but production builds show each one only after a qualified coach or
physiotherapist signs it off, and none is signed off yet; see
[docs/EXERCISE_MEDIA.md](docs/EXERCISE_MEDIA.md). The full list, with the remaining differences from
the Figma designs, is in the [roadmap](docs/ROADMAP.md).

## Stack

Expo SDK 58 · React Native 0.88 · React 19 · TypeScript (strict) · Expo Router · TanStack Query ·
Zustand · React Hook Form + Zod · Reanimated · Gesture Handler · react-native-svg · Expo SQLite
(SQLCipher-encrypted) · SecureStore · Supabase (Postgres, Auth, Storage, Edge Functions, RLS) ·
Jest + Testing Library · Playwright (web end-to-end).

## Getting started

Requirements: Node 22.13+ (or 24.3+), npm, and for the backend Docker plus the Supabase CLI
(installed as a dev dependency).

```bash
npm install
```

### Run on this device only (no backend)

With no Supabase settings, development builds run in **device-only mode**: data stays on the device
and the welcome screen offers "Continue on this device".

```bash
npx expo start --web
```

### Run with a local backend

```bash
npx supabase start
```

```bash
npx supabase db reset
```

```bash
npx supabase functions serve
```

Copy `.env.example` to `.env.local` and fill in the API URL and **anon** key that
`npx supabase status` prints. The app refuses service-role or secret keys. Then start the app:

```bash
npx expo start
```

### Native development builds

The app needs native configuration that Expo Go can't provide (an SQLCipher-encrypted database,
its own `form://` link scheme for sign-in), so test on a development build:

```bash
npx eas-cli@latest build --profile development --platform ios
```

Or build locally with `npx expo run:ios` / `npx expo run:android`. The `ios/` and `android/`
folders are generated: never edit them by hand. Step-by-step instructions for phones, including
Apple and Android signing, are in [docs/DEVICES.md](docs/DEVICES.md).

## Scripts

| Command                           | What it does                                                                                                                                                                                                            |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`               | TypeScript, strict.                                                                                                                                                                                                     |
| `npm run lint`                    | ESLint.                                                                                                                                                                                                                 |
| `npm test`                        | Unit and integration tests (Jest).                                                                                                                                                                                      |
| `npm run test:coverage`           | The same, with coverage.                                                                                                                                                                                                |
| `npm run test:db`                 | Security and integrity tests against the **local** Supabase stack: RLS, constraints, triggers, storage policies, Edge Functions. Refuses any non-local URL.                                                             |
| `npm run test:e2e`                | Builds the web app and drives it in Chromium under the production Content-Security-Policy. Needs Playwright (`npm install --no-save playwright && npx playwright install chromium`). `E2E_SKIP_BUILD=1` reuses `dist/`. |
| `npm run verify`                  | Typecheck, lint and tests: run before every commit.                                                                                                                                                                     |
| `npm run build:web`               | Exports the web app to `dist/` and writes `dist/_headers` with the security headers.                                                                                                                                    |
| `npm run gen:catalog-sql`         | Writes a migration that syncs the built-in exercise catalog to the server.                                                                                                                                              |
| `node scripts/generate-icons.mjs` | Redraws the app icons, splash and favicon from code.                                                                                                                                                                    |

What each suite covers is described in [docs/TESTING.md](docs/TESTING.md).

## Project layout

```
src/app/            Routes only (Expo Router). Every file is a screen.
src/features/       Feature modules: auth, onboarding, dashboard, workouts, exercises,
                    nutrition, progress, goals, profile, ai-coach, legal, app-shell.
src/components/     Shared UI: design-system primitives, forms, charts.
src/services/       Infrastructure: database, sync, Supabase client, notifications, storage.
src/theme/          Design tokens (colours, type, spacing) and the theme provider.
src/utils/          Pure helpers: dates, units, numbers, text safety, errors, links.
supabase/           Migrations, Edge Functions and their shared, tested logic.
tests/              Jest unit and integration tests.
scripts/            Database and web end-to-end tests, catalog SQL, icons, web headers.
docs/               Architecture, security, data sources, media and asset policies, devices, release, roadmap.
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md): layers, local-first data and sync, navigation, theming.
- [Security](docs/SECURITY.md): threat model, controls and production lockdown.
- [Testing](docs/TESTING.md): what each test suite covers and how to run it.
- [Data sources](docs/DATA_SOURCES.md): food databases, licences and attribution.
- [Exercise media](docs/EXERCISE_MEDIA.md): licensing and the required anatomy review.
- [Assets](docs/ASSETS.md): icons, artwork and image licensing.
- [Running on devices](docs/DEVICES.md): Android and iPhone builds, cloud or local.
- [Release checklist](docs/RELEASE.md): everything to do before a store submission.
- [Roadmap](docs/ROADMAP.md): what isn't built yet, and where the app differs from the designs.

## Design

The dark theme is the default; an accessible light theme follows the system or the person's
choice. Brand colours: background `#101211`, surface `#1C201C`, elevated `#262C25`, border
`#343B32`, text `#F5F6F2` / `#A0A99D`; accents lime `#C8F86B` (actions, growth), blue `#8BC8ED`
(hydration, recovery), purple `#C6A5FF` (volume, protein), orange `#FFB66B` (achievements). Macros:
protein purple, carbs orange, fat blue.
Inter type with Dynamic Type, an 8-point grid, 44-point minimum touch targets, and reduced motion
respected throughout.

Screens follow the Figma designs and their colours. The few remaining differences, and the reason
for each, are listed in the [roadmap](docs/ROADMAP.md#where-the-app-differs-from-the-figma-designs).
