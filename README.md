# FORM: fitness and nutrition

> "Your stronger self starts here." Train, fuel and grow at your own pace.

FORM is a cross-platform app (Android, iOS and web) for training, nutrition and progress
tracking, with an AI coach. It works **offline first**: everything is saved on the device in an
encrypted database. When the person has an account and a connection, it syncs to a Supabase backend.

**Status:** feature-complete, and the backend is deployed. What's left is account setup and store
release; see [the final steps](#final-steps-to-release).

## Contents

- [Features](#features)
- [Highlights](#highlights)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Backend setup](#backend-setup)
- [Scripts and testing](#scripts-and-testing)
- [Project layout](#project-layout)
- [Design](#design)
- [Final steps to release](#final-steps-to-release)
- [Documentation](#documentation)

## Features

Five tabs, plus a profile that opens from the avatar in each tab's header.

### Today

- Rings for calories, protein and water.
- Quick add for food, water and barcodes.
- Today's workout, a weekly calendar and a coaching tip.
- Widgets can be reordered and hidden.

### Train

- Four weekly programs, a routine builder and 9 starter routines.
- 66 built-in exercises plus custom ones. Each has an animated demo: the start and end positions,
  then the motion.
- An active-workout screen, one exercise at a time or as a list. It covers sets and set types,
  a rest timer, previous performance, supersets and cardio.
- Workout history.

### Nutrition

- A food diary by meal.
- Food search: USDA FoodData Central and Open Food Facts through the server, plus 59 reference
  foods that work offline.
- Barcode scanning, custom foods and recipes.
- Water tracking, copying a day, and daily micronutrients.

### Progress

- Week, month, 3-month and year views.
- Charts for the body weight trend, workout consistency, the weekly streak and training volume.
- Personal records, muscles trained, nutrition averages and body measurements.

### Coach

- "Analyze my workout" and suggested questions (split, nutrition, progressive overload, recovery
  and hydration). These are answered on the device from the person's logs, with research
  references and limitations.
- **AI answers from Claude** for typed questions, after a one-time consent:
  - Limits per user per minute, hour and day.
  - Claude sees only a short summary of the person's logs, never their name, email or hidden
    values.
  - Members under 18 are refused on the server.
- Crisis and health-safety questions (pain, medication, pregnancy, eating disorders) always stay
  on the device and point to professionals or helplines.

### Profile

- Goals, personal details, dietary preferences and injuries.
- Units and accessibility settings, and one switch that hides calories and weight.
- Targets, notifications, meals, and the layout of the Today screen.
- Account: email, password, and linked Google and Apple sign-in.
- Sync status.
- Privacy: export all your data, or delete your account.

**Not built yet:**

- Apple Health and Health Connect
- Food and progress photos
- Remote push notifications (local reminders work)
- Billing

Production builds show each exercise demo only after a qualified coach or physiotherapist signs it
off ([docs/EXERCISE_MEDIA.md](docs/EXERCISE_MEDIA.md)). The full list is in the
[roadmap](docs/ROADMAP.md).

## Highlights

- **Offline first.** Data is kept in encrypted SQLite (SQLCipher), with the key in the
  Keychain/Keystore. It syncs in the background and the server resolves conflicts.
- **Secure by default.**
  - Row-level security on every table.
  - Server-side keys only, so the app never holds a private API key.
  - Sign-in uses PKCE, deep links are checked, and the web version runs under a strict
    Content-Security-Policy.
  - Server functions have per-user rate limits and give generic error messages.
- **A careful AI coach.**
  - The Claude key stays in Supabase secrets.
  - The log summary sent with each question is allow-listed and range-checked.
  - The system prompt protects against prompt injection.
  - Replies are shown as plain text.
  - If the AI can't answer, the app falls back to its on-device answers.
- **Accessible.** Dynamic Type, 44-point touch targets, reduced motion support, screen reader
  labels, and dark and light themes.
- **Tested.** 2,000+ unit and integration tests and 38 browser end-to-end tests, plus database
  security tests against a local Supabase stack.

## Tech stack

| Area         | Tools                                                                                  |
| ------------ | -------------------------------------------------------------------------------------- |
| App          | Expo SDK 58, React Native 0.88, React 19, TypeScript (strict), Expo Router             |
| State & data | TanStack Query, Zustand, React Hook Form + Zod, Expo SQLite (SQLCipher), SecureStore   |
| UI           | Reanimated, Gesture Handler, react-native-svg, Inter                                   |
| Backend      | Supabase: Postgres with RLS, Auth, Storage, Edge Functions (Deno)                      |
| AI           | Claude through the official Anthropic SDK, called only from an Edge Function           |
| Food data    | USDA FoodData Central, Open Food Facts                                                 |
| Testing      | Jest, React Native Testing Library, Playwright (web end-to-end), SQL tests on Supabase |
| Builds       | EAS Build (cloud) or Android Studio / Xcode (local)                                    |

## Architecture

```
┌──────────── App (React Native / Expo) ────────────┐        ┌──────── Supabase ────────┐
│ Screens (src/app) → feature modules (src/features)│        │ Postgres + RLS           │
│ TanStack Query ↔ encrypted SQLite (local first)   │──sync──│ Auth (email/Google/Apple)│
│ Sync engine: push changes, pull by server time    │        │ Storage (private buckets)│
└───────────────────────────────────────────────────┘        │ Edge Functions:          │
                                                             │  foods → USDA / OFF      │
                                                             │  ai-coach → Claude       │
                                                             │  export-data             │
                                                             │  delete-account          │
                                                             └──────────────────────────┘
```

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/SECURITY.md](docs/SECURITY.md).

## Getting started

You need Node **22.13 or later** (24 LTS recommended) and npm. For a local backend you also need
Docker; the Supabase CLI comes with the project's dependencies.

```bash
git clone https://github.com/chaind10/FormFitness.git
```

```bash
cd FormFitness
```

```bash
npm install
```

### Try it without a backend

With no Supabase settings, development builds run in **device-only mode**. Data stays on the
device, and the welcome screen offers "Continue on this device".

```bash
npx expo start --web
```

### Run on a phone

The app needs native features that Expo Go doesn't have (an encrypted database and its own
`form://` link scheme), so build the app itself:

```bash
npm run android
```

Or build in the cloud with EAS. Step-by-step guides for Android Studio, Xcode and EAS are in
[docs/DEVICES.md](docs/DEVICES.md). The `ios/` and `android/` folders are generated; never edit them
by hand.

## Backend setup

### Hosted Supabase (production)

```bash
npx supabase link --project-ref <your-project-ref>
```

```bash
npx supabase db push --remote
```

```bash
npx supabase functions deploy foods export-data delete-account ai-coach --use-api
```

```bash
npx supabase secrets set USDA_API_KEY=<your-key> OFF_USER_AGENT="FORM/1.0 (you@example.com)"
```

Copy `.env.example` to `.env.local` and fill in your project URL and **anon** key. The app refuses
service-role or secret keys.

To turn on the AI coach, Google and Apple sign-in, and a real email sender, follow
[docs/SETUP_AI_AND_SIGN_IN.md](docs/SETUP_AI_AND_SIGN_IN.md). The AI coach switches on when the
`ANTHROPIC_API_KEY` secret is set.

### Local Supabase (development)

```bash
npx supabase start
```

```bash
npx supabase db reset
```

```bash
npx supabase functions serve
```

Put the URL and anon key that `npx supabase status` prints into `.env.local`, then run
`npx expo start`.

## Scripts and testing

| Command             | What it does                                                                           |
| ------------------- | -------------------------------------------------------------------------------------- |
| `npm run verify`    | Typecheck, lint and tests. Run it before every commit.                                 |
| `npm run typecheck` | TypeScript in strict mode.                                                             |
| `npm run lint`      | ESLint.                                                                                |
| `npm test`          | Unit and integration tests (Jest).                                                     |
| `npm run test:db`   | RLS, constraint, trigger, storage and Edge Function tests on the local Supabase stack. |
| `npm run test:e2e`  | Builds the web app and drives it in Chromium under the production CSP.                 |
| `npm run build:web` | Exports the web app to `dist/` with its security headers.                              |

What each suite covers: [docs/TESTING.md](docs/TESTING.md).

## Project layout

```
src/app/            Routes only (Expo Router). Every file is a screen.
src/features/       Feature modules: auth, onboarding, dashboard, workouts, exercises,
                    nutrition, progress, goals, profile, ai-coach, legal, app-shell.
src/components/     Shared UI: design-system primitives, forms, charts.
src/services/       Database, sync, Supabase client, notifications, storage.
src/theme/          Design tokens and the theme provider.
src/utils/          Pure helpers: dates, units, numbers, text safety, errors, links.
supabase/           Migrations, Edge Functions and their shared, tested logic.
tests/              Jest unit and integration tests.
scripts/            Database and end-to-end tests, catalog SQL, icons, web headers.
docs/               Architecture, security, testing, devices, setup, release, roadmap.
```

## Design

Dark theme by default, with an accessible light theme that follows the system or the person's
choice.

| Role                  | Colour    |
| --------------------- | --------- |
| Background            | `#101211` |
| Surface               | `#1C201C` |
| Lime: actions, growth | `#C8F86B` |
| Blue: hydration, fat  | `#8BC8ED` |
| Purple: protein       | `#C6A5FF` |
| Orange: carbs, awards | `#FFB66B` |

Inter type, an 8-point grid and 44-point touch targets. Screens follow the Figma designs, and the
few differences are listed in the [roadmap](docs/ROADMAP.md).

## Final steps to release

**1. Get it running on your phone**

1. Install Node 24 LTS.
2. Rebuild in Android Studio (release variant) and install it on your phone.
3. Sign up with email and confirm from the email link.

**2. Turn on the AI coach**

1. Create a key at platform.claude.com, add billing and set a monthly spend limit.
2. Save it as a Supabase secret: `npx supabase secrets set ANTHROPIC_API_KEY=<your-key>`.
3. In Coach, type a question and turn on AI answers.

**3. Sign-in providers** ([guide](docs/SETUP_AI_AND_SIGN_IN.md))

1. **Email:** set up a sender (Resend or Postmark) in Supabase's SMTP settings.
2. **Google:** create a Web OAuth client and add it to Supabase.
3. **Apple:** needs an Apple Developer membership. Add a Services ID and key to Supabase, and
   renew the secret every 6 months.

**4. Before real users**

1. Upgrade Supabase to Pro so the project doesn't pause.
2. Publish a privacy policy and terms page.
3. Get the exercise demos reviewed by a qualified coach or physiotherapist.

**5. Release**

1. **Android:** a Google Play developer account, then an EAS build and a closed test with 12
   testers for 14 days.
2. **iPhone:** an EAS build, then TestFlight.
3. Fill in the store privacy forms, the age rating (13+) and screenshots.

The full checklist is in [docs/RELEASE.md](docs/RELEASE.md).

## Documentation

- [Architecture](docs/ARCHITECTURE.md): layers, local-first data and sync, navigation, theming.
- [Security](docs/SECURITY.md): threat model, controls and production lockdown.
- [Testing](docs/TESTING.md): what each test suite covers and how to run it.
- [AI coach and sign-in setup](docs/SETUP_AI_AND_SIGN_IN.md): Claude key, Google, Apple, email.
- [Running on devices](docs/DEVICES.md): Android and iPhone builds, in the cloud or locally.
- [Release checklist](docs/RELEASE.md): everything to do before a store submission.
- [Data sources](docs/DATA_SOURCES.md): food databases, licences and attribution.
- [Exercise media](docs/EXERCISE_MEDIA.md): licensing and the required anatomy review.
- [Assets](docs/ASSETS.md): icons, artwork and image licensing.
- [Roadmap](docs/ROADMAP.md): what isn't built yet, and where the app differs from the designs.
