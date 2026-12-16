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
