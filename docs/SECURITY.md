# Security

FORM holds health-adjacent personal data: body measurements, weight, food and training logs. The
rule is that a person can read and change only their own data, on their own devices, and nothing
private ships inside the app.

## Threat model

| Threat                                                             | Main defences                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Someone reads or changes another person's data through the API     | Row-level security on every table, ownership triggers, private storage with per-user folders. Tested in `npm run test:db`.                                                                                                                                                                                                                                    |
| A modified app sends invalid or hostile data                       | Postgres CHECK constraints and validation triggers on every column and JSON document. The server trusts nothing from the client.                                                                                                                                                                                                                              |
| Leaked secrets in the app bundle                                   | Only the publishable (anon) key ships. The app refuses to start with a service-role or secret key. Food API and AI keys live in Edge Function secrets.                                                                                                                                                                                                        |
| Stolen or lost phone, device backups                               | SQLCipher-encrypted database with a per-database key in the Keychain/Keystore. Auth session in SecureStore. Android backups disabled.                                                                                                                                                                                                                         |
| Account takeover                                                   | Supabase Auth with PKCE, email confirmation, 10+ character passwords, refresh-token rotation, rate limits. A new password needs the current one, an email change must be confirmed from both inboxes, and deleting the account needs a sign-in within the last 10 minutes.                                                                                    |
| Phishing through links                                             | Deep links are checked against known in-app paths. OAuth callbacks must match the app's own redirect URL.                                                                                                                                                                                                                                                     |
| Script injection on the web                                        | A strict Content-Security-Policy with no inline scripts and no eval, tested in a real browser. React escapes all rendered text.                                                                                                                                                                                                                               |
| Text that misleads (bidirectional overrides, invisible characters) | Names and free text are cleaned on the device and on the server (`utils/text.ts`, `private.clean_display_name`).                                                                                                                                                                                                                                              |
| Abuse of server functions                                          | Per-person rate limits, request-size caps, input validation, generic error messages.                                                                                                                                                                                                                                                                          |
| AI coach misuse (prompt injection, cost, unsafe advice)            | The key stays in Edge Function secrets. Per-person limits per minute, hour and day, plus a token cap. Context is allow-listed and range-checked, then sent as tagged data that the prompt says to ignore instructions in. Crisis and health-safety questions never leave the device. Under-18s are refused on the server. Replies are rendered as plain text. |

## Client

- **Configuration** (`src/services/config/env.ts`). Production builds require HTTPS and a server,
  refuse device-only mode, and refuse any key whose JWT role isn't `anon` (or that starts with
  `sb_secret_`). `EXPO_PUBLIC_APP_ENV` sets both the bundle id and these rules (`app.config.ts`
  refuses a conflicting `APP_ENV`), so a store build can't run with development rules.
- **Storage.** Session tokens are in SecureStore, split into checked chunks
  (`services/supabase/secure-storage.ts`). The database is encrypted with SQLCipher. Its 256-bit key
  is random per database and stored with `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`. Signing out erases
  the device's copy of the account's data.
- **Auth** (`features/auth/service.ts`). PKCE for email links and OAuth. Apple sign-in uses a random
  nonce whose SHA-256 is sent to Apple. Browser sign-in results must come back to the exact redirect
  URL. Signing up with an email that already exists reports "check your email", so the form can't be
  used to find out who has an account. Errors are mapped to safe messages.
- **Input.** Every form and repository validates with Zod. Numbers are range-checked
  (`utils/numbers.ts`, nutrition limits), and text is length-capped and stripped of control and
  direction-override characters.
- **Links** (`utils/href.ts`). Only known in-app routes are followed. Food and exercise ids from links
  are validated, so a forged link shows "not found" and never reveals errors.
- **Images.** The app loads no outside food images: foods are drawn, and the web build's
  `img-src` allows only the app itself and the API. Open Food Facts image links are still checked
  (HTTPS on its own image hosts only) and stored, ready for photos later. Exercise media
  loads only if it is HTTPS and has been reviewed (`features/exercises/logic/media.ts`). Avatars are
  in a private bucket and shown through short-lived signed URLs.
- **Errors.** `friendlyError` shows only messages written for people; everything else is replaced by
  a generic message.
- **Permissions.** Camera (barcodes, photos) and the photo library are requested only when used.
  Microphone, location and external storage are explicitly blocked on Android. The iOS privacy
  manifest declares no tracking.

## Server (Supabase)

- **Row-level security** is enabled on every table. Synced tables allow select, insert and update
  only where `user_id = auth.uid()`. There is no client DELETE policy: deletions are tombstones.
  `food_cache` and `rate_limits` have no policies, so only the service role can use them.
  `user_entitlements` (future billing) is read-only for its owner.
