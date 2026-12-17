import { router } from 'expo-router';
import { ArrowRight, Sparkles } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Eyebrow } from '@/components/ui/display';
import { Text } from '@/components/ui/Text';
import type { Insight } from '@/features/ai-coach/logic/insights';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';
import { safeInternalHref } from '@/utils/href';

/** One coaching tip on Today. The whole card follows the tip's action, when it has one. */
export function InsightCard({ insight, compact = false }: { insight: Insight; compact?: boolean }) {
  const { colors } = useTheme();
  const href = insight.action ? safeInternalHref(insight.action.href) : null;
  const content = (
    <>
      <Eyebrow label={compact ? 'Insight' : 'Coach insight'} tone="accent" icon={Sparkles} />
      <View style={styles.titleRow}>
        <Text variant="bodyStrong" style={styles.flex}>
          {insight.title}
        </Text>
        {href ? <ArrowRight size={18} color={colors.text} /> : null}
      </View>
      <Text variant="supporting" color="textSecondary">
        {insight.body}
      </Text>
      {insight.action && href ? (
        <Text variant="supportingStrong" color="accentText">
          {insight.action.label}
        </Text>
      ) : null}
    </>
  );
  if (href && insight.action) {
    return (
      <Card
        style={styles.card}
        onPress={() => router.navigate(href)}
        accessibilityLabel={`Coach insight. ${insight.title}. ${insight.body}`}
        accessibilityHint={insight.action.label}
        testID={`insight-${insight.id}`}
      >
        {content}
      </Card>
    );
  }
  return (
    <Card style={styles.card} testID={`insight-${insight.id}`}>
      {content}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  flex: { flex: 1 },
});
