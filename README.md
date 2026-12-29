# FORM

**A fitness and nutrition app with an AI coach.** Track workouts, log food, see your progress
and get coaching, on Android, iOS and the web.

FORM works offline. Your data is saved on your device and syncs to the cloud when you sign in.

## Features

- **Today:** daily rings for calories, protein and water, today's workout and a coaching tip.
- **Train:** workout programs, a routine builder, 66 exercises with animated demos, a rest timer
  and workout history.
- **Nutrition:** a food diary, food search (USDA and Open Food Facts), barcode scanning, recipes
  and water tracking.
- **Progress:** charts for weight, consistency, training volume and personal records.
- **Coach:** workout analysis and tips from your own logs, plus AI answers to your questions,
  powered by Claude.

## Built with

React Native · Expo · TypeScript · Supabase (Postgres, Auth, Edge Functions) · SQLite · Claude API ·
Jest · Playwright

## Run it locally

You need [Node.js](https://nodejs.org) 22.13 or later.

```bash
git clone https://github.com/chaind10/FormFitness.git
```

```bash
cd FormFitness
```

```bash
npm install
```

```bash
npx expo start --web
```

This opens the app in your browser in device-only mode, with no account or backend needed.

To run it on an Android phone, use `npm run android`. To connect your own backend, see
[docs/DEVICES.md](docs/DEVICES.md).

## Tests

```bash
npm run verify
```

This runs the type-check, the linter and over 2,000 tests.

## Security and privacy

- Your data is encrypted on the device, and each user can only read their own data on the server.
- API keys stay on the server and are never in the app.
- The AI coach asks before it sends anything. It never sees your name or email, and health or
  crisis questions are always answered on your device instead of by the AI.

## More

- [Architecture](docs/ARCHITECTURE.md)
- [Security](docs/SECURITY.md)
- [Running on devices](docs/DEVICES.md)
- [AI coach and sign-in setup](docs/SETUP_AI_AND_SIGN_IN.md)
- [Release checklist](docs/RELEASE.md)
- [Roadmap](docs/ROADMAP.md)
