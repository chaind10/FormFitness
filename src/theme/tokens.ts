/**
 * FORM design tokens.
 *
 * Colours are semantic: components ask for `text`, `surface`, `hydration`… never for a hex value.
 * Every text/background pairing below was measured against WCAG 2.2:
 *   - body text ≥ 4.5:1 on background, surface and elevated surfaces
 *   - input borders and other component boundaries ≥ 3:1 on the surfaces they sit on
 *   - chart marks (rings, bars, lines) ≥ 3:1 on surface
 * Text never uses a series colour unless the `*Text` variant (which meets 4.5:1) is used.
 */
import type { TextStyle } from 'react-native';

export type ColorScheme = 'dark' | 'light';

export interface ThemeColors {
  background: string;
  surface: string;
  elevated: string;
  /** Hairline dividers and card outlines (decorative). */
  border: string;
  /** Boundaries that identify a control (text inputs, unselected chips): ≥ 3:1. */
  borderStrong: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  /** Primary action fill (lime) and the text drawn on it. */
  accent: string;
  onAccent: string;
  /** Hairline around accent fills where the fill alone has low contrast with the page. */
  accentBorder: string;
  /** Lime as text or an icon on the page background. */
  accentText: string;
  accentMuted: string;
  hydration: string;
  hydrationText: string;
  hydrationMuted: string;
  progress: string;
  progressText: string;
  progressMuted: string;
  motivation: string;
  motivationText: string;
  motivationMuted: string;
  danger: string;
  onDanger: string;
  dangerMuted: string;
  /**
   * Card fills tinted with a series colour: today's training (lime), water and consistency
   * (blue), training volume (purple) and the streak (orange). Text and series colours keep
   * ≥ 4.5:1 on them.
   */
  accentSurface: string;
  hydrationSurface: string;
  progressSurface: string;
  motivationSurface: string;
  /** Empty part of a segmented ring. */
  ringTrack: string;
  /** Darker shade of each series, used for the "beyond target" lap of a ring. */
  accentDeep: string;
  hydrationDeep: string;
  progressDeep: string;
  /** Modal scrim. */
  scrim: string;
  /** Overlay applied to pressed surfaces. */
  pressed: string;
  focus: string;
  tabBar: string;
  skeleton: string;
}

const dark: ThemeColors = {
  background: '#101211',
  surface: '#1C201C',
  elevated: '#262C25',
  border: '#343B32',
  borderStrong: '#707A6C', // 3.68:1 on surface, 3.19:1 on elevated
  text: '#F5F6F2', // 15.2:1 on surface
  textSecondary: '#A0A99D', // 6.80:1 on surface, 5.89:1 on elevated
  textTertiary: '#8C9589', // 5.32:1 on surface, 4.61:1 on elevated
  accent: '#C8F86B',
  onAccent: '#141714', // 14.7:1 on lime
  accentBorder: '#C8F86B',
  accentText: '#C8F86B', // 13.4:1 on surface
  accentMuted: 'rgba(200, 248, 107, 0.16)',
  hydration: '#8BC8ED', // 9.10:1 on surface
  hydrationText: '#8BC8ED',
  hydrationMuted: 'rgba(139, 200, 237, 0.16)',
  progress: '#C6A5FF', // 8.04:1 on surface
  progressText: '#C6A5FF',
  progressMuted: 'rgba(198, 165, 255, 0.16)',
  motivation: '#FFB66B', // 9.55:1 on surface
  motivationText: '#FFB66B',
  motivationMuted: 'rgba(255, 182, 107, 0.16)',
  danger: '#FF8A7A', // 7.20:1 on surface
  onDanger: '#141714', // 7.89:1
  dangerMuted: 'rgba(255, 138, 122, 0.14)',
  accentSurface: '#243322',
  hydrationSurface: '#22363F',
  progressSurface: '#2D2640',
  motivationSurface: '#3A2A20',
  ringTrack: '#343B32',
  accentDeep: '#7FA83A',
  hydrationDeep: '#4F8DB3',
  progressDeep: '#8E6BD1',
  scrim: 'rgba(0, 0, 0, 0.62)',
  pressed: 'rgba(255, 255, 255, 0.06)',
  focus: '#C8F86B',
  tabBar: '#151816',
  skeleton: '#262C25',
};

