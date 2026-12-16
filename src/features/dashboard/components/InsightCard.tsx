import { router, type Href } from 'expo-router';
import { Sparkles } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { toneStyle } from '@/components/ui/display';
import { Text } from '@/components/ui/Text';
import type { Insight } from '@/features/ai-coach/logic/insights';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';

/** Only app-internal paths are followed, so an insight can never open an external link. */
export function safeInternalHref(href: string): Href | null {
  return /^\/[a-z0-9\-/?=&_.]*$/i.test(href) && !href.startsWith('//') ? (href as Href) : null;
}

export function InsightCard({ insight, compact = false }: { insight: Insight; compact?: boolean }) {
  const { colors } = useTheme();
  const t = toneStyle('progress', colors);
  const href = insight.action ? safeInternalHref(insight.action.href) : null;
  return (
    <Card style={styles.card} testID={`insight-${insight.id}`}>
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: t.background }]}>
          <Sparkles size={18} color={t.icon} />
        </View>
        <Text variant="meta" color="progressText" weight="semibold" style={styles.flex}>
          {compact ? 'INSIGHT' : 'COACH INSIGHT'}
        </Text>
      </View>
      <Text variant="cardTitle">{insight.title}</Text>
      <Text variant="body" color="textSecondary">
        {insight.body}
      </Text>
      {insight.action && href ? (
        <Button label={insight.action.label} variant="outline" size="compact" onPress={() => router.navigate(href)} style={styles.action} />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.xs },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, marginBottom: SPACING.xxs },
  icon: { width: 28, height: 28, borderRadius: RADII.sm, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  action: { alignSelf: 'flex-start', marginTop: SPACING.xs },
});
