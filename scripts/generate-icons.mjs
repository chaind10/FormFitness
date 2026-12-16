#!/usr/bin/env node
/**
 * Draws FORM's app icons from code: a lime progress ring around a geometric "F" on the brand
 * dark. The mark is original vector geometry, so it needs no licence (see docs/ASSETS.md).
 *
 *   node scripts/generate-icons.mjs
 *
 * No dependencies: shapes are signed-distance functions (anti-aliased from the distance), and the
 * PNG encoder uses Node's zlib. Re-run after changing the geometry or colours below.
 */
import { Buffer } from 'node:buffer';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const OUT = join(resolve(import.meta.dirname, '..'), 'assets', 'images');

// Brand colours (src/theme/tokens.ts).
const BG_EDGE = [0x10, 0x12, 0x11];
const BG_CENTER = [0x1f, 0x24, 0x1e];
const LIME = [0xc8, 0xf8, 0x6b];
const TRACK = [0x2a, 0x30, 0x29];
const TEXT = [0xf5, 0xf6, 0xf2];
const WHITE = [0xff, 0xff, 0xff];

// ── Geometry, in "mark units": the mark is centred on (0.5, 0.5) ──────────────────────────────

const RING_RADIUS = 0.3;
const STROKE = 0.075;
const HALF = STROKE / 2;
/** The ring starts at 12 o'clock and runs clockwise: most of a lap, still growing. */
const ARC_START = -90;
const ARC_END = 210;
/** Distance from the centre to the ring's outer edge. */
const MARK_RADIUS = RING_RADIUS + HALF;

const F_LEFT = 0.415;
const F_TOP = 0.335;
const F_BOTTOM = 0.665;
const F_TOP_BAR_RIGHT = 0.62;
const F_MID_BAR_RIGHT = 0.585;
const F_MID_TOP = 0.4625;
const F_CORNER = 0.022;

// ── Signed distance functions (negative inside) ─────────────────────────────────────────────

function roundedBox(px, py, x0, y0, x1, y1, r) {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const qx = Math.abs(px - cx) - ((x1 - x0) / 2 - r);
  const qy = Math.abs(py - cy) - ((y1 - y0) / 2 - r);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  return outside + Math.min(Math.max(qx, qy), 0) - r;
}

function ringDistance(px, py) {
  const dx = px - 0.5;
  const dy = py - 0.5;
  return Math.abs(Math.hypot(dx, dy) - RING_RADIUS) - HALF;
}

function arcDistance(px, py) {
  const dx = px - 0.5;
  const dy = py - 0.5;
  let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (angle < ARC_START) angle += 360;
  if (angle <= ARC_END) return Math.abs(Math.hypot(dx, dy) - RING_RADIUS) - HALF;
  const cap = (deg) => {
    const rad = (deg * Math.PI) / 180;
    return Math.hypot(dx - RING_RADIUS * Math.cos(rad), dy - RING_RADIUS * Math.sin(rad)) - HALF;
  };
  return Math.min(cap(ARC_START), cap(ARC_END));
}

function letterDistance(px, py) {
  const stem = roundedBox(px, py, F_LEFT, F_TOP, F_LEFT + STROKE, F_BOTTOM, F_CORNER);
  const top = roundedBox(px, py, F_LEFT, F_TOP, F_TOP_BAR_RIGHT, F_TOP + STROKE, F_CORNER);
  const middle = roundedBox(px, py, F_LEFT, F_MID_TOP, F_MID_BAR_RIGHT, F_MID_TOP + STROKE, F_CORNER);
  return Math.min(stem, top, middle);
}

// ── Rendering ───────────────────────────────────────────────────────────────────────────────

/** Coverage of a pixel by a shape, from its signed distance in pixels. */
const coverage = (distancePx) => Math.min(Math.max(0.5 - distancePx, 0), 1);

