import { NUTRIENT_KEYS, NUTRIENTS, type NutrientKey, type Nutrients } from '@shared/food-model.ts';
import { StyleSheet, View } from 'react-native';

import { meterColors, type MeterTone } from '@/components/ui/controls';
import { Divider } from '@/components/ui/display';
import { Text, type TextColor } from '@/components/ui/Text';
import { macroEnergySplit } from '@/features/nutrition/logic/nutrients';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';

/** Macro series in a fixed order. Colour carries identity; every value is also labelled. */
export const MACROS: readonly { key: 'protein_g' | 'carbs_g' | 'fat_g'; label: string; tone: MeterTone; split: 'protein' | 'carbs' | 'fat' }[] = [
  { key: 'protein_g', label: 'Protein', tone: 'progress', split: 'protein' },
  { key: 'carbs_g', label: 'Carbs', tone: 'motivation', split: 'carbs' },
  { key: 'fat_g', label: 'Fat', tone: 'hydration', split: 'fat' },
];

/** "12.5 g", "<0.1 g", "0 mg". Unknown values are not formatted at all. */
export function formatNutrient(key: NutrientKey, value: number): string {
  const def = NUTRIENTS[key];
  const factor = 10 ** def.precision;
  const rounded = Math.round(value * factor) / factor;
  if (value > 0 && rounded === 0) return `<${1 / factor} ${def.unit}`;
  return `${rounded.toLocaleString(undefined, { maximumFractionDigits: def.precision })} ${def.unit}`;
}

/** Text colour of each series' figure, as in the designs (the text variants meet 4.5:1). */
const FIGURE_TEXT: Record<(typeof MACROS)[number]['key'], TextColor> = {
  protein_g: 'progressText',
  carbs_g: 'motivationText',
  fat_g: 'hydrationText',
};

