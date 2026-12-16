import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Defs, G, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useTheme } from '@/theme/ThemeProvider';

/**
 * Brand artwork for the welcome screen: the three progress rings of the Today screen at hero
 * scale. It is original vector art, so it needs no image licence. To use a photograph instead,
 * add a licensed image and render it here (see docs/ASSETS.md); keep the gradient for legibility.
 */
export function WelcomeHero({ height }: { height: number }) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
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
    <View style={[styles.root, { height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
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
      <LinearGradient
        colors={['transparent', colors.background]}
        locations={[0.35, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
    </View>
  );
}

const styles = StyleSheet.create({ root: { width: '100%', overflow: 'hidden' } });