const light: ThemeColors = {
  background: '#F6F7F3',
  surface: '#FFFFFF',
  elevated: '#EEF0EA',
  border: '#DDE1D8',
  borderStrong: '#858E81', // 3.40:1 on white
  text: '#141714', // 16.8:1 on background
  textSecondary: '#5A6357', // 5.81:1 on background, 5.45:1 on elevated
  textTertiary: '#636C5F', // 5.08:1 on background, 4.76:1 on elevated
  accent: '#C8F86B', // dark text on lime: 14.7:1
  onAccent: '#141714',
  accentBorder: '#9CC74A',
  accentText: '#477309', // 5.24:1 on background, 4.91:1 on elevated
  accentMuted: 'rgba(71, 115, 9, 0.12)',
  hydration: '#0A7EA4', // 4.63:1 on white
  hydrationText: '#08708F', // 5.24:1 on background
  hydrationMuted: 'rgba(10, 126, 164, 0.12)',
  progress: '#8C4FD6', // 4.99:1 on white
  progressText: '#7B40C8', // 5.72:1 on background
  progressMuted: 'rgba(140, 79, 214, 0.12)',
  motivation: '#B35F00', // 4.61:1 on white
  motivationText: '#9A5200', // 5.45:1 on background
  motivationMuted: 'rgba(179, 95, 0, 0.12)',
  danger: '#B3261E', // 6.07:1 on background
  onDanger: '#FFFFFF', // 6.54:1
  dangerMuted: 'rgba(179, 38, 30, 0.1)',
  accentSurface: '#EAF4D6',
  hydrationSurface: '#E1EFF6',
  progressSurface: '#EFE6FA',
  motivationSurface: '#FAE9D9',
  ringTrack: '#DDE1D8',
  accentDeep: '#355806',
  hydrationDeep: '#065A75',
  progressDeep: '#5E2AA3',
  scrim: 'rgba(20, 23, 20, 0.45)',
  pressed: 'rgba(20, 23, 20, 0.06)',
  focus: '#477309',
  tabBar: '#FFFFFF',
  skeleton: '#E6E9E1',
};

export const COLORS: Record<ColorScheme, ThemeColors> = { dark, light };

/** Inter font family names as registered with expo-font. */
export const FONTS = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export type FontWeightName = keyof typeof FONTS;

export interface TypeStyle {
  fontSize: number;
  lineHeight: number;
  weight: FontWeightName;
  letterSpacing?: number;
  /** Cap for dynamic type so large titles never break layouts; body text scales further. */
  maxScale: number;
}

export const TYPOGRAPHY = {
  display: { fontSize: 36, lineHeight: 42, weight: 'bold', letterSpacing: -0.6, maxScale: 1.3 },
  title: { fontSize: 28, lineHeight: 34, weight: 'bold', letterSpacing: -0.4, maxScale: 1.4 },
  section: { fontSize: 20, lineHeight: 26, weight: 'semibold', letterSpacing: -0.2, maxScale: 1.6 },
  cardTitle: { fontSize: 17, lineHeight: 22, weight: 'semibold', letterSpacing: -0.1, maxScale: 1.8 },
  body: { fontSize: 15, lineHeight: 22, weight: 'regular', maxScale: 2 },
  bodyStrong: { fontSize: 15, lineHeight: 22, weight: 'semibold', maxScale: 2 },
  supporting: { fontSize: 13, lineHeight: 18, weight: 'regular', maxScale: 2 },
  supportingStrong: { fontSize: 13, lineHeight: 18, weight: 'semibold', maxScale: 2 },
  meta: { fontSize: 12, lineHeight: 16, weight: 'medium', letterSpacing: 0.2, maxScale: 2 },
  label: { fontSize: 16, lineHeight: 20, weight: 'semibold', maxScale: 1.6 },
  metric: { fontSize: 24, lineHeight: 28, weight: 'bold', letterSpacing: -0.4, maxScale: 1.4 },
} as const satisfies Record<string, TypeStyle>;

export type TypographyVariant = keyof typeof TYPOGRAPHY;

/** 8-point spacing scale (with 4 for hairline adjustments). */
export const SPACING = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
  /** Horizontal padding of every screen. */
  screen: 20,
  /** Vertical gap between screen sections. */
  section: 24,
  /** Inner padding of cards. */
  card: 16,
} as const;

export const RADII = {
  sm: 8,
  md: 12,
  button: 14,
  card: 16,
  lg: 20,
  xl: 24,
  pill: 999,
} as const;

export const SIZES = {
  /** Minimum touch target on every platform. */
  touch: 44,
  buttonHeight: 52,
  buttonCompactHeight: 44,
  /** Compact buttons never shrink to their label. */
  buttonCompactMinWidth: 112,
  inputHeight: 52,
  tabBarHeight: 64,
  iconSm: 18,
  icon: 22,
  iconLg: 28,
} as const;

export const MOTION = {
  fast: 150,
  base: 220,
  slow: 400,
  ring: 750,
  pressScale: 0.98,
} as const;

export function textStyleFor(variant: TypographyVariant): TextStyle {
  const style: TypeStyle = TYPOGRAPHY[variant];
  return {
    fontFamily: FONTS[style.weight],
    fontSize: style.fontSize,
    lineHeight: style.lineHeight,
    letterSpacing: style.letterSpacing,
  };
}
