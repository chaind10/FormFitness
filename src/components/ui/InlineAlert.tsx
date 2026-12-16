import { CircleAlert, CircleCheck, Info } from 'lucide-react-native';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Button } from '@/components/ui/Button';
import { toneStyle } from '@/components/ui/display';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';

export interface InlineAlertProps {
  tone?: 'danger' | 'info' | 'success';
  title?: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** A message inside the page (form errors, notices). Announced to screen readers when it appears. */
export function InlineAlert({ tone = 'danger', title, message, actionLabel, onAction, style, testID }: InlineAlertProps) {
  const { colors } = useTheme();
  const t = toneStyle(tone === 'info' ? 'hydration' : tone === 'success' ? 'accent' : 'danger', colors);
  const Icon = tone === 'danger' ? CircleAlert : tone === 'success' ? CircleCheck : Info;
  return (
    <View
      testID={testID}
      accessibilityRole={tone === 'danger' ? 'alert' : undefined}
      accessibilityLiveRegion="polite"
      style={[styles.box, { backgroundColor: t.background }, style]}
    >
      <Icon size={18} color={t.icon} style={styles.icon} />
      <View style={styles.text}>
        {title ? <Text variant="supportingStrong">{title}</Text> : null}
        <Text variant="supporting" color="text">
          {message}
        </Text>
        {actionLabel && onAction ? <Button label={actionLabel} variant="ghost" size="compact" onPress={onAction} style={styles.action} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', gap: SPACING.sm, padding: SPACING.md, borderRadius: RADII.md },
  icon: { marginTop: 1 },
  text: { flex: 1, gap: SPACING.xxs },
  action: { marginLeft: -SPACING.sm, minWidth: 0, paddingHorizontal: SPACING.sm },
});
