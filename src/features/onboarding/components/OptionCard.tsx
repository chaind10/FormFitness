import { Check, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { toneStyle, type Tone } from '@/components/ui/display';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';

export interface OptionCardProps {
  title: string;
  description?: string;
  icon?: LucideIcon;
  tone?: Tone;
  selected: boolean;
  onPress: () => void;
  role?: 'radio' | 'checkbox';
  testID?: string;
}

/** A large selectable card for single or multiple choice questions: tinted icon tile, text, and a radio or check. */
export function OptionCard({ title, description, icon: Icon, tone = 'accent', selected, onPress, role = 'radio', testID }: OptionCardProps) {
  const { colors, scheme } = useTheme();
  const t = toneStyle(tone, colors);
  const mark = scheme === 'dark' ? colors.accent : colors.accentText;
  return (
    <PressableScale
      testID={testID}
      accessibilityRole={role}
      accessibilityLabel={description ? `${title}. ${description}` : title}
      aria-checked={selected}
      pressedOverlay
      pressedScale={0.99}
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      style={[
        styles.card,
        selected
          ? { backgroundColor: colors.accentSurface, borderColor: mark }
          : { backgroundColor: colors.surface, borderColor: scheme === 'dark' ? colors.surface : colors.border },
      ]}
    >
      {Icon ? (
        <View style={[styles.icon, { backgroundColor: t.background }]}>
          <Icon size={22} color={t.icon} strokeWidth={2.4} />
        </View>
      ) : null}
      <View style={styles.text}>
        <Text variant="cardTitle">{title}</Text>
        {description ? (
          <Text variant="supporting" color="textSecondary">
            {description}
          </Text>
        ) : null}
      </View>
      {role === 'radio' ? (
        <View style={[styles.radio, selected ? { backgroundColor: mark, borderColor: mark } : { borderColor: colors.borderStrong }]} />
      ) : (
        <View style={[styles.box, selected ? { backgroundColor: mark, borderColor: mark } : { borderColor: colors.borderStrong }]}>
          {selected ? <Check size={14} color={scheme === 'dark' ? colors.onAccent : '#FFFFFF'} strokeWidth={3} /> : null}
        </View>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADII.card,
    borderWidth: 1.5,
    minHeight: 80,
  },
  icon: { width: 52, height: 52, borderRadius: RADII.button, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 4 },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, alignSelf: 'flex-start', marginTop: 2 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
});
