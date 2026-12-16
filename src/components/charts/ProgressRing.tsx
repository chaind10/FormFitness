import { useEffect, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G } from 'react-native-svg';

import { meterColors, type MeterTone } from '@/components/ui/controls';
import { useTheme } from '@/theme/ThemeProvider';
import { MOTION } from '@/theme/tokens';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export interface ProgressRingProps {
  /** Amount so far; null means nothing logged. */
  value: number | null;
  /** Goal; null or ≤ 0 means no target is set (the track is drawn dashed). */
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
 * A meter ring. Over-target progress is shown as a darker second lap rather than a warning colour:
 * exceeding a target is information, never a failure.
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
  const { fill, track, deep } = meterColors(tone, colors);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;
  const shown = ringProgress(value, target, hidden);
  const hasTarget = target !== null && target > 0;
  const animate = Platform.OS !== 'web' && !reduceMotion;

  const progress = useSharedValue(animate ? 0 : shown);
  useEffect(() => {
    progress.value = animate ? withTiming(shown, { duration: MOTION.ring, easing: Easing.out(Easing.cubic) }) : shown;
  }, [animate, progress, shown]);

  const mainProps = useAnimatedProps(() => {
    const p = Math.min(progress.value, 1);
    return { strokeDashoffset: circumference * (1 - p), strokeOpacity: p > 0.002 ? 1 : 0 };
  });
  const lapProps = useAnimatedProps(() => {
    const p = Math.min(Math.max(progress.value - 1, 0), 1);
    return { strokeDashoffset: circumference * (1 - p), strokeOpacity: p > 0.002 ? 1 : 0 };
  });

  const common = {
    cx: center,
    cy: center,
    r: radius,
    fill: 'none',
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeDasharray: `${circumference} ${circumference}`,
  };
  const main = Math.min(shown, 1);
  const lap = Math.min(Math.max(shown - 1, 0), 1);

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
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={hasTarget && !hidden ? track : colors.border}
          strokeWidth={strokeWidth}
          strokeDasharray={hasTarget || hidden ? undefined : '2 7'}
          strokeLinecap={hasTarget || hidden ? undefined : 'round'}
        />
        <G rotation={-90} origin={`${center}, ${center}`}>
          {animate ? (
            <>
              <AnimatedCircle {...common} stroke={fill} animatedProps={mainProps} />
              <AnimatedCircle {...common} stroke={deep} animatedProps={lapProps} />
            </>
          ) : (
            <>
              {main > 0.002 ? <Circle {...common} stroke={fill} strokeDashoffset={circumference * (1 - main)} /> : null}
              {lap > 0.002 ? <Circle {...common} stroke={deep} strokeDashoffset={circumference * (1 - lap)} /> : null}
            </>
          )}
        </G>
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
