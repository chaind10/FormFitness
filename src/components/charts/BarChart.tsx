import { useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';

import { meterColors, type MeterTone } from '@/components/ui/controls';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';

export interface BarDatum {
  key: string;
  /** Short axis label, e.g. "1 Dec". */
  label: string;
  value: number;
  /** Readout for the selected bar, e.g. "12,400 kg · 4 sessions". */
  valueText: string;
  /** Full spoken description. */
  accessibilityLabel: string;
}

export interface BarChartProps {
  data: readonly BarDatum[];
  tone?: MeterTone;
  height?: number;
  reference?: { value: number; label: string } | null;
  testID?: string;
}

/** With more bars than this, only every few get an axis label, counted back from the newest. */
const DENSE_BARS = 8;
const MAX_LABELS = 6;
const LABEL_WIDTH = 56;

/** Bar with 4px rounded data end, square at the baseline. */
function barPath(x: number, y: number, w: number, h: number): string {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${y + h} Z`;
}

export function BarChart({ data, tone = 'progress', height = 150, reference = null, testID }: BarChartProps) {
  const { colors } = useTheme();
  const { fill } = meterColors(tone, colors);
  const [width, setWidth] = useState(0);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const max = Math.max(...data.map((d) => d.value), reference?.value ?? 0, 1) * 1.1;
  const slot = data.length > 0 ? width / data.length : 0;
  const barW = Math.max(Math.min(24, slot * 0.56), 2);
  const top = 6;
  const innerH = height - top;
  const selected = data.find((d) => d.key === selectedKey) ?? data[data.length - 1] ?? null;
  const step = data.length > DENSE_BARS ? Math.ceil(data.length / MAX_LABELS) : 1;

  return (
    <View testID={testID} style={styles.container}>
      <View style={styles.readout} accessibilityLiveRegion="polite">
        {selected ? (
          <>
            <Text variant="meta" color="textSecondary">
              {selected.label}
            </Text>
            <Text variant="supportingStrong" tabular>
              {selected.valueText}
            </Text>
          </>
        ) : null}
      </View>
      <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} style={{ height }}>
        {width > 0 ? (
          <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
            <Line x1={0} x2={width} y1={height - 0.5} y2={height - 0.5} stroke={colors.border} strokeWidth={1} />
            {reference && reference.value > 0 ? (
              <Line
                x1={0}
                x2={width}
                y1={top + innerH * (1 - reference.value / max)}
                y2={top + innerH * (1 - reference.value / max)}
                stroke={colors.textTertiary}
                strokeWidth={1.5}
                strokeDasharray="5 5"
              />
            ) : null}
            {data.map((d, i) => {
              const h = (d.value / max) * innerH;
              const x = i * slot + (slot - barW) / 2;
              const isSelected = selected?.key === d.key;
              return <Path key={d.key} d={barPath(x, top + innerH - h, barW, h)} fill={fill} opacity={isSelected ? 1 : 0.55} />;
            })}
          </Svg>
        ) : null}
        <View style={styles.hitRow}>
          {data.map((d) => (
            <Pressable
              key={d.key}
              style={styles.hit}
              accessibilityRole="button"
              accessibilityLabel={d.accessibilityLabel}
              aria-selected={selected?.key === d.key}
              onPress={() => setSelectedKey(d.key)}
            />
          ))}
        </View>
      </View>
      {step === 1 ? (
        <View style={styles.labels}>
          {data.map((d) => (
            <Text key={d.key} variant="meta" color={selected?.key === d.key ? 'text' : 'textTertiary'} align="center" numberOfLines={1} style={styles.label} maxFontSizeMultiplier={1.2}>
              {d.label}
            </Text>
          ))}
        </View>
      ) : (
        // Too many bars for a label each: a few, centred under their bars and kept inside the chart.
        <View style={styles.sparseLabels} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {width > 0
            ? data.map((d, i) =>
                (data.length - 1 - i) % step === 0 ? (
                  <Text
                    key={d.key}
                    variant="meta"
                    color="textTertiary"
                    align="center"
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.2}
                    style={[styles.sparseLabel, { left: Math.min(Math.max(i * slot + slot / 2 - LABEL_WIDTH / 2, 0), Math.max(width - LABEL_WIDTH, 0)) }]}
                  >
                    {d.label}
                  </Text>
                ) : null,
              )
            : null}
        </View>
      )}
      {reference && reference.value > 0 ? (
        <Text variant="meta" color="textTertiary">
          {`- - ${reference.label}`}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: SPACING.xs },
  readout: { minHeight: 38, justifyContent: 'flex-end' },
  hitRow: { ...StyleSheet.absoluteFill, flexDirection: 'row' },
  hit: { flex: 1 },
  labels: { flexDirection: 'row' },
  label: { flex: 1 },
  sparseLabels: { height: 20 },
  sparseLabel: { position: 'absolute', top: 0, width: LABEL_WIDTH },
});
