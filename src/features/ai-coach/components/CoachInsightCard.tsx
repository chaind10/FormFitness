import { router } from 'expo-router';
import { CalendarCheck, Compass, Droplet, Dumbbell, Moon, Utensils, type LucideIcon } from 'lucide-react-native';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { toneStyle, type Tone } from '@/components/ui/display';
import { Text } from '@/components/ui/Text';
import type { Insight, InsightCategory } from '@/features/ai-coach/logic/insights';
import { safeInternalHref } from '@/features/dashboard/components/InsightCard';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';

export const INSIGHT_CATEGORIES: Record<InsightCategory, { label: string; icon: LucideIcon; tone: Tone }> = {
  getting_started: { label: 'Getting started', icon: Compass, tone: 'accent' },
  training: { label: 'Training', icon: Dumbbell, tone: 'accent' },
  nutrition: { label: 'Nutrition', icon: Utensils, tone: 'progress' },
  hydration: { label: 'Hydration', icon: Droplet, tone: 'hydration' },
  recovery: { label: 'Recovery', icon: Moon, tone: 'hydration' },
  consistency: { label: 'Consistency', icon: CalendarCheck, tone: 'hydration' },
};

/** One coaching tip on the Coach tab, labelled with its topic. */
export const CoachInsightCard = memo(function CoachInsightCard({ insight }: { insight: Insight }) {
  const { colors } = useTheme();
  const meta = INSIGHT_CATEGORIES[insight.category];
  const t = toneStyle(meta.tone, colors);
  const Icon = meta.icon;
  const href = insight.action ? safeInternalHref(insight.action.href) : null;
  return (
    <Card style={styles.card} testID={`coach-insight-${insight.id}`}>
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: t.background }]}>
          <Icon size={18} color={t.icon} />
        </View>
        <Text variant="meta" color={t.text} weight="semibold" style={styles.flex}>
          {meta.label.toUpperCase()}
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
});

const styles = StyleSheet.create({
  card: { gap: SPACING.xs },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, marginBottom: SPACING.xxs },
  icon: { width: 28, height: 28, borderRadius: RADII.sm, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  action: { alignSelf: 'flex-start', marginTop: SPACING.xs },
});
