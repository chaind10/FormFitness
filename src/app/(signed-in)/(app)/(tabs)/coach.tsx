import { Info } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent, type ScrollViewInstance } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ErrorState, Section, Skeleton } from '@/components/ui/display';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { aiConfigured, askAiCoach, buildAiSummary, fallbackNotice, getAiConsent, setAiConsent, type AiConsent } from '@/features/ai-coach/ai-service';
import { AiConsentCard, AiPendingCard, AiReplyCard, AnswerCard, AskBar, CoachMessage, CoachNotice, PromptList, QuestionBubble, WeeklyInsightCard } from '@/features/ai-coach/components/CoachChat';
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

type ThreadItem = { id: string; question: string } & (
  | { kind: 'local'; answer: CoachAnswer; notice: string | null }
  | { kind: 'ai'; reply: string }
  | { kind: 'pending' }
  | { kind: 'consent'; route: CoachRoute }
);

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

  const [consent, setConsent] = useState<AiConsent>(getAiConsent);
  // Set when the server says the AI is off or not for this account, so it isn't asked again.
  const [aiOff, setAiOff] = useState(false);
  const aiAvailable = !!coach && !coach.isMinor && !aiOff && aiConfigured();
  const pending = thread.some((i) => i.kind === 'pending' || i.kind === 'consent');

  const replace = (id: string, next: ThreadItem) => setThread((t) => t.map((i) => (i.id === id ? next : i)));

  const push = (item: ThreadItem) => {
    scrollTo.current = item.id;
    setThread((t) => [...t, item].slice(-MAX_THREAD));
  };

  /** Answers on the device: suggested prompts, health and safety questions, and any fallback. */
  const ask = (route: CoachRoute, question: string) => {
    if (!coach) return;
    haptics.selection();
    push({ id: createId(), question, kind: 'local', answer: coachAnswer(route, coach), notice: null });
  };

  const askAi = async (id: string, route: CoachRoute, question: string) => {
    if (!coach) return;
    replace(id, { id, question, kind: 'pending' });
    const history = thread.flatMap((i) => (i.kind === 'ai' ? [{ question: i.question, reply: i.reply }] : []));
    const result = await askAiCoach({ history, question, summary: buildAiSummary(coach) });
    if (result.status === 'ok') {
      replace(id, { id, question, kind: 'ai', reply: result.reply });
      return;
    }
    if (result.status === 'not_configured' || result.status === 'age_restricted' || result.status === 'local') setAiOff(true);
    replace(id, { id, question, kind: 'local', answer: coachAnswer(route, coach), notice: fallbackNotice(result) });
  };

  /** A typed question: the AI coach when it's on, except for crisis and health-safety questions. */
  const askTyped = (question: string) => {
    if (!coach || pending) return;
    const route = routeQuestion(question);
    if (!aiAvailable || route === 'crisis' || route === 'safety' || consent === 'declined') {
      ask(route, question);
      return;
    }
    haptics.selection();
    const id = createId();
    if (consent === null) {
      push({ id, question, kind: 'consent', route });
      return;
    }
    push({ id, question, kind: 'pending' });
    void askAi(id, route, question);
  };

  const answerConsent = (item: ThreadItem & { kind: 'consent' }, accepted: boolean) => {
    if (!coach) return;
    setAiConsent(accepted ? 'granted' : 'declined');
    setConsent(accepted ? 'granted' : 'declined');
    if (accepted) void askAi(item.id, item.route, item.question);
    else replace(item.id, { id: item.id, question: item.question, kind: 'local', answer: coachAnswer(item.route, coach), notice: null });
  };

  const toggleAi = () => {
    const next = consent === 'granted' ? 'declined' : 'granted';
    haptics.selection();
    setAiConsent(next);
    setConsent(next);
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
                {item.kind === 'local' ? (
                  <>
                    {item.notice ? <CoachNotice text={item.notice} /> : null}
                    <AnswerCard answer={item.answer} />
                  </>
                ) : item.kind === 'ai' ? (
                  <AiReplyCard reply={item.reply} />
                ) : item.kind === 'pending' ? (
                  <AiPendingCard />
                ) : (
                  <AiConsentCard onAccept={() => answerConsent(item, true)} onDecline={() => answerConsent(item, false)} />
                )}
              </View>
            ))}
            <PromptList prompts={SUGGESTED_PROMPTS} onPick={(topic, label) => ask(topic, label)} />
            <AskBar
              onAsk={askTyped}
              disabled={pending}
              hint={aiAvailable && consent === 'granted' ? 'Answered by the AI coach from your question and a summary of your logs' : undefined}
            />
            {aiAvailable && consent !== null ? (
              <Pressable accessibilityRole="switch" accessibilityState={{ checked: consent === 'granted' }} onPress={toggleAi} hitSlop={8} style={styles.toggle} testID="coach-ai-toggle">
                <Text variant="supporting" color="textSecondary">
                  {`AI answers for typed questions: ${consent === 'granted' ? 'On' : 'Off'} · `}
                  <Text variant="supporting" color="accentText" weight="bold">
                    {consent === 'granted' ? 'Turn off' : 'Turn on'}
                  </Text>
                </Text>
              </Pressable>
            ) : null}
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
  toggle: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
});