/**
 * @param {number} size canvas size in pixels
 * @param {object} o
 * @param {number} o.scale how large the mark is drawn (1 = mark units fill the canvas)
 * @param {'gradient' | 'none'} o.background
 * @param {number} [o.cornerRadius] rounds the background's corners (fraction of the canvas)
 * @param {boolean} [o.track] draw the unfilled part of the ring
 * @param {boolean} [o.monochrome] white mark only (Android themed icons)
 * @param {boolean} [o.mark] draw the mark (false for a background layer)
 */
function render(size, { scale, background, cornerRadius = 0, track = true, monochrome = false, mark = true }) {
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      const over = (color, alpha) => {
        if (alpha <= 0) return;
        const outA = alpha + a * (1 - alpha);
        r = (color[0] * alpha + r * a * (1 - alpha)) / outA;
        g = (color[1] * alpha + g * a * (1 - alpha)) / outA;
        b = (color[2] * alpha + b * a * (1 - alpha)) / outA;
        a = outA;
      };

      if (background === 'gradient') {
        const t = Math.min(Math.hypot(u - 0.5, v - 0.42) / 0.75, 1);
        const color = BG_CENTER.map((c, i) => c + (BG_EDGE[i] - c) * t);
        const inside = cornerRadius > 0 ? coverage(roundedBox(u, v, 0, 0, 1, 1, cornerRadius) * size) : 1;
        over(color, inside);
      }

      if (mark) {
        // Mark coordinates and the factor that turns mark distances into pixels.
        const mx = (u - 0.5) / scale + 0.5;
        const my = (v - 0.5) / scale + 0.5;
        const toPx = scale * size;
        if (track && !monochrome) over(TRACK, coverage(ringDistance(mx, my) * toPx));
        over(monochrome ? WHITE : LIME, coverage(arcDistance(mx, my) * toPx));
        over(monochrome ? WHITE : TEXT, coverage(letterDistance(mx, my) * toPx));
      }

      const i = (y * size + x) * 4;
      rgba[i] = Math.round(r);
      rgba[i + 1] = Math.round(g);
      rgba[i + 2] = Math.round(b);
      rgba[i + 3] = Math.round(a * 255);
    }
  }
  return rgba;
}

// ── PNG encoding ────────────────────────────────────────────────────────────────────────────

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

/** Opaque images are written as RGB: the App Store rejects icons with an alpha channel. */
function encodePng(size, rgba, { opaque }) {
  const channels = opaque ? 3 : 4;
  const raw = Buffer.alloc((size * channels + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * channels + 1);
    raw[row] = 0; // filter: none
    for (let x = 0; x < size; x += 1) {
      const from = (y * size + x) * 4;
      const to = row + 1 + x * channels;
      for (let c = 0; c < channels; c += 1) raw[to + c] = rgba[from + c];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = opaque ? 2 : 6; // colour type: RGB or RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ── Outputs ─────────────────────────────────────────────────────────────────────────────────

/** Android shows only a circle of 66/108 of the adaptive canvas for sure; keep the mark inside it. */
const ANDROID_SAFE_RADIUS = 0.5 * (66 / 108);
const androidScale = (ANDROID_SAFE_RADIUS * 0.94) / MARK_RADIUS;

const outputs = [
  { file: 'icon.png', size: 1024, opaque: true, scale: 1.12, background: 'gradient' },
  { file: 'android-icon-background.png', size: 1024, opaque: true, scale: 1, background: 'gradient', mark: false },
  { file: 'android-icon-foreground.png', size: 1024, opaque: false, scale: androidScale, background: 'none' },
  { file: 'android-icon-monochrome.png', size: 1024, opaque: false, scale: androidScale, background: 'none', monochrome: true },
  { file: 'splash-icon.png', size: 1024, opaque: false, scale: 0.5 / MARK_RADIUS, background: 'none' },
  { file: 'favicon.png', size: 48, opaque: false, scale: 1.2, background: 'gradient', cornerRadius: 0.22 },
];

for (const { file, size, opaque, ...options } of outputs) {
  writeFileSync(join(OUT, file), encodePng(size, render(size, options), { opaque }));
  console.log(`Wrote assets/images/${file} (${size}×${size})`);
}
