/**
 * Checks the WCAG 2.2 contrast promises made in src/theme/tokens.ts, for both themes, so a colour
 * change can't quietly make text unreadable.
 */
import { COLORS, type ColorScheme, type ThemeColors } from '@/theme/tokens';

type Rgba = [number, number, number, number];

function parse(color: string): Rgba {
  const hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const rgba = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(color);
  if (rgba) return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3]), Number(rgba[4])];
  throw new Error(`Unsupported colour ${color}`);
}

/** A translucent colour drawn over an opaque one. */
function over(top: string, base: string): Rgba {
  const [r, g, b, a] = parse(top);
  const [br, bg, bb] = parse(base);
  return [r * a + br * (1 - a), g * a + bg * (1 - a), b * a + bb * (1 - a), 1];
}

function luminance([r, g, b]: Rgba): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(a: Rgba | string, b: Rgba | string): number {
  const la = luminance(typeof a === 'string' ? parse(a) : a);
  const lb = luminance(typeof b === 'string' ? parse(b) : b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const SCHEMES: ColorScheme[] = ['dark', 'light'];
const TEXT: (keyof ThemeColors)[] = ['text', 'textSecondary', 'textTertiary'];
const SERIES_TEXT: (keyof ThemeColors)[] = ['accentText', 'hydrationText', 'progressText', 'motivationText'];
const TINTED: [keyof ThemeColors, keyof ThemeColors][] = [
  ['accentSurface', 'accentText'],
  ['hydrationSurface', 'hydrationText'],
  ['progressSurface', 'progressText'],
  ['motivationSurface', 'motivationText'],
];

describe.each(SCHEMES)('%s theme contrast', (scheme) => {
  const c = COLORS[scheme];

  it('keeps body text at 4.5:1 or more on every page and card surface', () => {
    for (const fg of TEXT) {
      for (const bg of ['background', 'surface', 'elevated'] as const) {
        expect({ pair: `${fg} on ${bg}`, ratio: contrast(c[fg], c[bg]) >= 4.5 }).toEqual({ pair: `${fg} on ${bg}`, ratio: true });
      }
    }
  });

  it('keeps series text readable on the page, on cards and on its own tinted card', () => {
    for (const fg of SERIES_TEXT) {
      for (const bg of ['background', 'surface'] as const) {
        expect({ pair: `${fg} on ${bg}`, ok: contrast(c[fg], c[bg]) >= 4.5 }).toEqual({ pair: `${fg} on ${bg}`, ok: true });
      }
    }
    for (const [surface, series] of TINTED) {
      for (const fg of [series, 'text', 'textSecondary'] as const) {
        expect({ pair: `${fg} on ${surface}`, ok: contrast(c[fg], c[surface]) >= 4.5 }).toEqual({ pair: `${fg} on ${surface}`, ok: true });
      }
    }
  });

  it('keeps tonal buttons readable where they sit: on a card', () => {
    const pairs: [keyof ThemeColors, keyof ThemeColors][] = [
      ['accentMuted', 'accentText'],
      ['hydrationMuted', 'hydrationText'],
      ['progressMuted', 'progressText'],
      ['motivationMuted', 'motivationText'],
    ];
    for (const [muted, fg] of pairs) {
      const fill = over(c[muted], c.surface);
      expect({ pair: `${fg} on ${muted}`, ok: contrast(c[fg], fill) >= 4.5 }).toEqual({ pair: `${fg} on ${muted}`, ok: true });
    }
  });

  it('keeps text on filled buttons at 4.5:1 or more', () => {
    expect(contrast(c.onAccent, c.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.onDanger, c.danger)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps control boundaries and chart marks at 3:1 or more on cards', () => {
    expect(contrast(c.borderStrong, c.surface)).toBeGreaterThanOrEqual(3);
    for (const mark of ['accentText', 'hydration', 'progress', 'motivation'] as const) {
      expect({ mark, ok: contrast(c[mark], c.surface) >= 3 }).toEqual({ mark, ok: true });
    }
  });
});
