# Turning on the AI coach and sign-in providers

The code for both is in the app already. This page covers the settings that live outside the code,
in the Anthropic Console, Supabase, Google Cloud and Apple Developer. Do the steps in order. Every
command runs in a terminal in the project folder. Type keys yourself; never paste them into a chat,
an issue or a commit.

## 1. AI coach (Claude)

### How it works

- In the Coach tab, a **typed** question goes to the `ai-coach` Edge Function. The function calls
  Claude and sends the reply back. The API key stays in Supabase secrets and never reaches the app.
- The first typed question shows a consent card. It explains what is sent: the question and a short
  summary of recent logs (goal, workout counts and names, nutrition averages, targets, weight trend).
  The summary never includes a name, an email or notes, and it leaves out weight or calories when
  the person has hidden them. People can turn AI answers off under the chat.
- These always stay on the device and never reach the AI:
  - crisis questions (self-harm, suicide)
  - health-safety questions (pain, injury, medication, pregnancy, eating disorders)
  - the suggested prompts
  - "Analyze my workout"
- People under 18 don't get AI answers. The app checks their age, and the server checks again from
  the date of birth in their profile.
- When the AI can't answer, the app shows its on-device answer with a short note. That covers the
  key not being set yet, being offline, the provider being busy, and reaching a limit.

### Per-user limits

The server keeps one counter per person for each window. When a limit is reached it answers `429`
with a `Retry-After` header, and the app says when the person can try again.

| Window     | Default | Secret to change it   |
| ---------- | ------- | --------------------- |
| Per minute | 5       | `AI_COACH_PER_MINUTE` |
| Per hour   | 20      | `AI_COACH_PER_HOUR`   |
| Per day    | 50      | `AI_COACH_PER_DAY`    |

The day resets at midnight UTC. Each answer is capped at 6,000 output tokens, and the coach is told
to keep replies to about 180 words. Also set a monthly spend limit for your organization in the
Anthropic Console; it caps the total cost whatever happens.

### Steps

1. Create an API key at [platform.claude.com](https://platform.claude.com) (API keys, then Create
   key). Add billing or credits, and set a monthly spend limit for your organization.
2. Save the key as a Supabase secret. Replace `<your-key>` with the key, typed in your own terminal:

   ```bash
   npx supabase secrets set ANTHROPIC_API_KEY=<your-key>
   ```

3. Deploy the function again so it picks up the new code:

   ```bash
   npx supabase functions deploy ai-coach --use-api
   ```

4. Open the Coach tab, type a question, and turn on AI answers on the consent card.

Optional secrets:

- `AI_COACH_MODEL` chooses the model. The default is `claude-opus-5-5`. The function also turns on
  the API's server-side fallback, so a request that finds the model overloaded is retried on a
  fallback model.
- `AI_COACH_ENABLED=false` switches the AI off without removing the key. The app then uses only its
  on-device answers.
- The three limit secrets in the table above.

To check what's set (this shows names, not values):

```bash
npx supabase secrets list
```

## 2. Email sign-in

Email sign-up, confirmation, sign-in, password reset and change of email already work. Two settings
make them ready for real users.

1. **Redirect URLs.** In Supabase, go to Authentication, then URL Configuration, and add
   `form://auth/callback` and `form://auth/reset-password`.
2. **Your own email sender.** Supabase's built-in mailer sends only a few emails an hour and is
   meant for testing.
   1. Create an account with an email service such as Resend, Postmark, SendGrid or Amazon SES.
   2. Verify your sending domain with it (it gives you DNS records to add).
   3. In Supabase, go to Authentication, then Emails, then SMTP Settings, and enter the host, port,
      username, password and the sender address.
   4. Under Authentication, then Rate Limits, raise the email limit to what you expect.

## 3. Google sign-in

The app opens Google's sign-in page in a secure browser sheet, then returns through
`form://auth/callback`. That needs one **Web application** OAuth client.

1. In [Google Cloud Console](https://console.cloud.google.com), create a project (or pick one).
2. Go to APIs & Services, then OAuth consent screen. Choose External, then fill in:
   - the app name, support email and logo
   - links to your privacy policy and terms
   - the scopes `openid`, `email` and `profile`
3. Go to Credentials, then Create credentials, then OAuth client ID, and choose **Web application**.
   - Under Authorized redirect URIs, add
     `https://<your-project-ref>.supabase.co/auth/v1/callback`. Supabase shows this exact URL as
     the Callback URL on its Google provider page.
   - Copy the client ID and the client secret.
4. In Supabase, go to Authentication, then Sign In / Providers, then Google. Turn it on, paste the
   client ID and the secret, and save.
5. Publish the consent screen: move it from Testing to In production. Until then, only test users
   you add yourself can sign in.

## 4. Sign in with Apple

App Store rules require Sign in with Apple wherever Google sign-in is offered. Setting it up needs
a paid Apple Developer membership.

- **On iPhone** the app uses Apple's native sheet. In Supabase, open the Apple provider and add the
  app's bundle ID (`ios.bundleIdentifier` in `app.json`) under Client IDs.
- **On Android and the web**, Apple sign-in goes through the browser. That needs a Services ID and
  a signing key:
  1. In [Apple Developer](https://developer.apple.com/account), go to Certificates, IDs & Profiles,
     then Identifiers. Create a **Services ID** and enable Sign in with Apple for it.
     - Domain: `<your-project-ref>.supabase.co`
     - Return URL: `https://<your-project-ref>.supabase.co/auth/v1/callback`
  2. Under Keys, create a key with Sign in with Apple enabled and download the `.p8` file. Keep
     that file out of the repository.
  3. In Supabase's Apple provider, enter the Services ID and the bundle ID (comma-separated) under
     Client IDs. Then generate the secret key from the `.p8` file, the key ID and your team ID, as
     the provider page describes.
  4. Apple secret keys expire after 6 months. Put a reminder in your calendar to make a new one.

If a provider isn't turned on in Supabase, its button still shows, and tapping it gives a sign-in
error. Turn both on before release, or tell testers to use email for now.

## 5. Check it

- Sign up with email, then confirm from the email link. The app should open signed in.
- Sign out, then sign in with Google, and then with Apple.
- In Coach, type "How can I build a habit of training?". Turn on AI answers, and an answer labelled
  **AI COACH** appears.
- Type "My knee hurts when I squat". It is answered on the device, and the answer suggests seeing a
  professional.
