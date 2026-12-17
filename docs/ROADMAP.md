# Roadmap

What this first version leaves out, in rough priority order. Each item says what already exists
and what it still needs. Release work that isn't a feature (accounts, backend deployment, store
listings) is in the [release checklist](RELEASE.md).

**Priorities**

- **P1**: the next iteration. Nothing outside the codebase is needed.
- **P2**: waits on an outside account, a provider, licensed media or a product decision.
- **P3**: later.

## Features from the brief that aren't built yet

| Priority | Feature                         | What exists                                                                                                                                                                                                                                                                                                                                                                                                                                                              | What it needs                                                                                                                                                                                                                                |
| -------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1       | Photos                          | Avatar photos. Private `meal-photos` and `progress-photos` storage buckets with row-level security. Foods and meals show drawn illustrations where the designs show photos.                                                                                                                                                                                                                                                                                              | Meal, food and recipe photos and progress photos: picking, resizing, removing location data before upload, and private signed links. Keep the illustrations as the fallback.                                                                 |
| P2       | AI coach chat                   | The Coach screen from the designs: "Analyze my workout", suggested questions and the disclaimer. Answers are worked out on the device from the person's logs, with references and limitations, and questions about pain, medication, eating disorders or crisis are passed to professionals or helplines. The `ai-coach` Edge Function has request size limits, safety instructions for the model and tests; it answers `503 ai_not_configured` until a provider is set. | A language-model provider for free-form questions. Its key goes in Edge Function secrets, never in the app. Also a per-user rate limit and cost cap, and an evaluation set that includes the safety cases the on-device answers cover today. |
| P2       | AI meal photo recognition       | Barcode scanning, search, custom foods.                                                                                                                                                                                                                                                                                                                                                                                                                                  | The same provider, "Take photo" and "Upload from gallery" in Add food, and the "Review your photo" screen. A person confirms every food and portion before it's logged.                                                                      |
| P2       | Apple Health and Health Connect | Steps, sleep and recovery widgets that say "coming later". "Connected devices" in Profile says syncing isn't available yet.                                                                                                                                                                                                                                                                                                                                              | A HealthKit and Health Connect module with a config plugin, permission screens, reading steps, sleep and weight, writing workouts, the "Connected devices" screen, and the store review justification.                                       |
| P2       | Remote push notifications       | Local reminders and the rest-timer notification.                                                                                                                                                                                                                                                                                                                                                                                                                         | An APNs key and FCM credentials in EAS, a table of device tokens, and a server-side sender (an Edge Function on a schedule).                                                                                                                 |
| P2       | Subscriptions                   | The `user_entitlements` table, which only the server can write.                                                                                                                                                                                                                                                                                                                                                                                                          | App Store and Play billing, server-side receipt checks that write entitlements, a paywall, and "Restore purchases".                                                                                                                          |
| P2       | Exercise demonstration sign-off | Animated start, end and motion demos for all 66 exercises, shown in development and preview builds with an "Awaiting coach review" badge. The welcome screen's squat follows the same rule.                                                                                                                                                                                                                                                                              | A qualified coach or physiotherapist to check each demo and sign it off; production builds show only signed-off demos. See [EXERCISE_MEDIA.md](EXERCISE_MEDIA.md).                                                                           |
| P3       | Multi-week programs             | Four weekly programs (full body, upper / lower, push / pull / legs, bodyweight at home) that schedule their routines, "Start today's workout" on Today and Train, and per-exercise progression suggestions.                                                                                                                                                                                                                                                              | Plans that change week to week: phases, deload weeks and program-wide progression rules.                                                                                                                                                     |

## Where the app differs from the Figma designs

Every screen in the Figma file is built and uses its colours, with carbs in orange and fat in blue.
These differences remain, each for a reason:

- **Photos are drawn.** Food and meal photos, and the photo header on a food, are drawn food
  illustrations (original work, no licensing needed). Real photos wait for the Photos feature above.
- **Exercise imagery is drawn and animated.** Each exercise shows its start and end positions, with
  a "Motion demo" to play the movement. Production builds hide a demo until a qualified reviewer
  signs it off, so before sign-off they show the written steps instead (see
  [EXERCISE_MEDIA.md](EXERCISE_MEDIA.md)). The welcome screen's figure falls back to the progress
  rings in the same way.
- **No "Verified database entry" badge.** Food detail names its source instead ("Source: USDA
  FoodData Central (public domain)"); calling an entry verified would need a verification process.
- **Sign in with Apple** uses Apple's own button on iOS, as Apple's guidelines require.
- **Profile** opens from the header avatar and sits above the tabs, so it has a close button where
  the avatar was. "Connected devices" explains that health syncing isn't available yet, and the
  rest of the settings (targets, notifications, the Today screen, meal names, account, sync, legal
  and sign-out) are under "More settings".
- **Progress** keeps "Log weight" and "Measurements" on the body weight card, because that's where
  weight is logged. The volume change is left out until the person has a full earlier period to
  compare with, and the weekly chart starts the week their history does.
- **Coach** answers the questions it lists, and "Analyze my workout", from the person's own logs.
  Free-form questions need the AI provider above, so other questions get a list of what it can
  answer.
- **The "form." wordmark** is set in Inter Bold. Swap in the logo file if the design file's
  lettering differs.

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