/** "165 kcal · 31 g protein · 0 g carbs · 3.6 g fat" as four figures in their series colours. */
export function MacroSummary({ nutrients, hideCalories, testID }: { nutrients: Nutrients; hideCalories: boolean; testID?: string }) {
  const kcal = nutrients.energy_kcal;
  return (
    <View style={styles.figures} testID={testID}>
      {hideCalories ? null : (
        <View accessible accessibilityLabel={kcal === undefined ? 'Calories not listed' : `${Math.round(kcal)} kilocalories`} style={styles.figure}>
          <Text variant="metric" tabular color={kcal === undefined ? 'textTertiary' : 'accentText'} numberOfLines={1} adjustsFontSizeToFit>
            {kcal === undefined ? '–' : Math.round(kcal).toLocaleString()}
          </Text>
          <Text variant="meta" color="textSecondary">
            {kcal === undefined ? 'kcal not listed' : 'kcal'}
          </Text>
        </View>
      )}
      {MACROS.map((m) => {
        const value = nutrients[m.key];
        const text = value === undefined ? 'not listed' : formatNutrient(m.key, value);
        return (
          <View key={m.key} accessible accessibilityLabel={`${m.label}: ${text}`} style={styles.figure}>
            <Text variant="metric" tabular color={value === undefined ? 'textTertiary' : FIGURE_TEXT[m.key]} numberOfLines={1} adjustsFontSizeToFit>
              {value === undefined ? '–' : text}
            </Text>
            <Text variant="meta" color="textSecondary">
              {m.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** Share of energy from protein, carbs and fat; hidden when no macro is listed. */
export function MacroSplitBar({ nutrients }: { nutrients: Nutrients }) {
  const { colors } = useTheme();
  const split = macroEnergySplit(nutrients);
  if (!split) return null;
  const parts = MACROS.map((m) => ({ ...m, share: split[m.split] })).filter((p) => p.share > 0);
  const spoken = parts.map((p) => `${p.label} ${Math.round(p.share * 100)} percent`).join(', ');
  return (
    <View accessible accessibilityLabel={`Energy from macronutrients: ${spoken}`} style={styles.splitWrap}>
      <View style={styles.split}>
        {parts.map((p) => (
          <View key={p.key} style={{ flex: p.share, backgroundColor: meterColors(p.tone, colors).fill }} />
        ))}
      </View>
      <View style={styles.splitLegend}>
        {parts.map((p) => (
          <Text key={p.key} variant="meta" color="textSecondary">
            {p.label} {Math.round(p.share * 100)}%
          </Text>
        ))}
      </View>
    </View>
  );
}

const DETAIL_GROUPS: { title: string; groups: (typeof NUTRIENTS)[NutrientKey]['group'][] }[] = [
  { title: 'Nutrition', groups: ['energy', 'macro', 'carb_detail', 'fat_detail'] },
  { title: 'Vitamins and minerals', groups: ['mineral', 'vitamin'] },
  { title: 'Other', groups: ['other'] },
];

function depthOf(key: NutrientKey): number {
  let depth = 0;
  let parent = NUTRIENTS[key].parent;
  while (parent) {
    depth += 1;
    parent = NUTRIENTS[parent].parent;
  }
  return depth;
}

/** Orders nutrients like a label: each detail row right after the row it belongs to. */
function labelOrder(keys: readonly NutrientKey[]): NutrientKey[] {
  const set = new Set(keys);
  const out: NutrientKey[] = [];
  const visit = (key: NutrientKey) => {
    if (!set.has(key) || out.includes(key)) return;
    out.push(key);
    for (const child of NUTRIENT_KEYS) if (NUTRIENTS[child].parent === key) visit(child);
  };
  for (const key of keys) if (!NUTRIENTS[key].parent || !set.has(NUTRIENTS[key].parent!)) visit(key);
  return out;
}

/** Every listed nutrient for the amount. Unknown values are left out rather than shown as zero. */
export function NutrientTable({ nutrients, hideCalories, testID }: { nutrients: Nutrients; hideCalories: boolean; testID?: string }) {
  const listed = NUTRIENT_KEYS.filter((k) => nutrients[k] !== undefined && !(hideCalories && k === 'energy_kcal'));
  if (listed.length === 0) {
    return (
      <Text variant="supporting" color="textSecondary" testID={testID}>
        No nutrition values are listed for this food.
      </Text>
    );
  }
  return (
    <View style={styles.table} testID={testID}>
      {DETAIL_GROUPS.map((section) => {
        const keys = labelOrder(listed.filter((k) => section.groups.includes(NUTRIENTS[k].group)));
        if (keys.length === 0) return null;
        return (
          <View key={section.title} style={styles.tableSection}>
            <Text variant="supportingStrong" color="textSecondary" accessibilityRole="header">
              {section.title}
            </Text>
            {keys.map((key, i) => {
              const depth = depthOf(key);
              return (
                <View key={key}>
                  {i > 0 ? <Divider /> : null}
                  <View accessible accessibilityLabel={`${NUTRIENTS[key].label}: ${formatNutrient(key, nutrients[key]!)}`} style={[styles.tableRow, { paddingLeft: depth * SPACING.md }]}>
                    <Text variant={depth === 0 ? 'bodyStrong' : 'body'} color={depth === 0 ? 'text' : 'textSecondary'} style={styles.flex}>
                      {NUTRIENTS[key].label}
                    </Text>
                    <Text variant="body" tabular>
                      {formatNutrient(key, nutrients[key]!)}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  figures: { flexDirection: 'row', gap: SPACING.sm },
  figure: { flex: 1, gap: 2, minWidth: 0 },
  splitWrap: { gap: SPACING.xs },
  split: { flexDirection: 'row', height: 8, borderRadius: RADII.sm, overflow: 'hidden', gap: 2 },
  splitLegend: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.xs },
  table: { gap: SPACING.lg },
  tableSection: { gap: SPACING.xs },
  tableRow: { flexDirection: 'row', alignItems: 'center', minHeight: 40, gap: SPACING.sm },
  flex: { flex: 1 },
});
