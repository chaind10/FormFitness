import { Info, MessageCircle, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Badge, EmptyState, ErrorState, Skeleton, toneStyle } from '@/components/ui/display';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { CoachInsightCard } from '@/features/ai-coach/components/CoachInsightCard';
import { TabHeader } from '@/features/app-shell/TabHeader';
import { useDashboardData } from '@/features/dashboard/useDashboardData';
import { useData } from '@/services/data/DataProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';

export default function CoachScreen() {
  const data = useDashboardData();
  const { syncNow } = useData();
  const { colors } = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  const ai = toneStyle('progress', colors);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await syncNow();
      await Promise.all([data.profile.refetch(), data.targets.refetch(), data.sessions.refetch(), data.measurements.refetch()]);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <Screen insetBottom={false} tabRoot refreshing={refreshing} onRefresh={() => void refresh()} testID="coach-screen">
      <TabHeader title="Coach" subtitle="Tips worked out from what you log" />

      {data.profile.isError ? (
        <ErrorState message="Your coaching tips could not be loaded." onRetry={() => void data.profile.refetch()} />
      ) : data.loading ? (
        <View style={styles.stack}>
          <Skeleton height={150} radius={16} />
          <Skeleton height={150} radius={16} />
        </View>
      ) : data.insights.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          tone="progress"
          title="Nothing to flag right now"
          message="Keep logging workouts, food and water, and new tips will show up here."
          compact
          testID="coach-empty"
        />
      ) : (
        <View style={styles.stack} accessibilityRole="list">
          {data.insights.map((insight) => (
            <CoachInsightCard key={insight.id} insight={insight} />
          ))}
        </View>
      )}

      <Card variant="outline" style={styles.chat} testID="coach-chat-unavailable">
        <View style={styles.chatHeader}>
          <View style={[styles.icon, { backgroundColor: ai.background }]}>
            <MessageCircle size={18} color={ai.icon} />
          </View>
          <Text variant="cardTitle" style={styles.flex}>
            Coach chat
          </Text>
          <Badge label="Coming later" tone="neutral" />
        </View>
        <Text variant="body" color="textSecondary">
          Chat isn’t connected yet. When it is, you’ll be able to ask questions about your training and food here. Nothing you log is sent anywhere for this today.
        </Text>
      </Card>

      <View style={styles.note} accessible>
        <Info size={16} color={colors.textTertiary} />
        <Text variant="supporting" color="textTertiary" style={styles.flex}>
          Tips are general guidance worked out on your device, not medical advice. For pain, injury, illness, pregnancy or concerns about eating, talk to a qualified professional.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: SPACING.md },
  chat: { gap: SPACING.sm },
  chatHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  icon: { width: 32, height: 32, borderRadius: RADII.sm, alignItems: 'center', justifyContent: 'center' },
  note: { flexDirection: 'row', gap: SPACING.xs, alignItems: 'flex-start' },
  flex: { flex: 1 },
});
