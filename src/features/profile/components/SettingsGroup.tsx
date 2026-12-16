import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';

/** A titled card of settings rows, with hairline dividers between rows. */
export function SettingsGroup({ title, footer, children, testID }: { title?: string; footer?: string; children: ReactNode; testID?: string }) {
  const { colors } = useTheme();
  const rows = Children.toArray(children).filter(isValidElement);
  if (rows.length === 0) return null;
  return (
    <View style={styles.group} testID={testID}>
      {title ? (
        <Text variant="label" color="textSecondary" accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
      ) : null}
      <Card padded={false}>
        {rows.map((row, i) => (
          <Fragment key={row.key ?? i}>
            {i > 0 ? <View style={[styles.divider, { backgroundColor: colors.border }]} /> : null}
            {row}
          </Fragment>
        ))}
      </Card>
      {footer ? (
        <Text variant="supporting" color="textTertiary" style={styles.footer}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: SPACING.xs },
  title: { paddingHorizontal: SPACING.xxs },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: SPACING.card },
  footer: { paddingHorizontal: SPACING.xxs },
});