- **Ownership can't move.** A trigger stops `user_id` and `id` from changing on update. The server
  sets `server_updated_at`, keeps the original `created_at`, and clamps timestamps from the future,
  so a client can't jump the sync queue.
- **Constraints.** Every column has a type and range check. JSON documents (workout sets, exercise
  snapshots, nutrients, meal slots, widgets) are checked by validation functions with size limits.
  Display names can't contain control or direction-override characters.
- **Functions** in the `private` schema use `security definer` only where needed, with
  `set search_path = ''`, and `execute` is revoked from `public`, `anon` and `authenticated`.
- **Storage.** The `avatars` (2 MB), `progress-photos` (10 MB) and `meal-photos` (5 MB) buckets are
  private and accept image MIME types only. Objects must sit under `<user-id>/` with no `.` or `..`
  path segments, and people can only read, write and delete their own folder.
- **Edge Functions** check the JWT, rate-limit per person (foods: 60 searches and 30 barcodes a
  minute; export: 10 an hour; delete: 5 an hour; AI coach: 5 a minute, 20 an hour and 50 a day by default), cap body sizes, validate input,
  send `no-store`, `nosniff` and `no-referrer` headers, and log no personal data.
  `delete-account` needs the word `DELETE` and a sign-in within the last 10 minutes.
- **Auth settings** (`supabase/config.jsonc`): email confirmation, secure password change, 10+
  character passwords with letters and digits, refresh-token rotation, and per-IP rate limits on
  sign-in, sign-up and verification.

## Secrets

| Secret                                              | Where it lives                                                                                 |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Supabase anon/publishable key                       | `EXPO_PUBLIC_SUPABASE_ANON_KEY`: public by design, protected by RLS.                           |
| Supabase service-role key                           | Injected into Edge Functions by Supabase. Never in the app, never in git.                      |
| `USDA_API_KEY`, `OFF_USER_AGENT`, `ALLOWED_ORIGINS` | `npx supabase secrets set ...` (production) or `supabase/functions/.env` (local, git-ignored). |
| `ANTHROPIC_API_KEY` (AI coach)                      | An Edge Function secret. The app only ever calls the `ai-coach` function.                      |
| Signing keys (`.p8`, `.p12`, `.jks`, keystores)     | EAS credentials. Git-ignored.                                                                  |

## Web hosting

The web build has no server of its own, so the host must send the security headers.
`npm run build:web` writes `dist/_headers` (Netlify / Cloudflare Pages format) from
`scripts/web-headers.js`; run `node scripts/web-headers.js --print` to copy them into any other host.
The policy allows scripts only from the app's own origin (plus `wasm-unsafe-eval` for the
WebAssembly database), no inline scripts, no eval, no plugins and no framing, and network access only
to the configured Supabase origin. `npm run test:e2e` runs the whole app under this exact policy and
fails on any violation.

On the web, Supabase Auth keeps its session in `localStorage`, which the CSP protects from
injected scripts. Set `ALLOWED_ORIGINS` on the Edge Functions to the web app's origin.

## Production lockdown

Before the first production deployment:

1. In the hosted project's Auth settings, set the **Site URL** to `form://auth/callback` and the
   **redirect allow-list** to exactly `form://auth/callback`, `form://auth/reset-password` and, if
   you host the web app, its `https://` callback URLs. Do **not** copy `exp://**` or
   `http://localhost:8081/**` from `supabase/config.jsonc`: those are for local development only.
2. Configure a real SMTP provider (Supabase's built-in mailer is for testing) and enable CAPTCHA
   (hCaptcha or Turnstile) for sign-up and password reset.
3. Enable leaked-password protection and consider MFA (TOTP) in the dashboard.
4. Set the Edge Function secrets above and confirm `ALLOWED_ORIGINS` is not `*` if you serve the web
   build.
5. Apply the migrations with `npx supabase db push` and run the checks in
   [RELEASE.md](RELEASE.md).

## Dependencies

`npm audit` reports moderate advisories in `minimatch`, reached through Expo's build tooling
(`@expo/fingerprint`) and Jest. They run on developer and build machines, not in the app.
`npm audit fix --force` would downgrade Expo to SDK 52, so don't run it. Upgrade Expo and Jest when
fixed versions ship, and check `npm audit --omit=dev` before each release.

## Reporting a vulnerability

Publish a security contact (for example `security@` your domain) before release, and add it to the
privacy policy and the store listings. Never discuss an unfixed issue in a public tracker.
