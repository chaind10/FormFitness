# Running FORM on Android and iOS devices

FORM runs as its own development build, not in Expo Go. Expo Go can't provide the encrypted
database (SQLCipher) or FORM's `form://` link scheme for sign-in.

There are two ways to get a build onto a phone:

- **Cloud builds with EAS** (recommended). Expo's servers build the app, so you don't need Xcode
  or Android Studio. Works from Windows, macOS or Linux.
- **Local builds.** You build on your own computer. iOS needs a Mac with Xcode.

Either way, the build is installed once. After that, your computer serves the JavaScript and
changes appear on the phone as you save.

## What you need

|                    | Android                        | iPhone                                                                       |
| ------------------ | ------------------------------ | ---------------------------------------------------------------------------- |
| Cloud build (EAS)  | A free Expo account            | A free Expo account and a paid Apple Developer Program membership            |
| Local build        | Android Studio and a USB cable | A Mac with Xcode, a USB cable, and a paid Apple Developer Program membership |
| Simulator/emulator | Android Studio                 | A Mac with Xcode (no Apple membership needed)                                |

For all of them: Git and Node 22.13 or newer (or 24.3 or newer).

A free Apple ID can't sign FORM for a real iPhone, because the app uses Sign in with Apple and
push notifications, which need a paid membership.

## 1. Get the code

```bash
git clone https://github.com/chaind10/FormFitness.git
```

```bash
cd FormFitness
```

```bash
npm install
```

## 2. Choose a backend

**Device only (quickest).** Don't create `.env.local`, or leave the Supabase values empty. The
welcome screen then shows "Continue on this device" and everything stays on the phone. There's no
account and no sync, and food search covers the 59 built-in foods. Online search and barcode
lookups need a backend.

**A hosted Supabase project (best for phones).** Create a project at supabase.com (the free plan is
enough for testing), then run:

```bash
npx supabase login
```

```bash
npx supabase link --project-ref <your-project-ref>
```

```bash
npx supabase db push
```

```bash
npx supabase functions deploy foods export-data delete-account ai-coach
```

```bash
npx supabase secrets set USDA_API_KEY=<your-key> OFF_USER_AGENT="FORM/1.0 (contact@example.com)"
```

The USDA key is free from api.data.gov; see [DATA_SOURCES.md](DATA_SOURCES.md). Put a real contact
address in `OFF_USER_AGENT`: Open Food Facts asks apps to identify themselves.

In the Supabase dashboard, under Authentication, then URL Configuration, add the redirect URLs
`form://auth/callback` and `form://auth/reset-password`. Without them, confirmation and reset
emails can't open the app.

To turn on the AI coach, Google and Apple sign-in, and a real email sender, follow
[SETUP_AI_AND_SIGN_IN.md](SETUP_AI_AND_SIGN_IN.md).

Then copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

In `.env.local`, set `EXPO_PUBLIC_SUPABASE_URL` (`https://<ref>.supabase.co`) and
`EXPO_PUBLIC_SUPABASE_ANON_KEY` (the **anon** or publishable key). Never use the service-role or
secret key: the app refuses to start with one, and it must never ship in an app.

