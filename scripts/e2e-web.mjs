#!/usr/bin/env node
/**
 * End-to-end smoke tests of the web build in device-only mode (no server needed).
 *
 *   npm run test:e2e                     # builds dist/ for the web, then runs the tests
 *   E2E_SKIP_BUILD=1 npm run test:e2e    # reuses an existing dist/
 *
 * Needs Playwright with Chromium (`npx playwright install chromium` once). Set
 * E2E_CHROMIUM_PATH to use a Chromium binary that is already installed.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize, resolve, sep } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const DIST = join(ROOT, 'dist');

// ── Build ────────────────────────────────────────────────────────────────────

if (process.env.E2E_SKIP_BUILD !== '1' || !existsSync(join(DIST, 'index.html'))) {
  console.log('Building the web app…');
  execFileSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', 'dist'], {
    cwd: ROOT,
    stdio: ['ignore', 'ignore', 'inherit'],
    // Device-only build: no server, whatever the local .env says.
    env: {
      ...process.env,
      EXPO_OFFLINE: '1',
      EXPO_NO_TELEMETRY: '1',
      EXPO_PUBLIC_SUPABASE_URL: '',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: '',
    },
  });
}

// ── Static server (single-page app: unknown paths get index.html) ────────────
// Served with the production security headers, so a Content-Security-Policy regression fails here.
const { securityHeaders } = createRequire(import.meta.url)('./web-headers.js');
const HEADERS = securityHeaders({ supabaseUrl: '' });

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};

const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
  const file = normalize(join(DIST, path));
  const inside = file === DIST || file.startsWith(DIST + sep);
  const target =
    inside && existsSync(file) && statSync(file).isFile() ? file : join(DIST, 'index.html');
  res.writeHead(200, {
    ...HEADERS,
    'content-type': TYPES[extname(target)] ?? 'application/octet-stream',
  });
  createReadStream(target).pipe(res);
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const BASE = `http://127.0.0.1:${server.address().port}`;

// ── Browser ──────────────────────────────────────────────────────────────────

let chromium;
try {
  // createRequire honours NODE_PATH, so a globally installed Playwright also works.
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  console.error(
    'Playwright is not installed. Run: npm install --no-save playwright && npx playwright install chromium',
  );
  server.close();
  process.exit(2);
}
const browser = await chromium.launch(
  process.env.E2E_CHROMIUM_PATH ? { executablePath: process.env.E2E_CHROMIUM_PATH } : {},
);
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  hasTouch: true,
  isMobile: true,
});
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(error.message));
const policyViolations = [];
page.on('console', (message) => {
  if (
    /Content Security Policy|Refused to (load|execute|apply|connect|compile|create)/i.test(
      message.text(),
    )
  )
    policyViolations.push(message.text());
});
await context.exposeFunction('__reportViolation', (text) => policyViolations.push(text));
await context.addInitScript(() => {
  document.addEventListener('securitypolicyviolation', (e) => {
    window.__reportViolation(
      `${e.violatedDirective} blocked ${e.blockedURI || 'inline'} at ${e.sourceFile}:${e.lineNumber}:${e.columnNumber} (${location.pathname})`,
    );
  });
});

// ── Tiny test harness ────────────────────────────────────────────────────────

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (error) {
    results.push({ name, ok: false });
    console.log(
      `  ✗ ${name}\n      ${String(error?.message ?? error)
        .split('\n')
        .slice(0, 6)
        .join('\n      ')}`,
    );
  }
}
const byId = (id) => page.getByTestId(id);
const visible = (id, timeout = 15_000) => byId(id).first().waitFor({ state: 'visible', timeout });

// ── Tests ────────────────────────────────────────────────────────────────────

console.log('\nFirst run');
await test('the welcome screen shows the brand promise', async () => {
  const response = await page.goto(BASE);
  assert.match(
    response?.headers()['content-security-policy'] ?? '',
    /script-src 'self' 'wasm-unsafe-eval'/,
  );
  await visible('welcome-screen', 30_000);
  await page.getByText('Your stronger self starts here.').waitFor();
  await page.getByText('Train, fuel and grow at your own pace. Every small step counts.').waitFor();
});

await test('device-only onboarding takes three steps to Today', async () => {
  await byId('continue-local').click();
  await visible('onboarding-goal');
  // A goal has to be chosen first.
  assert.equal(await byId('onboarding-continue').getAttribute('aria-disabled'), 'true');
  await byId('goal-build_muscle').click();
  await byId('onboarding-continue').click();
  await visible('onboarding-personalize');
  await byId('onboarding-skip').click();
  await visible('onboarding-targets');
  await byId('targets-later').click();
  await visible('today-screen');
});

await test('Today shows calories, protein and water rings', async () => {
  for (const key of ['calories', 'protein', 'water']) await visible(`ring-${key}`);
  await page.getByText('Nothing logged yet today. Tap a ring to open your diary.').waitFor();
});

await test('profile opens from the header avatar', async () => {
  await byId('open-profile').first().click();
  await visible('profile-screen');
  await page.goBack();
  await visible('today-screen');
});

console.log('\nNavigation');
const TABS = [
  ['Train', 'train-screen'],
  ['Nutrition', 'nutrition-screen'],
  ['Progress', 'progress-screen'],
  ['Coach', 'coach-screen'],
  ['Today', 'today-screen'],
];
await test('exactly five tabs: Today, Train, Nutrition, Progress, Coach', async () => {
  const tabs = page.getByRole('tab');
  const names = (await tabs.allInnerTexts()).map((t) => t.trim()).filter(Boolean);
  assert.deepEqual(names, ['Today', 'Train', 'Nutrition', 'Progress', 'Coach']);
});
for (const [name, screen] of TABS) {
  await test(`the ${name} tab opens`, async () => {
    await page.getByRole('tab', { name }).click();
    await visible(screen);
  });
}

console.log('\nLogging');
await test('quick water logs, can be seen on the ring and survives a reload', async () => {
  await byId('quick-water').click();
  await page.getByText(/Added 250 ml of water/).waitFor();
  await page.getByTestId('ring-water').getByText('250').waitFor();
  // Saved to IndexedDB shortly after each change.
  await page.waitForTimeout(1000);
  await page.reload();
  await visible('today-screen', 30_000);
  await page.getByTestId('ring-water').getByText('250').waitFor();
});

console.log('\nFood');
const shown = (id) => byId(id).filter({ visible: true }).first();
await test('a food found offline is added to a meal and shows in the diary', async () => {
  await page.getByRole('tab', { name: 'Nutrition' }).click();
  await visible('nutrition-screen');
  await shown('add-food').click();
  await visible('food-search');
  await shown('food-search-input').fill('banana');
  await page
    .locator('[data-testid^="food-"][data-testid*="banana"][data-testid$="-add"]')
    .first()
    .click();
  await page
    .getByText(/^Added Banana to /)
    .first()
    .waitFor();
  await shown('screen-back').click();
  await visible('nutrition-screen');
  await page
    .locator('[data-testid^="meal-"]')
    .filter({ hasText: 'Banana', visible: true })
    .first()
    .waitFor();
});

await test('a meal opens with its foods and totals', async () => {
  await page
    .locator('[data-testid^="meal-"]')
    .filter({ hasText: 'Banana', visible: true })
    .first()
    .click();
  await visible('meal-screen');
  await shown('meal-totals').getByText('105').waitFor();
  await page
    .locator('[data-testid^="entry-"]')
    .filter({ hasText: 'Banana', visible: true })
    .first()
    .waitFor();
  await shown('screen-back').click();
  await visible('nutrition-screen');
});

await test('micronutrients add up the day and say what the foods do not list', async () => {
  await shown('view-nutrients').click();
  await visible('nutrients-screen');
  await shown('nutrient-fiber_g').getByText('3.1 g').waitFor();
  await shown('nutrient-vitamin_d_ug').getByText("This food doesn't list it").waitFor();
  await shown('screen-back').click();
  await visible('nutrition-screen');
});

await test('a database food can be saved as your own food, then logged', async () => {
  await shown('add-food').click();
  await visible('food-search');
  await shown('food-search-input').fill('oats');
  await page
    .locator('[data-testid^="food-"][data-testid*="oat"]:not([data-testid$="-add"])')
    .filter({ visible: true })
    .first()
    .click();
  await visible('food-detail');
  await shown('save-as-custom').click();
  await visible('custom-food');
  assert.match(await shown('food-name').inputValue(), /oats/i);
  await shown('save-food').click();
  await page.getByText('Your food', { exact: true }).filter({ visible: true }).first().waitFor();
  await shown('confirm-food').click();
  await page
    .getByText(/^Added .*Oats.* to /i)
    .first()
    .waitFor();
  // The copy and the database entry it came from close together, back to the search.
  await visible('food-search');
  assert.equal(await byId('food-detail').filter({ visible: true }).count(), 0);
  await shown('screen-back').click();
  await visible('nutrition-screen');
  await page
    .locator('[data-testid^="meal-"]')
    .filter({ hasText: /Oats/i, visible: true })
    .first()
    .waitFor();
});

console.log('\nWorkout');
const tablistVisible = async () =>
  (await page.getByRole('tablist').count()) > 0 &&
  (await page.getByRole('tablist').first().isVisible());
await test('an active workout hides the tabs', async () => {
  await page.getByRole('tab', { name: 'Train' }).click();
  await visible('train-screen');
  await byId('start-empty').click();
  await visible('active-workout');
  assert.equal(await tablistVisible(), false);
});
await test('a minimised workout shows a compact indicator above the tabs', async () => {
  await byId('minimize-workout').click();
  await visible('active-workout-bar');
  assert.equal(await tablistVisible(), true);
  await byId('active-workout-bar').click();
  await visible('active-workout');
});
await test('discarding asks first, then leaves no workout behind', async () => {
  await byId('discard-inline').click();
  await page.getByText('Discard this workout?').waitFor();
  await page.getByRole('button', { name: 'Discard workout' }).last().click();
  await visible('train-screen');
  assert.equal(await byId('active-workout-bar').count(), 0);
  await visible('start-empty');
});
await test('choosing a program schedules its routines', async () => {
  await byId('choose-program').click();
  await visible('programs-sheet');
  await byId('program-upper-lower').click();
  await page.getByText('Upper / Lower split is on your schedule', { exact: false }).waitFor();
  await page.keyboard.press('Escape');
  await visible('current-program');
  await page.getByText('4 days per week · Intermediate').waitFor();
});
await test('a program workout opens one exercise at a time', async () => {
  // Today's routine, or the next one on a rest day: whichever the calendar gives.
  const start = byId('start-today').or(byId('start-next')).first();
  await start.click();
  await visible('active-workout');
  assert.match((await byId('exercise-position').first().textContent()) ?? '', /^01 \/ 0[67]$/);
  await visible('focused-exercise-name');
  await visible('rest-card');
  await visible('up-next');
});
await test('ticking a set starts the rest timer, and set types can be changed', async () => {
  await page.locator('input[data-testid$="-weight"]').first().fill('40');
  await page.locator('input[data-testid$="-reps"]').first().fill('8');
  const done = page.locator('[data-testid$="-done"]').first();
  await done.click();
  await page.waitForFunction(() =>
    document
      .querySelector('[data-testid$="-done"]')
      ?.getAttribute('aria-label')
      ?.endsWith('Mark as not done'),
  );
  await visible('rest-pause', 5_000);
  const type = page.locator('[data-testid$="-type"]').nth(1);
  assert.equal(await type.textContent(), 'Normal');
  await type.click();
  assert.equal(await type.textContent(), 'Drop');
});
await test('the workout can move between exercises and switch to the full list', async () => {
  await byId('next-exercise').click();
  assert.match((await byId('exercise-position').first().textContent()) ?? '', /^02 \//);
  await byId('toggle-workout-view').click();
  await visible('rest-panel');
  assert.equal(await byId('exercise-position').count(), 0);
  await byId('toggle-workout-view').click();
  await visible('rest-card');
  await byId('discard-inline').click();
  await page.getByText('Discard this workout?').waitFor();
  await page.getByRole('button', { name: 'Discard workout' }).last().click();
  await visible('train-screen');
});

console.log('\nProgress, Coach and Profile');
await test('a finished workout is saved and counts on Progress', async () => {
  await byId('start-today').or(byId('start-next')).first().click();
  await visible('active-workout');
  await page.locator('input[data-testid$="-weight"]').first().fill('40');
  await page.locator('input[data-testid$="-reps"]').first().fill('8');
  await page.locator('[data-testid$="-done"]').first().click();
  // Mid-workout the rest timer takes the Finish button's place until it is skipped.
  await page
    .locator('[data-testid="rest-skip"], [data-testid="rest-skip-compact"]')
    .filter({ visible: true })
    .first()
    .click();
  await byId('finish-workout').click();
  await visible('finish-sheet');
  if ((await byId('pending-discard').filter({ visible: true }).count()) > 0) {
    await byId('pending-discard').filter({ visible: true }).first().click();
  }
  await byId('save-workout').click();
  await byId('summary-done').click();
  await page.getByRole('tab', { name: 'Progress' }).click();
  await visible('progress-screen');
  await visible('consistency-card');
  // 40 kg × 8 reps. A first workout sets no records yet: there is nothing to beat.
  await byId('volume-card').getByText('320 kg').waitFor();
  await byId('records-section')
    .getByText(/No records/i)
    .first()
    .waitFor();
});
await test('a weigh-in shows on the body weight card', async () => {
  await byId('log-weight').click();
  await byId('weight-input').fill('76.4');
  await byId('weight-save').click();
  await page.getByText('Weight logged.').waitFor();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="weight-value"]')?.textContent === '76.4 kg',
  );
});
await test('the range can be changed', async () => {
  await page.getByRole('tab', { name: 'Past year' }).click();
  assert.equal(
    await page.getByRole('tab', { name: 'Past year' }).getAttribute('aria-selected'),
    'true',
  );
  await page.getByText('Muscles trained, past year').waitFor();
});
await test('the coach analyzes the latest workout from the logs', async () => {
  await page.getByRole('tab', { name: 'Coach' }).click();
  await visible('coach-screen');
  await byId('analyze-workout').click();
  await visible('coach-answer-workout');
  await byId('coach-from-logs')
    .last()
    .getByText(/1 working set across 1 exercise/)
    .waitFor();
});
await test('suggested questions get answers with references and limitations', async () => {
  await byId('coach-prompt-split').click();
  await visible('coach-answer-split');
  await byId('coach-answer-split').getByTestId('coach-references').waitFor();
  await byId('coach-answer-split').getByTestId('coach-limitations').waitFor();
});
await test('questions about pain or crisis are routed to people who can help', async () => {
  await byId('coach-input').fill('My knee hurts when I squat');
  await byId('coach-send').click();
  await visible('coach-answer-safety');
  await byId('coach-input').fill('I want to end my life');
  await page.keyboard.press('Enter');
  await visible('coach-answer-crisis');
  await byId('coach-answer-crisis').getByText(/988/).first().waitFor();
});
// Other tabs stay mounted underneath, so the profile button is found inside the screen on top.
const openProfileFrom = (screen) => byId(screen).getByTestId('open-profile').first().click();
await test('Profile shows the goal and its settings as in the designs', async () => {
  await page.getByRole('tab', { name: 'Progress' }).click();
  await visible('progress-screen');
  await openProfileFrom('progress-screen');
  await visible('profile-screen');
  await page.getByText('Your profile.').waitFor();
  await byId('profile-goal').getByText('Lean bulk').waitFor();
  for (const id of [
    'profile-details',
    'profile-diet',
    'profile-preferences',
    'profile-devices',
    'profile-privacy',
  ]) {
    await visible(id);
  }
});
await test('one switch hides calorie and weight numbers everywhere', async () => {
  const toggle = byId('profile-hide-numbers');
  assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  await toggle.click();
  await toggle.getByText('On').waitFor();
  // The goal tag talks about body composition, so it gives way to the plain goal name.
  await byId('profile-goal').getByText('Build muscle').waitFor();
  await byId('header-close').click();
  await page.getByRole('tab', { name: 'Progress' }).click();
  await visible('progress-screen');
  await byId('weight-card').getByText('Numbers hidden').waitFor();
  assert.equal(await byId('weight-value').count(), 0);
  await openProfileFrom('progress-screen');
  await byId('profile-hide-numbers').click();
  await byId('profile-hide-numbers').getByText('Off').waitFor();
});
await test('dietary preferences and injuries open on their own', async () => {
  await byId('profile-diet').click();
  await visible('details-screen');
  await byId('details-screen').getByText('Dietary preferences & injuries').first().waitFor();
  await visible('limitations');
  assert.equal(await byId('details-name').count(), 0);
  await page.goBack();
  await byId('profile-details').click();
  await visible('details-name');
  await page.goBack();
  await visible('profile-screen');
  await byId('header-close').click();
  await visible('progress-screen');
});

console.log('\nAppearance');
const backgroundOf = (id) =>
  byId(id)
    .first()
    .evaluate((el) => getComputedStyle(el).backgroundColor);
await test('the light theme can be chosen and is remembered', async () => {
  await page.goto(`${BASE}/profile/preferences`);
  await visible('preferences-screen', 30_000);
  await byId('pref-theme-light').click();
  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector('[data-testid="preferences-screen"]'))
        .backgroundColor === 'rgb(246, 247, 243)',
  );
  await page.waitForTimeout(1000);
  await page.reload();
  await visible('preferences-screen', 30_000);
  assert.equal(await backgroundOf('preferences-screen'), 'rgb(246, 247, 243)');
  await byId('pref-theme-dark').click();
  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector('[data-testid="preferences-screen"]'))
        .backgroundColor === 'rgb(16, 18, 17)',
  );
});

console.log('\nLinks');
await test('an unknown address shows a friendly not-found screen', async () => {
  await page.goto(`${BASE}/this/does/not/exist`);
  await visible('not-found-screen', 30_000);
  await page.getByText('This page doesn’t exist').waitFor();
});
await test('the not-found screen leads back to Today', async () => {
  await page.getByRole('button', { name: 'Go to Today' }).click();
  await visible('today-screen', 30_000);
});
await test('a forged food link shows no data and no error details', async () => {
  await page.goto(`${BASE}/food/${encodeURIComponent('../../etc/passwd')}`);
  await page.waitForLoadState('networkidle');
  const text = await page.locator('body').innerText();
  assert.doesNotMatch(text, /passwd|TypeError|undefined|stack/i);
});
await test('a picker link nobody asked for opens the library in browse mode', async () => {
  await page.goto(`${BASE}/exercises?pick=forged-id`);
  await page.waitForLoadState('networkidle');
  const text = await page.locator('body').innerText();
  assert.doesNotMatch(text, /TypeError|undefined/);
});

console.log('\nHealth');
await test('no uncaught errors in the page', async () => {
  assert.deepEqual(pageErrors, []);
});
await test('everything ran under the production Content-Security-Policy without a violation', async () => {
  assert.deepEqual(policyViolations, []);
});

// ── Summary ──────────────────────────────────────────────────────────────────

await browser.close();
server.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
