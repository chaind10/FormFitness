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

/** A large selectable card for single or multiple choice questions. */
export function OptionCard({ title, description, icon: Icon, tone = 'accent', selected, onPress, role = 'radio', testID }: OptionCardProps) {
  const { colors, scheme } = useTheme();
  const t = toneStyle(tone, colors);
  const selectedBorder = scheme === 'dark' ? colors.accent : colors.accentText;
  return (
    <PressableScale
      testID={testID}
      accessibilityRole={role}
      accessibilityLabel={description ? `${title}. ${description}` : title}
      accessibilityState={{ checked: selected }}
      pressedOverlay
      pressedScale={0.99}
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: selected ? selectedBorder : colors.border,
          borderWidth: selected ? 2 : StyleSheet.hairlineWidth * 2,
        },
      ]}
    >
      {Icon ? (
        <View style={[styles.icon, { backgroundColor: t.background }]}>
          <Icon size={22} color={t.icon} strokeWidth={2.2} />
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
      <View
        style={[
          styles.check,
          selected ? { backgroundColor: selectedBorder, borderColor: selectedBorder } : { borderColor: colors.borderStrong },
          role === 'radio' ? styles.round : styles.square,
        ]}
      >
        {selected ? <Check size={14} color={scheme === 'dark' ? colors.onAccent : '#FFFFFF'} strokeWidth={3} /> : null}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, padding: SPACING.md, borderRadius: RADII.card, minHeight: 72 },
  icon: { width: 44, height: 44, borderRadius: RADII.md, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  check: { width: 24, height: 24, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  round: { borderRadius: 12 },
  square: { borderRadius: 6 },
});
