import { router } from 'expo-router';
import { ArrowRight, ArrowUp, LifeBuoy, Sparkles, Stethoscope } from 'lucide-react-native';
import { memo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Eyebrow } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { Text } from '@/components/ui/Text';
import type { CoachAnswer, CoachTopic } from '@/features/ai-coach/logic/answers';
import { MAX_QUESTION_LENGTH } from '@/features/ai-coach/logic/answers';
import type { Insight } from '@/features/ai-coach/logic/insights';
import { useTheme } from '@/theme/ThemeProvider';
import { FONTS, RADII, SIZES, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { safeInternalHref } from '@/utils/href';

/** The tip of the week: the coach's highest-priority insight, or a general one when there's none. */
export function WeeklyInsightCard({ insight }: { insight: Insight | null }) {
  const title = insight?.title ?? 'Make every set count.';
  const body = insight?.body ?? 'Review your training volume, effort and recovery trends.';
  const href = insight ? (insight.action ? safeInternalHref(insight.action.href) : null) : '/progress';
  const actionLabel = insight ? insight.action?.label : 'View progress';
  return (
    <Card style={styles.insight} testID="weekly-insight">
      <Eyebrow label="Weekly insight" tone="accent" />
      <Text variant="metric" accessibilityRole="header">
        {title}
      </Text>
      <Text variant="body" color="textSecondary">
        {body}
      </Text>
      {href && actionLabel ? (
        <Pressable accessibilityRole="link" onPress={() => router.navigate(href)} hitSlop={8} style={styles.link} testID="weekly-insight-action">
          <Text variant="bodyStrong" color="accentText">
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </Card>
  );
}

/** A message from the coach. */
export function CoachMessage({ text }: { text: string }) {
  return (
    <Card style={styles.message} testID="coach-greeting">
      <Text variant="body">{text}</Text>
    </Card>
  );
}

/** What the person asked, aligned to the right like a sent message. */
export function QuestionBubble({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.question, { backgroundColor: colors.accentSurface }]} accessibilityLabel={`You asked: ${text}`} testID="coach-question">
      <Text variant="body">{text}</Text>
    </View>
  );
}

function Bullets({ title, items, testID }: { title: string; items: readonly string[]; testID?: string }) {
  const { colors } = useTheme();
  if (items.length === 0) return null;
  return (
    <View style={styles.block} testID={testID}>
      <Text variant="meta" weight="bold" color="textSecondary" accessibilityRole="header">
        {title.toUpperCase()}
      </Text>
      {items.map((item, i) => (
        <View key={i} style={styles.bullet}>
          <View style={[styles.dot, { backgroundColor: colors.accentText }]} />
          <Text variant="body" style={styles.flex}>
            {item}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** The coach's answer: what the logs show, the guidance, its sources and its limits. */
export const AnswerCard = memo(function AnswerCard({ answer }: { answer: CoachAnswer }) {
  const { colors } = useTheme();
  const urgent = answer.route === 'crisis' || answer.route === 'safety';
  const Icon = answer.route === 'crisis' ? LifeBuoy : Stethoscope;
  const href = answer.action ? safeInternalHref(answer.action.href) : null;
  return (
    <Card tone={urgent ? 'motivation' : undefined} style={styles.answer} testID={`coach-answer-${answer.route}`}>
      <View style={styles.answerHeader}>
        {urgent ? <Icon size={22} color={colors.motivationText} /> : null}
        <Text variant="cardTitle" style={styles.flex} accessibilityRole="header">
          {answer.title}
        </Text>
      </View>
      <Text variant="body" color={urgent ? 'text' : 'textSecondary'}>
        {answer.summary}
      </Text>
      <Bullets title="From your logs" items={answer.fromLogs} testID="coach-from-logs" />
      <Bullets title={answer.references.length > 0 ? 'What the research suggests' : 'What I’d suggest'} items={answer.guidance} testID="coach-guidance" />
      {answer.references.length > 0 ? (
        <View style={styles.block} testID="coach-references">
          <Text variant="meta" weight="bold" color="textSecondary" accessibilityRole="header">
            REFERENCES
          </Text>
          {answer.references.map((r, i) => (
            <Text key={r.source} variant="meta" color="textSecondary">
              {`${i + 1}. ${r.source}. ${r.finding}`}
            </Text>
          ))}
        </View>
      ) : null}
      {answer.limitations ? (
        <Text variant="meta" color="textTertiary" testID="coach-limitations">
          {`Limitations: ${answer.limitations}`}
        </Text>
      ) : null}
      {answer.action && href ? (
        <Button label={answer.action.label} variant="outline" size="compact" onPress={() => router.navigate(href)} style={styles.action} testID="coach-answer-action" />
      ) : null}
    </Card>
  );
});

/** Splits an AI reply into paragraphs and "- " bullet points for display. */
export function replyBlocks(reply: string): { kind: 'text' | 'bullet'; text: string }[] {
  return reply
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const bullet = /^(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
      // Markdown emphasis markers are dropped; the text is shown plain.
      const text = (bullet ? bullet[1]! : line).replace(/\*\*|__/g, '');
      return { kind: bullet ? ('bullet' as const) : ('text' as const), text };
    });
}

/** An answer written by the AI coach, clearly labelled as such. */
export const AiReplyCard = memo(function AiReplyCard({ reply }: { reply: string }) {
  const { colors } = useTheme();
  return (
    <Card style={styles.answer} testID="coach-ai-answer">
      <View style={styles.answerHeader}>
        <Sparkles size={18} color={colors.accentText} />
        <Text variant="meta" weight="bold" color="accentText">
          AI COACH
        </Text>
      </View>
      {replyBlocks(reply).map((block, i) =>
        block.kind === 'bullet' ? (
          <View key={i} style={styles.bullet}>
            <View style={[styles.dot, { backgroundColor: colors.accentText }]} />
            <Text variant="body" style={styles.flex}>
              {block.text}
            </Text>
          </View>
        ) : (
          <Text key={i} variant="body">
            {block.text}
          </Text>
        ),
      )}
      <Text variant="meta" color="textTertiary" testID="coach-ai-limitations">
        AI-generated from your question and a summary of your logs. It can be wrong. Not medical advice.
      </Text>
    </Card>
  );
});

/** Shown while the AI coach is writing. */
export function AiPendingCard() {
  const { colors } = useTheme();
  return (
    <Card style={styles.answer} testID="coach-ai-pending">
      <View style={styles.pending} accessible accessibilityLiveRegion="polite" accessibilityLabel="The coach is thinking">
        <ActivityIndicator color={colors.accentText} />
        <Text variant="body" color="textSecondary">
          Thinking…
        </Text>
      </View>
    </Card>
  );
}

/** A short note above an on-device answer, e.g. when the AI limit was reached. */
export function CoachNotice({ text }: { text: string }) {
  return (
    <Text variant="supporting" color="textSecondary" accessibilityLiveRegion="polite" testID="coach-notice">
      {text}
    </Text>
  );
}

/** Asks once before any question is sent to the AI provider. */
export function AiConsentCard({ onAccept, onDecline }: { onAccept: () => void; onDecline: () => void }) {
  const { colors } = useTheme();
  return (
    <Card style={styles.answer} testID="coach-ai-consent">
      <View style={styles.answerHeader}>
        <Sparkles size={18} color={colors.accentText} />
        <Text variant="cardTitle" style={styles.flex} accessibilityRole="header">
          Get AI answers to your questions?
        </Text>
      </View>
      <Text variant="body" color="textSecondary">
        Questions you type can be answered by our AI coach (Claude, by Anthropic). To do that, we send your question and a short summary
        of your recent logs: your goal, workout counts and names, and nutrition averages. Never your name or email, and nothing you’ve
        chosen to hide.
      </Text>
      <Text variant="meta" color="textTertiary">
        Health and safety questions are always answered on your device. You can turn this off at any time below the chat.
      </Text>
      <View style={styles.consentActions}>
        <Button label="Turn on AI answers" size="compact" onPress={onAccept} testID="coach-ai-accept" />
        <Button label="Not now" variant="outline" size="compact" onPress={onDecline} testID="coach-ai-decline" />
      </View>
    </Card>
  );
}

/** The suggested questions, as in the designs: accent links with an arrow. */
export function PromptList({ prompts, onPick }: { prompts: readonly { topic: CoachTopic; label: string }[]; onPick: (topic: CoachTopic, label: string) => void }) {
  const { colors } = useTheme();
  return (
    <Card style={styles.prompts} testID="coach-prompts">
      {prompts.map((p) => (
        <Pressable
          key={p.topic}
          accessibilityRole="button"
          accessibilityLabel={p.label}
          onPress={() => onPick(p.topic, p.label)}
          style={({ pressed }) => [styles.prompt, pressed ? styles.pressed : null]}
          testID={`coach-prompt-${p.topic}`}
        >
          <Text variant="bodyStrong" color="accentText">
            {p.label}
          </Text>
          <ArrowRight size={16} color={colors.accentText} strokeWidth={2.4} />
        </Pressable>
      ))}
    </Card>
  );
}

/** "Ask your coach…": a single-line question box with a send button. */
export function AskBar({ onAsk, disabled = false, hint = 'Answers come from your own logs, worked out on your device' }: { onAsk: (text: string) => void; disabled?: boolean; hint?: string }) {
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const ready = text.trim().length > 0 && !disabled;
  const send = () => {
    const question = text.trim();
    if (!question || disabled) return;
    setText('');
    onAsk(question);
  };
  return (
    <View style={[styles.ask, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <TextInput
        value={text}
        onChangeText={setText}
        onSubmitEditing={send}
        placeholder="Ask your coach…"
        placeholderTextColor={colors.textSecondary}
        selectionColor={colors.focus}
        cursorColor={colors.focus}
        maxLength={MAX_QUESTION_LENGTH}
        maxFontSizeMultiplier={TYPOGRAPHY.body.maxScale}
        returnKeyType="send"
        submitBehavior="blurAndSubmit"
        accessibilityLabel="Ask your coach"
        accessibilityHint={hint}
        style={[styles.input, { color: colors.text }]}
        testID="coach-input"
      />
      <IconButton
        icon={ArrowUp}
        accessibilityLabel="Send question"
        onPress={send}
        disabled={!ready}
        variant={ready ? 'filled' : 'plain'}
        testID="coach-send"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  insight: { gap: SPACING.xs },
  link: { alignSelf: 'flex-start', minHeight: SIZES.touch, justifyContent: 'center' },
  message: { borderTopLeftRadius: RADII.sm },
  question: { alignSelf: 'flex-end', maxWidth: '85%', borderRadius: RADII.card, borderTopRightRadius: RADII.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
  answer: { gap: SPACING.sm, borderTopLeftRadius: RADII.sm },
  answerHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  block: { gap: SPACING.xxs + 2 },
  bullet: { flexDirection: 'row', gap: SPACING.xs, alignItems: 'flex-start' },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 8 },
  action: { alignSelf: 'flex-start' },
  pending: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  consentActions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  prompts: { paddingVertical: SPACING.xs },
  prompt: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: SIZES.touch },
  pressed: { opacity: 0.6 },
  ask: { flexDirection: 'row', alignItems: 'center', borderRadius: RADII.card, borderWidth: StyleSheet.hairlineWidth * 2, paddingLeft: SPACING.md, paddingRight: SPACING.xxs, minHeight: 56 },
  input: { flex: 1, fontFamily: FONTS.medium, fontSize: TYPOGRAPHY.body.fontSize, minHeight: SIZES.touch, paddingVertical: SPACING.sm },
  flex: { flex: 1 },
});
