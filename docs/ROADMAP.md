# Roadmap

What this first version leaves out, in rough priority order. Each item says what already exists
and what it still needs. Release work that isn't a feature (accounts, backend deployment, store
listings) is in the [release checklist](RELEASE.md).

**Priorities**

- **P1**: the next iteration. Nothing outside the codebase is needed.
- **P2**: waits on an outside account, a provider, licensed media or a product decision.
- **P3**: later.

## Features from the brief that aren't built yet

| Priority | Feature                                | What exists                                                                                                                                                                                  | What it needs                                                                                                                                                                                                                    |
| -------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1       | Training programs                      | Routines, 9 starter routines, workout history.                                                                                                                                               | Multi-week plans ("Upper / Lower split · 4 days a week · Intermediate"), a weekly schedule, progression rules, and "Start today's workout" on Today and Train.                                                                   |
| P1       | Focused active-workout view            | A list of every exercise, the rest timer, previous performance, supersets, set types in a sheet.                                                                                             | The one-exercise view from the designs: "02 / 06", Start / Rest / End controls, a visible set-type column (normal, drop, failure, warm-up), "Previous" and "Goal" lines, and an "Up next" list. Keep the list view as an option. |
| P1       | Photos                                 | Avatar photos. Private `meal-photos` and `progress-photos` storage buckets with row-level security.                                                                                          | Meal, food and recipe photos and progress photos: picking, resizing, removing location data before upload, and private signed links.                                                                                             |
| P1       | Daily micronutrients                   | Micronutrients per food, where the database has them.                                                                                                                                        | A daily total with "View micronutrients" on the Nutrition tab. Unknown values must stay unknown, never zero.                                                                                                                     |
| P2       | AI coach chat and "Analyze my workout" | The `ai-coach` Edge Function with request size limits, safety instructions for the model, and tests. It answers `503 ai_not_configured` until a provider is set. Rule-based tips work today. | A language-model provider. Its key goes in Edge Function secrets, never in the app. Also a per-user rate limit and cost cap, an evaluation set, and the chat screen with suggested prompts and the disclaimer.                   |
| P2       | AI meal photo recognition              | Barcode scanning, search, custom foods.                                                                                                                                                      | The same provider, "Take photo" and "Upload from gallery" in Add food, and the "Review your photo" screen. A person confirms every food and portion before it's logged.                                                          |
| P2       | Apple Health and Health Connect        | Steps, sleep and recovery widgets that say "coming later".                                                                                                                                   | A HealthKit and Health Connect module with a config plugin, permission screens, reading steps, sleep and weight, writing workouts, "Connected devices" in Profile, and the store review justification.                           |
| P2       | Remote push notifications              | Local reminders and the rest-timer notification.                                                                                                                                             | An APNs key and FCM credentials in EAS, a table of device tokens, and a server-side sender (an Edge Function on a schedule).                                                                                                     |
| P2       | Subscriptions                          | The `user_entitlements` table, which only the server can write.                                                                                                                              | App Store and Play billing, server-side receipt checks that write entitlements, a paywall, and "Restore purchases".                                                                                                              |
| P2       | Exercise demonstrations                | 66 exercises with written steps, muscles and equipment.                                                                                                                                      | Licensed start and end position images and motion demos. A qualified person must review each one for anatomical accuracy first; see [EXERCISE_MEDIA.md](EXERCISE_MEDIA.md).                                                      |

## Matching the Figma designs

Found by comparing the app with the Figma screens. Most are small, except where marked
_(needs a feature above)_.

**Everywhere**

- The lowercase "form." wordmark in the headers and on the welcome screen. Needs the logo file
  from the design file.
- Screen titles end with a full stop in the designs ("Train.", "Create a food.").
- **Macro colours disagree.** The designs use orange for carbs and blue for fat; the app uses blue
  for carbs and orange for fat. Pick one and apply it to every bar, ring and chart.

**Welcome and onboarding**

- Welcome: a photo hero (needs a licensed photo; see [ASSETS.md](ASSETS.md)), "self starts here."
  in lime, the buttons in the order Google, Apple, email, and "Already have an account? Sign in".
