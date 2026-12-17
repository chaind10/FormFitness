/**
 * Writes the exercise demo review sheet: every demo's start and end images, frames from across the
 * movement, and a looping player, in the dark and light themes. A qualified coach reviews this
 * before any demo is signed off for production (docs/EXERCISE_MEDIA.md).
 *
 *   npm run demos:sheet            → demo-review/index.html and demo-review/light.html
 *   DEMO_SHEET_OUT=/some/dir npm run demos:sheet
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { EXERCISE_CATALOG } from '@/features/exercises/catalog/exercises';
import { ALL_DEMOS } from '@/features/exercises/demos/library';
import { demoPalette, musclesOf, renderFrame, renderKeyframe, stillIndexes, toSvgMarkup } from '@/features/exercises/demos/render';
import { demoFingerprint, reviewFor } from '@/features/exercises/demos/review';
import { loopDuration } from '@/features/exercises/demos/timeline';
import { MUSCLE_LABELS } from '@/features/exercises/types';
import { COLORS, type ColorScheme } from '@/theme/tokens';

const OUT = process.env.DEMO_SHEET_OUT ?? join(process.cwd(), 'demo-review');
const ONLY = process.env.DEMO_ONLY?.split(',').map((s: string) => s.trim()).filter(Boolean);
const FRAMES = 36;

function sheet(scheme: ColorScheme): string {
  const colors = COLORS[scheme];
  const palette = demoPalette(scheme, colors.surface);
  const cards: string[] = [];
  const players: Record<string, string[]> = {};
  for (const demo of ALL_DEMOS) {
    if (ONLY && !ONLY.includes(demo.exerciseId)) continue;
    const exercise = EXERCISE_CATALOG.find((e) => e.id === demo.exerciseId);
    if (!exercise) continue;
    const muscles = musclesOf(exercise);
    const [a, b] = stillIndexes(demo);
    const [la, lb] = demo.stillLabels ?? ['Start', 'End'];
    const total = loopDuration(demo);
    const strip = Array.from({ length: 8 }, (_, i) => toSvgMarkup(renderFrame(demo, (total * i) / 8, muscles), palette, 92)).join('');
    players[demo.exerciseId] = Array.from({ length: FRAMES }, (_, i) => toSvgMarkup(renderFrame(demo, (total * i) / FRAMES, muscles), palette, 220));
    cards.push(`
      <section>
        <h2>${exercise.name} <small>${demo.exerciseId} · ${demo.view} view · ${total.toFixed(1)} s loop · fingerprint <code>${demoFingerprint(demo)}</code> · ${
          reviewFor(demo) ? 'signed off' : 'awaiting review'
        }</small></h2>
        <p class="muscles">Primary: ${exercise.primaryMuscles.map((m) => MUSCLE_LABELS[m]).join(', ')}${
          exercise.secondaryMuscles.length ? ` · Secondary: ${exercise.secondaryMuscles.map((m) => MUSCLE_LABELS[m]).join(', ')}` : ''
        }</p>
        <div class="row">
          <figure>${toSvgMarkup(renderKeyframe(demo, a, muscles), palette, 220)}<figcaption>${la}: ${exercise.startPosition ?? ''}</figcaption></figure>
          <figure>${toSvgMarkup(renderKeyframe(demo, b, muscles), palette, 220)}<figcaption>${lb}: ${exercise.endPosition ?? ''}</figcaption></figure>
          <figure class="player" data-id="${demo.exerciseId}"></figure>
        </div>
        <div class="strip">${strip}</div>
        <p class="summary">${demo.summary}</p>
      </section>`);
  }
  return `<!doctype html><html><head><meta charset="utf-8"><title>FORM exercise demos (${scheme})</title>
<style>
  body { background:${colors.background}; color:${colors.text}; font-family: Inter, system-ui, sans-serif; margin: 24px; }
  section { background:${colors.surface}; border-radius: 16px; padding: 16px; margin: 0 0 16px; }
  h2 { font-size: 18px; margin: 0 0 4px; } small { color:${colors.textSecondary}; font-weight: 400; font-size: 12px; }
  .muscles, .summary, figcaption { color:${colors.textSecondary}; font-size: 13px; }
  .row { display: flex; gap: 16px; flex-wrap: wrap; } figure { margin: 0; width: 220px; }
  .strip { display: flex; gap: 4px; margin-top: 8px; flex-wrap: wrap; }
</style></head><body>
<h1>FORM exercise demos, ${scheme} theme</h1>
<p>Generated illustrations. Each must be checked by a qualified coach or physiotherapist before it is enabled for production:
record the reviewer, qualification, date and the fingerprint shown here in src/features/exercises/demos/review.ts.</p>
${cards.join('\n')}
<script>
const players = ${JSON.stringify(players)};
let frame = 0;
setInterval(() => {
  frame = (frame + 1) % ${FRAMES};
  for (const el of document.querySelectorAll('.player')) el.innerHTML = players[el.dataset.id][frame] + '<figcaption>Loop</figcaption>';
}, ${Math.round(1000 / 12)});
</script></body></html>`;
}

it('writes the demo review sheet', () => {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'index.html'), sheet('dark'));
  writeFileSync(join(OUT, 'light.html'), sheet('light'));
});
