# Release checklist

Work through this before the first store submission, and repeat the marked (↻) items for every
release.

## 1. Accounts and projects

- [ ] Apple Developer Program and Google Play Console accounts.
- [ ] EAS project: `npx eas-cli@latest init`, then set `EAS_PROJECT_ID` (build-time only) so
      `app.config.ts` links it. Push notifications need this.
- [ ] Production Supabase project in a region close to your users, with point-in-time recovery
      (backups) on.
- [ ] Choose the final bundle id and set `FORM_BUNDLE_ID` if it isn't `app.form.fitness`.

## 2. Backend

- [ ] Link and migrate: `npx supabase link --project-ref <ref>`, then `npx supabase db push`. ↻
- [ ] Deploy functions: `npx supabase functions deploy foods export-data delete-account ai-coach`. ↻
- [ ] Secrets: `USDA_API_KEY`, `OFF_USER_AGENT` (with a contact), and `ALLOWED_ORIGINS` if you
      host the web app. See [SECURITY.md](SECURITY.md#secrets).
- [ ] Auth: complete the [production lockdown](SECURITY.md#production-lockdown): exact redirect
      URLs (no `exp://**` or localhost), real SMTP, CAPTCHA, leaked-password protection.
- [ ] Sign in with Apple: Services ID, key and team id in the Supabase Apple provider. The app
      uses native Apple sign-in on iOS.
- [ ] Google: OAuth clients for iOS, Android and web in the Supabase Google provider.
- [ ] Email templates: brand the confirmation, reset and email-change emails. Their links must use
      `form://auth/callback` or `form://auth/reset-password`.

## 3. App configuration (EAS environment variables)

- [ ] `EXPO_PUBLIC_APP_ENV=production` (set by the `production` profile in `eas.json`).
- [ ] `EXPO_PUBLIC_SUPABASE_URL` (HTTPS) and `EXPO_PUBLIC_SUPABASE_ANON_KEY` (the anon or
      publishable key, never the service-role key; the app refuses to start with one).
- [ ] `EXPO_PUBLIC_TERMS_URL` and `EXPO_PUBLIC_PRIVACY_URL`: HTTPS links to the published
      documents.
- [ ] Remote push (optional; local reminders and the rest timer already work): an APNs key and FCM
      credentials in EAS, then a server-side sender.

## 4. Legal and store compliance

- [ ] Lawyer-reviewed Terms of Use and Privacy Policy, published at the URLs above. The in-app
      summaries (`src/features/legal/content.ts`) must match what they say.
- [ ] App Store privacy details and the Google Play Data safety form. Data collected: email and
      name (account), health and fitness data (weight, measurements, food, workouts), photos only if
      the person adds them. None of it is used for tracking or advertising.
- [ ] Account deletion is available in the app (Profile → Privacy and data → Delete my account), as both stores
      require. It erases the account, its rows and its files.
- [ ] Sign in with Apple is offered wherever Google sign-in is (App Store guideline 4.8).
- [ ] Age: FORM refuses people under 13 and never sets calorie deficits for anyone under 18. Set
      the store age rating and Google Play target audience to match (13+).
- [ ] Health claims: copy stays informational; a registered dietitian has reviewed the target logic
      and coaching text ([DATA_SOURCES.md](DATA_SOURCES.md#nutrition-and-health-content)).
- [ ] A published security contact ([SECURITY.md](SECURITY.md#reporting-a-vulnerability)).

## 5. Content

- [ ] Spot-check the bundled reference foods against FoodData Central. ↻
- [ ] Exercise media: only licensed assets that a qualified reviewer has signed off
      ([EXERCISE_MEDIA.md](EXERCISE_MEDIA.md)). ↻
- [ ] Compare every screen with the Figma designs; they were not available while the app was
      built.
- [ ] Third-party notices for open-source dependencies ([ASSETS.md](ASSETS.md#third-party-notices)).
- [ ] Store screenshots and text taken from the real app.

## 6. Quality gates ↻

- [ ] `npm run verify` passes (typecheck, lint, Jest).
- [ ] `npm run test:db` passes on a freshly reset local stack, with `supabase functions serve`
      running.
- [ ] `npm run test:e2e` passes.
- [ ] `npm audit --omit=dev` has nothing high or critical
      ([SECURITY.md](SECURITY.md#dependencies)).
- [ ] On a physical iPhone and Android phone (preview build):
  - [ ] sign up, confirm email from the link, sign in with Apple and with Google, reset a password;
  - [ ] onboarding; Today rings; log food by search and by barcode; water; copy a meal;
  - [ ] a full workout with the screen locked during rest (notification, haptics), minimise and
        resume, finish, history and records;
  - [ ] airplane mode: log everything, then reconnect and confirm a second device receives it;
  - [ ] sign out with unsynced changes (warning shown), sign back in;
  - [ ] export data; delete a test account;
  - [ ] VoiceOver and TalkBack, the largest text size, reduced motion, light and dark themes;
  - [ ] Android back button and predictive back gesture; small screens (iPhone SE) and tablets.
- [ ] Cold start time and scrolling on a low-end Android device.

## 7. Build and submit ↻

```bash
npx eas-cli@latest build --profile production --platform all
```

```bash
npx eas-cli@latest submit --profile production --platform all
```

Bump nothing by hand: `eas.json` uses remote versioning with `autoIncrement`.

## 8. Web (optional) ↻

- [ ] `npm run build:web` with the production `EXPO_PUBLIC_*` values, then deploy `dist/`. The
      generated `dist/_headers` carries the security headers (Netlify and Cloudflare Pages read it;
      for other hosts, copy `node scripts/web-headers.js --print`).
- [ ] Add the web callback URLs to the Auth redirect allow-list and the origin to
      `ALLOWED_ORIGINS`.

## After release

- [ ] Watch Supabase logs (Edge Function errors, auth) and database health.
- [ ] Crash reporting isn't built in. If you add it, scrub personal and health data before anything
      leaves the device, and disclose it in the privacy policy.
