# Testing

Three suites, from fastest to most realistic. Run `npm run verify` (typecheck, lint, Jest) before
every commit, and all three before a release.

## 1. Jest: unit and integration (`npm test`)

Runs in seconds with no device, network or server. Configured in `jest.config.js` (preset
`jest-expo/ios`, Reanimated's Jest resolver, an icon mock).

| Folder                                                 | Covers                                                                                                                                                                                                                                                     |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/unit/goals`                                     | Calorie and macro targets: BMR/TDEE, goal paces, the 1,200 kcal floor, under-13 refusal, no deficits or surpluses for under-18s, protein caps, extreme heights, weights and ages.                                                                          |
| `tests/unit/nutrition`                                 | Nutrient maths per serving and per recipe, portions, rounding, "remaining" text, hide-calories rendering, copying meals and days.                                                                                                                          |
| `tests/unit/workouts`                                  | Sets and volume, warm-ups, previous performance, records, the rest timer (long backgrounding, pause and resume, bounds), the active-workout store (races when closing), pickers.                                                                           |
| `tests/unit/progress`, `profile`, `dashboard`, `coach` | Trends, measurements, body input in both unit systems, reminders, meal slots, widgets, rings, sign-out wording, coaching rules.                                                                                                                            |
| `tests/unit/auth`, `config`                            | Sign-up, sign-in, OAuth (PKCE, Apple nonce, callback checks), linking, password and email changes, account deletion errors; environment validation (privileged keys, HTTPS); secure-storage chunking; web security headers.                                |
| `tests/unit/utils`                                     | Dates and time zones, units, numbers, unsafe text (control and bidi characters), link safety, friendly errors, initials.                                                                                                                                   |
| `tests/unit/shared`, `edge`                            | Edge Function logic: USDA and Open Food Facts normalisation, serving parsing, GTIN checksums, the food service, HTTP helpers, handlers, rate-limit wiring.                                                                                                 |
| `tests/unit/sync`, `services`                          | The Supabase remote store against real supabase-js with a fake `fetch` (URL encoding, cursor-filter injection, retries), notifications scheduling.                                                                                                         |
| `tests/integration/data`                               | Repositories on a real SQLite engine (sql.js); the sync engine against an in-memory server (conflicts, parking, pagination with shared timestamps, deletes); every table round-tripped phone → server → tablet; local export; hostile ids in food lookups. |

Edge cases are tested at both ends: empty, zero, negative, `NaN`, `Infinity`, huge values, the
limits themselves and one past them; leap days and daylight-saving changes; emoji and combining
characters; text with direction overrides; duplicate and out-of-order records; and concurrent
operations.

Testing Library v14 renders asynchronously: `await render(...)`, `await renderHook(...)`,
`await act(...)`. Elements hidden from screen readers need `{ includeHiddenElements: true }`.

## 2. Database and Edge Functions (`npm run test:db`)

Runs against the **local** Supabase stack and refuses any other URL. It creates two throwaway users
and checks, through the real APIs:

- row-level security: neither user can read, change, overwrite or take over the other's rows or
  files, and nobody can hard-delete;
- constraints and validation triggers: out-of-range numbers, malformed JSON documents, hidden
  characters in names;
- sync semantics: last write wins, server timestamps, tombstones, the keyset pull cursor;
- the catalog and private data: built-in exercises are read-only, custom ones private, the food cache,
  subscriptions and the rate limiter are out of reach;
- storage: private buckets, image types only, size limits, no access to other people's folders;
- Edge Functions (when `npx supabase functions serve` is running): sessions required, input
  validation, oversized bodies, the AI coach (not configured, per-user minute/hour/day limits, age check, provider failures, prompt and context sanitizing, reply handling), export and account deletion.
  Rate limiting is covered by the handler unit tests.

```bash
npx supabase start
```

```bash
npx supabase db reset
```

```bash
npx supabase functions serve
```

```bash
npm run test:db
```

## 3. Web end to end (`npm run test:e2e`)

Builds the web app in device-only mode, serves it with the production security headers, and drives
it in Chromium on a phone-sized screen: welcome copy, onboarding, the five tabs, quick logging that
survives a reload, an active workout hiding the tabs, minimise and discard, theme switching,
not-found and forged links. It fails on any uncaught error or Content-Security-Policy violation.

Install Playwright once with `npm install --no-save playwright && npx playwright install chromium`,
or point `E2E_CHROMIUM_PATH` at an installed Chromium. `E2E_SKIP_BUILD=1` reuses `dist/`.

## On devices

The automated suites don't cover native-only behaviour. Before each release, also check on a
physical iPhone and Android phone (development or preview build): sign in with Apple and Google,
email links opening the app, the camera barcode scanner, notifications and the rest timer in the
background, haptics, Dynamic Type at the largest sizes, VoiceOver and TalkBack, reduced motion,
and the predictive back gesture on Android. The full list is in [RELEASE.md](RELEASE.md).
