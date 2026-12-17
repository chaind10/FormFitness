import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState } from 'react';
import { AppState, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Defs, G, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Wordmark } from '@/components/brand/Wordmark';
import { DemoFigure } from '@/features/exercises/components/DemoFigure';
import { useLoopFrame } from '@/features/exercises/components/useLoopFrame';
import { EXERCISE_CATALOG } from '@/features/exercises/catalog/exercises';
import { demoPalette, musclesOf, renderFrame } from '@/features/exercises/demos/render';
import { floor } from '@/features/exercises/demos/props';
import { displayableDemo } from '@/features/exercises/demos/review';
import { loopDuration } from '@/features/exercises/demos/timeline';
import { getAppConfig } from '@/services/config/env';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';

/** The movement on the welcome screen. It is an exercise demo, so it follows the same sign-off rules. */
export const HERO_EXERCISE = 'back-squat';
const FRAME_RATE = 24;
/** Slower than the exercise screen: the hero is a backdrop, not a lesson. */
const HERO_SLOWDOWN = 1.35;

interface HeroAnimation {
  /** Seconds per loop. */
  total: number;
  frames: ReturnType<typeof renderFrame>[];
}

let heroCache: HeroAnimation | null | undefined;

/** The hero's frames, drawn once per app run. Null when the demo may not be shown in this build. */
function heroAnimation(): HeroAnimation | null {
  if (heroCache !== undefined) return heroCache;
  const shown = displayableDemo(HERO_EXERCISE, getAppConfig().appEnv);
  const exercise = EXERCISE_CATALOG.find((e) => e.id === HERO_EXERCISE);
  if (!shown || !exercise) {
    heroCache = null;
    return null;
  }
  const loop = loopDuration(shown.demo);
  const total = loop * HERO_SLOWDOWN;
  const count = Math.min(Math.max(Math.round(total * FRAME_RATE), 12), 160);
  const muscles = musclesOf(exercise);
  // A short floor under the feet: the demo's full-width floor reads as a stray line across the hero.
  const ground = floor(58, 152);
  const frame = (i: number) => [ground, ...renderFrame(shown.demo, (loop * i) / count, muscles).filter((s) => !(s.kind === 'path' && s.fill === 'floor'))];
  heroCache = { total, frames: Array.from({ length: count }, (_, i) => frame(i)) };
  return heroCache;
}

function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  return active;
}

/**
 * Brand artwork for the welcome screen, in place of the designs' photograph: the FORM figure
 * squatting in a slow loop, lit from behind, with the "form." wordmark on top. Production builds
 * show the figure only once its demo is signed off (docs/EXERCISE_MEDIA.md); until then, and for
 * anyone who prefers reduced motion, the art stays still or falls back to the progress rings.
 */
export function WelcomeHero({ height, topInset }: { height: number; topInset: number }) {
  const { colors, scheme, reduceMotion } = useTheme();
  const { width } = useWindowDimensions();
  const appActive = useAppActive();
  const [animation] = useState(heroAnimation);
  const { frame } = useLoopFrame(animation?.frames.length ?? 0, animation?.total ?? 0, Boolean(animation) && appActive && !reduceMotion);
  const palette = useMemo(() => demoPalette(scheme, colors.background), [scheme, colors.background]);

  const figureSize = Math.min(height * 0.98, width * 1.05, 520);
  return (
    <View style={[styles.root, { height }]}>
      <View style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {animation ? (
          <>
            <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
              <Defs>
                <RadialGradient id="heroGlow" cx="58%" cy="48%" r="55%">
                  <Stop offset="0" stopColor={colors.accent} stopOpacity={scheme === 'dark' ? 0.16 : 0.24} />
                  <Stop offset="1" stopColor={colors.background} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Rect x={0} y={0} width={width} height={height} fill={colors.background} />
              <Rect x={0} y={0} width={width} height={height} fill="url(#heroGlow)" />
            </Svg>
            <View style={[styles.figure, { top: topInset + (height - topInset - figureSize) * 0.55, left: (width - figureSize) / 2 + width * 0.06 }]}>
              <DemoFigure shapes={animation.frames[frame] ?? animation.frames[0]!} palette={palette} size={figureSize} />
            </View>
          </>
        ) : (
          <RingsArt width={width} height={height} />
        )}
        <LinearGradient colors={['transparent', colors.background]} locations={[0.6, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      </View>
      <View style={[styles.mark, { top: topInset + SPACING.sm }]}>
        <Wordmark size={30} />
      </View>
    </View>
  );
}

/** The three progress rings of the Today screen at hero scale. */
function RingsArt({ width, height }: { width: number; height: number }) {
  const { colors } = useTheme();
  const size = Math.min(width * 1.25, 560);
  const cx = width * 0.62;
  const cy = height * 0.42;
  const rings = [
    { r: size * 0.42, color: colors.accent, sweep: 0.78 },
    { r: size * 0.32, color: colors.hydration, sweep: 0.62 },
    { r: size * 0.22, color: colors.progress, sweep: 0.86 },
  ];
  const stroke = Math.max(14, size * 0.06);
  return (
    <Svg width={width} height={height}>
      <Defs>
        <RadialGradient id="glow" cx="62%" cy="40%" r="60%">
          <Stop offset="0" stopColor={colors.accent} stopOpacity={0.14} />
          <Stop offset="1" stopColor={colors.background} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={width} height={height} fill={colors.background} />
      <Rect x={0} y={0} width={width} height={height} fill="url(#glow)" />
      {rings.map((ring) => {
        const c = 2 * Math.PI * ring.r;
        return (
          <G key={ring.r} rotation={-90} origin={`${cx}, ${cy}`}>
            <Circle cx={cx} cy={cy} r={ring.r} stroke={ring.color} strokeOpacity={0.14} strokeWidth={stroke} fill="none" />
            <Circle
              cx={cx}
              cy={cy}
              r={ring.r}
              stroke={ring.color}
              strokeWidth={stroke}
              strokeLinecap="round"
              fill="none"
              strokeDasharray={`${c} ${c}`}
              strokeDashoffset={c * (1 - ring.sweep)}
            />
          </G>
        );
      })}
    </Svg>
  );
}

const styles = StyleSheet.create({
  root: { width: '100%', overflow: 'hidden' },
  figure: { position: 'absolute' },
  mark: { position: 'absolute', left: SPACING.screen },
});
