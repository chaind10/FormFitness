import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';
import { MOTION } from '@/theme/tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface PressableScaleProps extends Omit<PressableProps, 'style' | 'children'> {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  /** Scale while pressed; 1 disables the effect. Reduced-motion settings always disable it. */
  pressedScale?: number;
  /** Draws a translucent overlay while pressed (on top of the background, below nothing). */
  pressedOverlay?: boolean;
}

/**
 * Pressable with a subtle scale-down and an optional overlay while pressed. When the person
 * prefers reduced motion only the overlay remains.
 */
export function PressableScale({
  style,
  pressedScale = MOTION.pressScale,
  pressedOverlay = false,
  onPressIn,
  onPressOut,
  children,
  ...rest
}: PressableScaleProps) {
  const { colors, reduceMotion } = useTheme();
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const animate = !reduceMotion && pressedScale !== 1;
  const radius = StyleSheet.flatten(style)?.borderRadius;

  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        if (animate) scale.value = withTiming(pressedScale, { duration: MOTION.fast });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (animate) scale.value = withTiming(1, { duration: MOTION.fast });
        onPressOut?.(e);
      }}
      style={[style, animate ? animatedStyle : null]}
    >
      {({ pressed }) => (
        <>
          {children}
          {pressedOverlay && pressed ? (
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { backgroundColor: colors.pressed, borderRadius: radius }]}
            />
          ) : null}
        </>
      )}
    </AnimatedPressable>
  );
}