- Onboarding: a three-part progress bar with "Back" and "STEP 1 OF 3", two-tone headlines, four
  goal cards plus a "Not sure yet? You can explore first." link (the app shows five cards), and
  "Skip for now" on step 1.

**Today**

- The goal ("Lean bulk") under the greeting.
- "+ Water" and "+ Food" buttons inside the rings card.
- A lime "Today's training" card.
- Check marks on finished days in the week strip.

**Train**

- A "Current program" card _(needs programs)_.
- A large "Explore exercise library" button.
- The focused workout view _(see above)_.

**Nutrition**

- "Lean bulk · Daily food diary" under the title.
- Calories and an Edit action on each meal.
- Meal photos _(needs photos)_.
- "View micronutrients" _(needs the daily total)_.
- An "+ Add food" button at the bottom of the diary.

**Add food, food detail, create food and recipe**

- Add food: food thumbnails, an "Add" button on recent foods, a "Create recipe" shortcut, and photo
  logging _(needs AI)_.
- Food detail: a photo header with "Change photo", a "Verified database entry" badge, and "Save as
  custom food".
- Create food and create recipe: an optional photo.

**Progress**

- Ranges 1W, 1M, 3M and 1Y (the app has 1M, 3M, 6M and 1Y).
- A consistency ring ("14 of 16 sessions").
- An orange streak card with bars.
- A purple training-volume tile with the change in percent.
- Personal records as a list.

**Coach**

- The chat screen with suggested prompts and the disclaimer _(needs AI)_.

**Profile**

- "Connected devices" _(needs Health)_.
- A "Hide calories and weight" switch at the top level (the app has it under Privacy and data).
- "Units & accessibility" as a section name.
- The sign-in method under the account ("Google account · Synced").

## Platform and quality

| Priority | Item                         | Notes                                                                                                                                                                  |
| -------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1       | Continuous integration       | Run lint, typecheck, Jest, the database tests and the web end-to-end tests on every push (GitHub Actions). There is no CI yet.                                         |
| P1       | Native end-to-end tests      | The end-to-end suite runs on the web build. Add device flows (onboarding, logging a set, food, offline then sync) on an iOS Simulator and an Android emulator.         |
| P1       | Accessibility pass on phones | VoiceOver and TalkBack through every flow, and the largest text sizes. The automated checks can't cover this.                                                          |
| P2       | Over-the-air updates         | EAS Update, with a runtime version policy and a channel per build profile, to ship JavaScript fixes without a store release.                                           |
| P2       | Crash reporting              | A crash reporter that removes personal data before sending, plus the privacy manifest and store privacy answers to match. Nothing is collected today.                  |
| P2       | Two-step sign-in             | TOTP two-factor authentication (Supabase supports it), then passkeys.                                                                                                  |
| P2       | Bigger offline food list     | Search works offline for 59 reference foods. Ship a larger public-domain set, or cache recent results.                                                                 |
| P3       | Translations                 | All text is English; dates and numbers already follow the device's locale. Needs extracted strings, translations, a right-to-left check and translated store listings. |
| P3       | Tablet and landscape         | iPad is allowed, but the layouts are phone-first.                                                                                                                      |
| P3       | Widgets and watch apps       | Home-screen widgets for the rings, a Live Activity for the rest timer, Apple Watch and Wear OS.                                                                        |
| P3       | Import                       | Bring in workouts and food logs from other apps (CSV). Export already works.                                                                                           |
| P3       | Smarter sync merges          | Sync keeps the most recent edit of each row, so two offline edits to the same entry keep the later one. Merge field by field instead.                                  |

## Known limitations of this version

- On the narrowest phones (320 points wide), the "Working sets" label ends in an ellipsis and the
  quick water buttons wrap onto two lines. Nothing runs off the screen.
- In the web build, a number too wide for its tile ends in an ellipsis. On iOS and Android the text
  shrinks to fit.
- Search covers 59 foods without the backend. Online search and barcode lookups need the `foods`
  Edge Function.
- `npm audit` reports moderate advisories in build tooling only. Don't run `npm audit fix --force`;
  see [SECURITY.md](SECURITY.md).
