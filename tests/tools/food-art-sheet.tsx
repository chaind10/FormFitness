/**
 * Writes a sheet of every drawn food picture, for checking the drawings by eye.
 *
 *   npx jest --testMatch '<rootDir>/tests/tools/food-art-sheet.tsx' --coverage=false
 *   FOOD_ART_OUT=/some/dir … to choose where food-art.html goes.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { FOOD_ART_KINDS } from '@/features/nutrition/art/food-art';
import { foodArtParts } from '@/features/nutrition/components/FoodArt';

jest.mock('react-native-svg', () => {
  const { createElement: h } = jest.requireActual<typeof import('react')>('react');
  const tag = (name: string) => (props: Record<string, unknown>) => h(name, props);
  return { __esModule: true, default: tag('svg'), Circle: tag('circle'), Ellipse: tag('ellipse'), G: tag('g'), Line: tag('line'), Path: tag('path'), Rect: tag('rect') };
});

const OUT = process.env.FOOD_ART_OUT ?? join(process.cwd(), 'food-art-review');

it('writes the food picture sheet', () => {
  const cells = FOOD_ART_KINDS.map((kind) => {
    const { tile, drawing } = foodArtParts(kind);
    const svg = renderToStaticMarkup(createElement('svg', { viewBox: '0 0 64 64', width: 128, height: 128, xmlns: 'http://www.w3.org/2000/svg' }, drawing as ReactNode));
    return `<figure><div style="background:${tile}">${svg}</div><figcaption>${kind}</figcaption></figure>`;
  }).join('');
  const html = `<!doctype html><meta charset="utf-8"><title>Food pictures</title><style>body{background:#101211;color:#F5F6F2;font:14px Inter,system-ui;display:flex;flex-wrap:wrap;gap:16px;padding:16px}figure{margin:0}figure div{width:128px;height:128px;border-radius:16px;display:flex;align-items:center;justify-content:center}figcaption{text-align:center;margin-top:6px}</style>${cells}`;
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'food-art.html'), html);
  expect(cells).toContain('<svg');
});