**Supabase on your computer.** `npx supabase start` runs the whole backend in Docker (see the
[README](../README.md#run-with-a-local-backend)). This works best with the iOS Simulator, the
Android emulator and the web build. In `.env.local`, set the anon key that `npx supabase status`
prints, and set `EXPO_PUBLIC_SUPABASE_URL` to an address the device can reach:

- iOS Simulator: `http://127.0.0.1:54321`
- Android emulator: `http://10.0.2.2:54321`
- Phone on the same Wi-Fi: `http://<your computer's IP>:54321`, for example
  `http://192.168.1.20:54321`. Your computer's firewall must allow the connection.

Plain HTTP is accepted only for these local addresses (localhost, 127.0.0.1, 10.0.2.2, 192.168.x.x
and 10.x.x.x), and never in production builds. On a phone, the local stack's confirmation emails
link to 127.0.0.1, which the phone can't open. Use a hosted project when you test sign-up on a
phone.

## 3. Build in the cloud with EAS

### One-time setup

```bash
npx eas-cli@latest login
```

```bash
npx eas-cli@latest init
```

`init` creates the project on expo.dev and prints its ID. FORM's `app.config.ts` is code, so EAS
can't save the ID into it. Instead, add the ID to the `env` of each build profile in `eas.json`:

```json
"development": {
  "developmentClient": true,
  "distribution": "internal",
  "env": { "EXPO_PUBLIC_APP_ENV": "development", "EAS_PROJECT_ID": "<your-project-id>" }
}
```

Do the same in `preview` and `production`. The ID isn't secret. For other EAS commands, also set it
in your terminal: `export EAS_PROJECT_ID=<your-project-id>` on macOS and Linux, or
`$env:EAS_PROJECT_ID="<your-project-id>"` in PowerShell.

**Bundle identifier.** FORM uses `app.form.fitness`, plus `.development` or `.preview` for test
builds. An identifier can belong to only one Apple developer team, so if it's taken, choose your
own (for example `com.yourname.form`). Add `"FORM_BUNDLE_ID": "com.yourname.form"` next to
`EAS_PROJECT_ID` in each profile, and the same line (`FORM_BUNDLE_ID=com.yourname.form`) to
`.env.local` for local builds.

### Android

```bash
npx eas-cli@latest build --profile development --platform android
```

The first build creates a signing key for you; accept it. When the build finishes, open the link
it prints (or scan its QR code) on the phone, download the APK, and install it. Android asks you to
allow your browser to install apps.

### iPhone

Register the iPhone once:

```bash
npx eas-cli@latest device:create
```

Open the link on the iPhone and install the profile it offers. Then build:

```bash
npx eas-cli@latest build --profile development --platform ios
```

Sign in with your Apple developer account when asked. EAS creates the certificates and a
provisioning profile that includes your registered devices. Install the build from the link or QR
code on the iPhone.

On iOS 16 and later, turn on Developer Mode before the first launch: Settings, then Privacy &
Security, then Developer Mode. The phone restarts.

### Run it

```bash
npx expo start
```

Keep the phone and the computer on the same Wi-Fi. Scan the QR code in the terminal: on an iPhone
with the Camera app, on Android with the QR scanner in **FORM (development)**. The app opens and
loads the JavaScript from your computer.

If the phone can't reach the computer (guest or office Wi-Fi often blocks this), use a tunnel:

```bash
npx expo start --tunnel
```

Rebuild only when the native side changes: a new package with native code, or a change to
`app.config.ts`. Everything else reloads from your computer.

## 4. Build on your computer

These commands generate the `ios/` and `android/` folders. Never edit them by hand; they're
rebuilt from `app.config.ts`.

### Android

1. Install Android Studio with an Android SDK. If the command below can't find the SDK, set
   `ANDROID_HOME` to the SDK folder Android Studio shows under Settings, then Android SDK.
2. On the phone, turn on Developer options (tap Build number seven times in About phone), then USB
   debugging.
3. Connect the phone by USB and allow the computer when the phone asks.

```bash
npx expo run:android --device
```

Choose the phone from the list. The command builds the app, installs it and starts the server. For
the emulator, start one from Android Studio's Device Manager and run `npx expo run:android`.

### iPhone (Mac only)

1. Install Xcode from the App Store and open it once.
2. In Xcode, open Settings, then Accounts, and sign in with the Apple ID of your paid developer
   team.
3. Connect the iPhone by cable, tap Trust on the phone, and turn on Developer Mode (see above).

```bash
npx expo run:ios --device
```

Choose the phone, and your team when asked. If it reports that CocoaPods is missing, install it
with Homebrew (`brew install cocoapods`) and run the command again. For the Simulator, which needs
no Apple account, run `npx expo run:ios`.

## 5. Share a build with testers

Preview builds include the JavaScript, so they run without your computer:

```bash
npx eas-cli@latest build --profile preview --platform android
```

```bash
npx eas-cli@latest build --profile preview --platform ios
```

- EAS builds don't see your `.env.local`. Add `EXPO_PUBLIC_SUPABASE_URL` and
  `EXPO_PUBLIC_SUPABASE_ANON_KEY` as EAS environment variables for the `preview` environment (on
  expo.dev, in your project's Environment variables page, or with `npx eas-cli@latest env:create`).
  Without them, the preview build runs in device-only mode.
- Use an HTTPS Supabase URL for preview builds. Android blocks plain HTTP outside development
  builds.
- Android: anyone with the link can install the APK.
- iPhone: register each tester's iPhone with `device:create` before you build. For more testers,
  use TestFlight: a production build plus `eas submit` (see [RELEASE.md](RELEASE.md)).

Before you share a build, go through the device checks in section 6, Quality gates, of
[RELEASE.md](RELEASE.md). They cover what automated tests can't: notifications with the screen
locked, offline use, VoiceOver and TalkBack, and small screens.

## Troubleshooting

| What you see                                                | What to do                                                                                                                                       |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Expo Go shows an error                                      | Use the FORM development build; Expo Go can't run FORM.                                                                                          |
| The app can't connect to the development server             | Put the phone and the computer on the same Wi-Fi, or run `npx expo start --tunnel`.                                                              |
| "Continue on this device" appears although you set Supabase | For development builds, restart with `npx expo start --clear` after editing `.env.local`. For preview builds, set the EAS environment variables. |
| "The Supabase URL must use HTTPS"                           | Plain HTTP works only for local network addresses in non-production builds. Use the `https://` project URL.                                      |
| "A privileged Supabase key was found"                       | You used the service-role or secret key. Use the anon or publishable key.                                                                        |
| The iOS build fails on signing or capabilities              | Use a paid Apple Developer Program team; a free Apple ID can't sign Sign in with Apple or push notifications.                                    |
| The bundle identifier is not available                      | Set `FORM_BUNDLE_ID` to an identifier you own (see One-time setup).                                                                              |
| Confirmation or reset emails don't open the app             | Add `form://auth/callback` and `form://auth/reset-password` to the redirect URLs in Supabase.                                                    |
| The iPhone won't open the app                               | Turn on Developer Mode (iOS 16 and later). If you registered the iPhone after the build was made, build again.                                   |
