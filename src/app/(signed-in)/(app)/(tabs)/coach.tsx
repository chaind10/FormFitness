import { Info } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type ScrollViewInstance } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ErrorState, Section, Skeleton } from '@/components/ui/display';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { AnswerCard, AskBar, CoachMessage, PromptList, QuestionBubble, WeeklyInsightCard } from '@/features/ai-coach/components/CoachChat';
import { CoachInsightCard } from '@/features/ai-coach/components/CoachInsightCard';
import { coachAnswer, greeting, routeQuestion, SUGGESTED_PROMPTS, type CoachAnswer, type CoachContext, type CoachRoute } from '@/features/ai-coach/logic/answers';
import { TabHeader } from '@/features/app-shell/TabHeader';
import { useDashboardData } from '@/features/dashboard/useDashboardData';
import { useSessions } from '@/features/workouts/hooks';
import { useData } from '@/services/data/DataProvider';
import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';
import { createId } from '@/utils/ids';

/** Questions kept on screen; older ones scroll away. */
const MAX_THREAD = 8;

interface ThreadItem {
  id: string;
  question: string;
  answer: CoachAnswer;
}

export default function CoachScreen() {
  const data = useDashboardData();
  // Records in a workout analysis are judged against the full history, as on Progress.
  const history = useSessions();
  const { syncNow } = useData();
  const { colors, reduceMotion } = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  const [thread, setThread] = useState<ThreadItem[]>([]);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const chatY = useRef(0);
  const scrollTo = useRef<string | null>(null);

  const p = data.profile.data;
  const ctx = data.insightContext;
  const coach: CoachContext | null =
    p && ctx
      ? {
          today: data.today,
          firstName: p.displayName,
          isMinor: ctx.isMinor,
          goal: ctx.goal,
          hideWeight: ctx.hideWeight,
          hideCalories: ctx.hideCalories,
          unitSystem: p.unitSystem,
          workoutsPerWeek: data.workoutTarget,
          sessions: history.data ?? data.sessions.data ?? [],
          recentDays: ctx.recentDays,
          targets: ctx.targets,
          latestTrendKg: ctx.latestTrendKg,
        }
      : null;

  const ask = (route: CoachRoute, question: string) => {
    if (!coach) return;
    haptics.selection();
    const item: ThreadItem = { id: createId(), question, answer: coachAnswer(route, coach) };
    scrollTo.current = item.id;
    setThread((t) => [...t, item].slice(-MAX_THREAD));
  };

  /** Brings a new question to the top of the screen once it has been laid out. */
  const onItemLayout = (id: string) => (e: LayoutChangeEvent) => {
    if (scrollTo.current !== id) return;
    scrollTo.current = null;
    scrollRef.current?.scrollTo({ y: Math.max(0, chatY.current + e.nativeEvent.layout.y - SPACING.md), animated: !reduceMotion });
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      await syncNow();
      await Promise.all([data.profile.refetch(), data.targets.refetch(), data.sessions.refetch(), data.measurements.refetch(), history.refetch()]);
    } finally {
      setRefreshing(false);
    }
  };

  const more = data.insights.slice(1);

  return (
    <Screen insetBottom={false} tabRoot refreshing={refreshing} onRefresh={() => void refresh()} scrollRef={scrollRef} testID="coach-screen">
      <TabHeader title="Your coach." subtitle="Evidence-informed guidance, personalized." />

      {data.profile.isError ? (
        <ErrorState message="Your coach could not be loaded." onRetry={() => void data.profile.refetch()} />
      ) : data.loading || !coach ? (
        <View style={styles.stack}>
          <Skeleton height={148} radius={RADII.card} />
          <Skeleton height={52} radius={RADII.button} />
          <Skeleton height={220} radius={RADII.card} />
        </View>
      ) : (
        <>
          <WeeklyInsightCard insight={data.insights[0] ?? null} />
          <Button label="Analyze my workout" fullWidth onPress={() => ask('workout', 'Analyze my workout')} testID="analyze-workout" />

          <View
            style={styles.chat}
            onLayout={(e) => {
              chatY.current = e.nativeEvent.layout.y;
            }}
            testID="coach-chat"
          >
            <Text variant="section" accessibilityRole="header">
              Ask anything
            </Text>
            <CoachMessage text={greeting(p?.displayName ?? null)} />
            {thread.map((item) => (
              <View key={item.id} style={styles.exchange} onLayout={onItemLayout(item.id)}>
                <QuestionBubble text={item.question} />
                <AnswerCard answer={item.answer} />
              </View>
            ))}
            <PromptList prompts={SUGGESTED_PROMPTS} onPick={(topic, label) => ask(topic, label)} />
            <AskBar onAsk={(text) => ask(routeQuestion(text), text)} />
          </View>

          <View style={styles.note} accessible testID="coach-disclaimer">
            <Info size={16} color={colors.textTertiary} />
            <Text variant="supporting" color="textTertiary" style={styles.flex}>
              Recommendations include research references and limitations. Not medical advice.
            </Text>
          </View>

          {more.length > 0 ? (
            <Section title="More tips for you" testID="coach-more-tips">
              <View style={styles.stack} accessibilityRole="list">
                {more.map((insight) => (
                  <CoachInsightCard key={insight.id} insight={insight} />
                ))}
              </View>
            </Section>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: SPACING.md },
  chat: { gap: SPACING.sm },
  exchange: { gap: SPACING.sm },
  note: { flexDirection: 'row', gap: SPACING.xs, alignItems: 'flex-start' },
  flex: { flex: 1 },
});
