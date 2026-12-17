import { useEffect, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { meterColors, type MeterTone } from '@/components/ui/controls';
import { useTheme } from '@/theme/ThemeProvider';
import { MOTION } from '@/theme/tokens';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** The designs draw rings as four segments, centred on the top, right, bottom and left. */
export const RING_SEGMENTS = 4;
/** Visible gap between segments, as a share of a quarter turn. */
const GAP_SHARE = 0.38;

export interface ProgressRingProps {
  /** Amount so far; null means nothing logged. */
  value: number | null;
  /** Goal; null or ≤ 0 means no target is set (the track is drawn dotted). */
  target: number | null;
  tone: MeterTone;
  size?: number;
  strokeWidth?: number;
  /** Privacy: draw only the track, never the amount. */
  hidden?: boolean;
  /** Content centred inside the ring (value, label). */
  children?: ReactNode;
  accessibilityLabel: string;
  /** Spoken value, e.g. "1,250 of 2,100 kilocalories". */
  valueText: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/** Fraction of the goal to draw: 0..2 (a second, darker lap shows progress beyond the goal). */
export function ringProgress(value: number | null, target: number | null, hidden = false): number {
  if (hidden || value === null || target === null || !Number.isFinite(value) || !Number.isFinite(target) || target <= 0) return 0;
  return Math.min(Math.max(value / target, 0), 2);
}

/**
 * How much of each segment is filled for a lap's progress (0..1): segments fill in turn, clockwise
 * from the top, so the ring still reads as a continuous amount.
 */
export function segmentFills(progress: number, segments = RING_SEGMENTS): number[] {
  const p = Number.isFinite(progress) ? Math.min(Math.max(progress, 0), 1) : 0;
  return Array.from({ length: segments }, (_, i) => Math.min(Math.max(p * segments - i, 0), 1));
}

interface Geometry {
  center: number;
  radius: number;
  circumference: number;
  /** Stroked length of a full segment, not counting the round caps. */
  dash: number;
  strokeWidth: number;
}

/** Clockwise angle from the top, in degrees, where segment `index` starts. */
function segmentStart(index: number, g: Geometry): number {
  const half = (g.dash / 2 / g.radius) * (180 / Math.PI);
  return index * (360 / RING_SEGMENTS) - half;
}

function fillOf(progress: number, index: number): number {
  'worklet';
  const p = Math.min(Math.max(progress, 0), 1);
  return Math.min(Math.max(p * RING_SEGMENTS - index, 0), 1);
}

function SegmentArc({ index, fill, color, g }: { index: number; fill: number; color: string; g: Geometry }) {
  if (fill <= 0.002) return null;
  return (
    <Circle
      cx={g.center}
      cy={g.center}
      r={g.radius}
      fill="none"
      stroke={color}
      strokeWidth={g.strokeWidth}
      strokeLinecap="round"
      strokeDasharray={`${fill * g.dash} ${g.circumference}`}
      rotation={segmentStart(index, g) - 90}
      origin={`${g.center}, ${g.center}`}
    />
  );
}

function AnimatedSegmentArc({ index, lap, progress, color, g }: { index: number; lap: 0 | 1; progress: SharedValue<number>; color: string; g: Geometry }) {
  const props = useAnimatedProps(() => {
    const f = fillOf(progress.value - lap, index);
    return { strokeDasharray: [Math.max(f * g.dash, 0.001), g.circumference], strokeOpacity: f > 0.002 ? 1 : 0 };
  });
  return (
    <AnimatedCircle
      cx={g.center}
      cy={g.center}
      r={g.radius}
      fill="none"
      stroke={color}
      strokeWidth={g.strokeWidth}
      strokeLinecap="round"
      rotation={segmentStart(index, g) - 90}
      origin={`${g.center}, ${g.center}`}
      animatedProps={props}
    />
  );
}

/**
 * A meter ring in four segments, as in the designs. Over-target progress is shown as a darker
 * second lap rather than a warning colour: exceeding a target is information, never a failure.
 */
export function ProgressRing({
  value,
  target,
  tone,
  size = 104,
  strokeWidth = 10,
  hidden = false,
  children,
  accessibilityLabel,
  valueText,
  testID,
  style,
}: ProgressRingProps) {
  const { colors, reduceMotion } = useTheme();
  const { fill, deep } = meterColors(tone, colors);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const quarter = circumference / RING_SEGMENTS;
  const g: Geometry = {
    center: size / 2,
    radius,
    circumference,
    dash: Math.max(quarter * (1 - GAP_SHARE) - strokeWidth, quarter * 0.2),
    strokeWidth,
  };
  const shown = ringProgress(value, target, hidden);
  const hasTarget = target !== null && target > 0;
  const animate = Platform.OS !== 'web' && !reduceMotion;

  const progress = useSharedValue(animate ? 0 : shown);
  useEffect(() => {
    progress.value = animate ? withTiming(shown, { duration: MOTION.ring, easing: Easing.out(Easing.cubic) }) : shown;
  }, [animate, progress, shown]);

  const indexes = Array.from({ length: RING_SEGMENTS }, (_, i) => i);
  const main = segmentFills(Math.min(shown, 1));
  const lap = segmentFills(Math.max(shown - 1, 0));

  return (
    <View
      testID={testID}
      style={[{ width: size, height: size }, style]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: valueText }}
    >
      <Svg width={size} height={size}>
        <Circle
          cx={g.center}
          cy={g.center}
          r={radius}
          fill="none"
          stroke={hasTarget && !hidden ? colors.ringTrack : colors.border}
          strokeWidth={hasTarget || hidden ? Math.max(strokeWidth * 0.55, 3) : strokeWidth}
          strokeDasharray={hasTarget || hidden ? undefined : '2 7'}
          strokeLinecap={hasTarget || hidden ? undefined : 'round'}
        />
        {animate
          ? indexes.map((i) => (
              <AnimatedSegmentArc key={`m${i}`} index={i} lap={0} progress={progress} color={fill} g={g} />
            ))
          : indexes.map((i) => <SegmentArc key={`m${i}`} index={i} fill={main[i]!} color={fill} g={g} />)}
        {animate
          ? indexes.map((i) => <AnimatedSegmentArc key={`l${i}`} index={i} lap={1} progress={progress} color={deep} g={g} />)
          : indexes.map((i) => <SegmentArc key={`l${i}`} index={i} fill={lap[i]!} color={deep} g={g} />)}
      </Svg>
      <View style={styles.center} pointerEvents="none">
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: 14 },
});
