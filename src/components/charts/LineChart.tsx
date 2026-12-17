import { useId, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';

import { meterColors, type MeterTone } from '@/components/ui/controls';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';

export interface LinePoint {
  /** Any increasing number (day index, timestamp). */
  x: number;
  /** Raw measurement shown as a dot. */
  y: number;
  /** Smoothed value drawn as the line. */
  trend: number;
  /** Short label for the selection readout, e.g. "12 Dec". */
  label: string;
}

export interface LineChartProps {
  points: readonly LinePoint[];
  formatY: (value: number) => string;
  tone?: MeterTone;
  height?: number;
  /** Privacy: draw the shape without any numbers. */
  hideValues?: boolean;
  reference?: { y: number; label: string } | null;
  /**
   * "area" draws the trend over a soft fill with no grid or dots, and shows the reading only while
   * the chart is pressed, for charts on a tinted card whose headline already states the latest value.
   */
  variant?: 'line' | 'area';
  accessibilityLabel: string;
  testID?: string;
}

const PAD = { top: 12, bottom: 8, left: 4, right: 4 };

function niceBounds(values: number[], reference: number | null): { min: number; max: number } {
  const all = reference !== null ? [...values, reference] : values;
  let min = Math.min(...all);
  let max = Math.max(...all);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1 };
  const span = Math.max(max - min, Math.abs(max) * 0.02, 1);
  min -= span * 0.15;
  max += span * 0.15;
  return { min, max };
}

/**
 * Trend line over raw measurements. Press and drag to read any point; the latest point is shown
 * by default so the chart is readable without interaction.
 */
export function LineChart({
  points,
  formatY,
  tone = 'progress',
  height = 180,
  hideValues = false,
  reference = null,
  variant = 'line',
  accessibilityLabel,
  testID,
}: LineChartProps) {
  const { colors } = useTheme();
  const { fill } = meterColors(tone, colors);
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  // SVG ids are global on the web, so each chart's gradient gets its own.
  const gradientId = `line-fill-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const area = variant === 'area';

  const sorted = [...points].sort((a, b) => a.x - b.x);
  const active = area && selected === null ? null : (sorted[selected ?? sorted.length - 1] ?? null);
  const { min, max } = niceBounds(
    sorted.flatMap((p) => [p.y, p.trend]),
    reference?.y ?? null,
  );
  const xMin = sorted[0]?.x ?? 0;
  const xMax = sorted[sorted.length - 1]?.x ?? 1;
  const innerW = Math.max(width - PAD.left - PAD.right, 1);
  const innerH = height - PAD.top - PAD.bottom;
  const sx = (x: number) => PAD.left + (xMax === xMin ? innerW / 2 : ((x - xMin) / (xMax - xMin)) * innerW);
  const sy = (y: number) => PAD.top + (1 - (y - min) / (max - min)) * innerH;

  const path = sorted.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.x).toFixed(1)},${sy(p.trend).toFixed(1)}`).join(' ');
  const baseline = (height - PAD.bottom).toFixed(1);
  const areaPath =
    area && sorted.length > 1 ? `${path} L${sx(sorted[sorted.length - 1]!.x).toFixed(1)},${baseline} L${sx(sorted[0]!.x).toFixed(1)},${baseline} Z` : null;

  const selectAt = (e: GestureResponderEvent) => {
    if (sorted.length === 0 || width === 0) return;
    const x = e.nativeEvent.locationX;
    let best = 0;
    let bestDist = Infinity;
    sorted.forEach((p, i) => {
      const d = Math.abs(sx(p.x) - x);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    setSelected(best);
  };

  const reading = active ? (
    <>
      <Text variant="meta" color="textSecondary">
        {active.label}
      </Text>
      {hideValues ? null : (
        <Text variant="supportingStrong" tabular>
          {formatY(active.y)}
          <Text variant="supporting" color="textSecondary">
            {`  ·  trend ${formatY(active.trend)}`}
          </Text>
        </Text>
      )}
    </>
  ) : null;

  return (
    <View testID={testID} style={styles.container}>
      {area ? null : (
        <View style={styles.readout} accessibilityLiveRegion="polite">
          {reading}
        </View>
      )}
      <View
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        style={{ height }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel}
        onStartShouldSetResponder={() => true}
        onResponderGrant={selectAt}
        onResponderMove={selectAt}
        onResponderRelease={() => setSelected(null)}
        onResponderTerminate={() => setSelected(null)}
      >
        {width > 0 && sorted.length > 0 ? (
          <Svg width={width} height={height}>
            {areaPath ? (
              <>
                <Defs>
                  <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={fill} stopOpacity={0.4} />
                    <Stop offset="1" stopColor={fill} stopOpacity={0} />
                  </LinearGradient>
                </Defs>
                <Path d={areaPath} fill={`url(#${gradientId})`} />
              </>
            ) : null}
            {area
              ? null
              : [0, 0.5, 1].map((t) => (
                  <Line
                    key={t}
                    x1={PAD.left}
                    x2={width - PAD.right}
                    y1={PAD.top + t * innerH}
                    y2={PAD.top + t * innerH}
                    stroke={colors.border}
                    strokeWidth={1}
                  />
                ))}
            {reference ? (
              <Line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={sy(reference.y)}
                y2={sy(reference.y)}
                stroke={colors.textTertiary}
                strokeWidth={1.5}
                strokeDasharray="5 5"
              />
            ) : null}
            {area ? null : sorted.map((p) => <Circle key={`d${p.x}`} cx={sx(p.x)} cy={sy(p.y)} r={4} fill={fill} opacity={0.35} />)}
            {sorted.length > 1 ? (
              <Path d={path} stroke={fill} strokeWidth={area ? 3 : 2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            ) : null}
            {active ? (
              <>
                <Line x1={sx(active.x)} x2={sx(active.x)} y1={PAD.top} y2={height - PAD.bottom} stroke={colors.borderStrong} strokeWidth={1} />
                <Circle cx={sx(active.x)} cy={sy(active.trend)} r={6} fill={fill} stroke={colors.surface} strokeWidth={2} />
              </>
            ) : null}
          </Svg>
        ) : null}
        {area && reading ? (
          <View pointerEvents="none" style={[styles.overlay, { backgroundColor: colors.elevated }]} accessibilityLiveRegion="polite">
            {reading}
          </View>
        ) : null}
      </View>
      {reference && !hideValues ? (
        <Text variant="meta" color="textTertiary">
          {`- - ${reference.label} ${formatY(reference.y)}`}
        </Text>
      ) : null}
      {sorted.length > 1 ? (
        <View style={styles.axis}>
          <Text variant="meta" color="textTertiary">
            {sorted[0]!.label}
          </Text>
          <Text variant="meta" color="textTertiary">
            {sorted[sorted.length - 1]!.label}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: SPACING.xs },
  readout: { minHeight: 38, justifyContent: 'flex-end' },
  overlay: { position: 'absolute', top: 0, left: 0, paddingHorizontal: SPACING.xs, paddingVertical: SPACING.xxs, borderRadius: 8 },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
});
