/** Presentational building blocks: list rows, avatars, badges, sections, stat tiles and states. */
import { Image } from 'expo-image';
import { ChevronRight, CircleAlert, UserRound, type LucideIcon } from 'lucide-react-native';
import { useEffect, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text, type TextColor } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SIZES, SPACING, type ThemeColors } from '@/theme/tokens';

export type Tone = 'neutral' | 'accent' | 'hydration' | 'progress' | 'motivation' | 'danger';

export function toneStyle(tone: Tone, colors: ThemeColors): { background: string; text: TextColor; icon: string } {
  switch (tone) {
    case 'accent':
      return { background: colors.accentMuted, text: 'accentText', icon: colors.accentText };
    case 'hydration':
      return { background: colors.hydrationMuted, text: 'hydrationText', icon: colors.hydrationText };
    case 'progress':
      return { background: colors.progressMuted, text: 'progressText', icon: colors.progressText };
    case 'motivation':
      return { background: colors.motivationMuted, text: 'motivationText', icon: colors.motivationText };
    case 'danger':
      return { background: colors.dangerMuted, text: 'danger', icon: colors.danger };
    case 'neutral':
      return { background: colors.elevated, text: 'textSecondary', icon: colors.textSecondary };
  }
}

/* ---------------------------------- ListRow ---------------------------------- */

export interface ListRowProps {
  title: string;
  subtitle?: string | null;
  value?: string | null;
  icon?: LucideIcon;
  iconTone?: Tone;
  onPress?: () => void;
  onLongPress?: () => void;
  /** Shows a chevron (default when pressable). */
  chevron?: boolean;
  destructive?: boolean;
  right?: ReactNode;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

export function ListRow({
  title,
  subtitle,
  value,
  icon: Icon,
  iconTone = 'neutral',
  onPress,
  onLongPress,
  chevron,
  destructive = false,
  right,
  accessibilityLabel,
  accessibilityHint,
  testID,
  style,
}: ListRowProps) {
  const { colors } = useTheme();
  const tone = toneStyle(destructive ? 'danger' : iconTone, colors);
  const showChevron = chevron ?? Boolean(onPress);
  const content = (
    <>
      {Icon ? (
        <View style={[styles.rowIcon, { backgroundColor: tone.background }]}>
          <Icon size={SIZES.iconSm} color={tone.icon} strokeWidth={2.2} />
        </View>
      ) : null}
      <View style={styles.rowText}>
        <Text variant="bodyStrong" color={destructive ? 'danger' : 'text'} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="supporting" color="textSecondary" numberOfLines={3}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text variant="supporting" color="textSecondary" numberOfLines={1} style={styles.rowValue}>
          {value}
        </Text>
      ) : null}
      {right}
      {showChevron ? <ChevronRight size={18} color={colors.textTertiary} /> : null}
    </>
  );
  const label = accessibilityLabel ?? [title, subtitle, value].filter(Boolean).join(', ');
  if (onPress || onLongPress) {
    return (
      <PressableScale
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={accessibilityHint}
        onPress={onPress}
        onLongPress={onLongPress}
        pressedOverlay
        pressedScale={1}
        style={[styles.row, style]}
      >
        {content}
      </PressableScale>
    );
  }
  return (
    <View testID={testID} style={[styles.row, style]} accessible accessibilityLabel={label}>
      {content}
    </View>
  );
}

/* ---------------------------------- Avatar ---------------------------------- */

export function initialsOf(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  // Whole code points, so a name that starts with an emoji or a rare script isn't cut in half.
  const firstChar = (word: string) => Array.from(word)[0] ?? '';
  const first = firstChar(parts[0]!);
  const last = parts.length > 1 ? firstChar(parts[parts.length - 1]!) : '';
  return (first + last).toUpperCase();
}

export interface AvatarProps {
  name?: string | null;
  uri?: string | null;
  size?: number;
}

export function Avatar({ name, uri, size = 40 }: AvatarProps) {
  const { colors } = useTheme();
  const initials = initialsOf(name);
  return (
    <View
      style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.progressMuted }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {uri ? (
        <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="cover" transition={150} />
      ) : initials ? (
        <Text variant={size >= 64 ? 'section' : 'supportingStrong'} color="progressText" maxFontSizeMultiplier={1.2}>
          {initials}
        </Text>
      ) : (
        <UserRound size={Math.round(size * 0.5)} color={colors.progressText} strokeWidth={2} />
      )}
    </View>
  );
}

/* ---------------------------------- Badge ---------------------------------- */

export function Badge({ label, tone = 'neutral', icon: Icon, style }: { label: string; tone?: Tone; icon?: LucideIcon; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const t = toneStyle(tone, colors);
  return (
    <View style={[styles.badge, { backgroundColor: t.background }, style]}>
      {Icon ? <Icon size={12} color={t.icon} strokeWidth={2.5} /> : null}
      <Text variant="meta" color={t.text} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/* ---------------------------------- Eyebrow ---------------------------------- */

/**
 * The small capitalised label above a card's headline ("TODAY'S TRAINING", "CURRENT STREAK").
 * The text stays in normal case for screen readers; only its display is upper case.
 */
export function Eyebrow({ label, tone = 'neutral', icon: Icon, style }: { label: string; tone?: Tone; icon?: LucideIcon; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const t = toneStyle(tone, colors);
  return (
    <View style={[styles.eyebrow, style]}>
      {Icon ? <Icon size={12} color={t.icon} strokeWidth={2.6} /> : null}
      <Text variant="meta" weight="bold" color={t.text} style={styles.eyebrowText} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/* ---------------------------------- Section ---------------------------------- */

export interface SectionProps {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Section({ title, actionLabel, onAction, children, style, testID }: SectionProps) {
  return (
    <View style={[styles.section, style]} testID={testID}>
      <View style={styles.sectionHeader}>
        <Text variant="section" style={styles.sectionTitle}>
          {title}
        </Text>
        {actionLabel && onAction ? <Button label={actionLabel} variant="ghost" size="compact" onPress={onAction} style={styles.sectionAction} /> : null}
      </View>
      {children}
    </View>
  );
}

export function Divider({ inset = 0, style }: { inset?: number; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return <View style={[{ height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.border, marginLeft: inset }, style]} />;
}

/* ---------------------------------- StatTile ---------------------------------- */

export interface StatTileProps {
  label: string;
  value: string;
  unit?: string;
  icon?: LucideIcon;
  tone?: Tone;
  caption?: string;
  /**
   * Drops the tile's own background, border and padding. Use it for stats that already sit inside
   * a Card, so a row of three still fits a narrow phone and the card doesn't hold boxes in boxes.
   */
  plain?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * A labelled number. Tiles shrink with their row (there is no minimum width): a container that
 * wraps tiles into a grid sets its own `minWidth` or `flexBasis`. A value that is too wide shrinks
 * to fit on native and ends in an ellipsis on web, and the unit moves under the value.
 */
export function StatTile({ label, value, unit, icon: Icon, tone = 'neutral', caption, plain = false, onPress, style, testID }: StatTileProps) {
  const { colors, scheme } = useTheme();
  const t = toneStyle(tone, colors);
  const body = (
    <>
      <View style={styles.statHeader}>
        {Icon ? <Icon size={16} color={t.icon} strokeWidth={2.2} /> : null}
        <Text variant="meta" color="textSecondary" numberOfLines={1} style={styles.flex}>
          {label}
        </Text>
      </View>
      <View style={styles.statValueRow}>
        <Text variant="metric" tabular numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.statValue}>
          {value}
        </Text>
        {unit ? (
          <Text variant="supporting" color="textSecondary" numberOfLines={1}>
            {unit}
          </Text>
        ) : null}
      </View>
      {caption ? (
        <Text variant="meta" color="textTertiary" numberOfLines={2}>
          {caption}
        </Text>
      ) : null}
    </>
  );
  const tileStyle = [
    styles.stat,
    plain
      ? styles.statPlain
      : { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: scheme === 'light' ? StyleSheet.hairlineWidth * 2 : 0 },
    style,
  ];
  const a11y = [label, `${value}${unit ? ` ${unit}` : ''}`, caption].filter(Boolean).join(', ');
  if (onPress) {
    return (
      <PressableScale testID={testID} accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} pressedOverlay style={tileStyle}>
        {body}
      </PressableScale>
    );
  }
  return (
    <View testID={testID} style={tileStyle} accessible accessibilityLabel={a11y}>
      {body}
    </View>
  );
}

/* ---------------------------------- States ---------------------------------- */

export interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: Tone;
  compact?: boolean;
  testID?: string;
}

export function EmptyState({ icon: Icon, title, message, actionLabel, onAction, tone = 'accent', compact = false, testID }: EmptyStateProps) {
  const { colors } = useTheme();
  const t = toneStyle(tone, colors);
  return (
    <View style={[styles.empty, compact ? styles.emptyCompact : null]} testID={testID}>
      <View style={[styles.emptyIcon, { backgroundColor: t.background }]}>
        <Icon size={26} color={t.icon} strokeWidth={2} />
      </View>
      <Text variant="cardTitle" align="center">
        {title}
      </Text>
      {message ? (
        <Text variant="supporting" color="textSecondary" align="center" style={styles.emptyMessage}>
          {message}
        </Text>
      ) : null}
      {actionLabel && onAction ? <Button label={actionLabel} size="compact" onPress={onAction} style={styles.emptyAction} /> : null}
    </View>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message = 'Please try again. Your data is safe on this device.',
  onRetry,
  testID,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
  testID?: string;
}) {
  return (
    <EmptyState
      icon={CircleAlert}
      tone="danger"
      title={title}
      message={message}
      actionLabel={onRetry ? 'Try again' : undefined}
      onAction={onRetry}
      testID={testID}
    />
  );
}

export function LoadingState({ label = 'Loading', inline = false }: { label?: string; inline?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={inline ? styles.loadingInline : styles.loading} accessible accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator color={colors.accentText} />
    </View>
  );
}

/** Placeholder block that gently pulses while content loads (static with reduced motion). */
export function Skeleton({ width = '100%', height = 16, radius = RADII.sm, style }: { width?: number | `${number}%`; height?: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const { colors, reduceMotion } = useTheme();
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (!reduceMotion) opacity.value = withRepeat(withTiming(0.55, { duration: 800 }), -1, true);
  }, [opacity, reduceMotion]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: radius, backgroundColor: colors.skeleton }, animated, style]}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.card,
    borderRadius: RADII.card,
  },
  rowIcon: { width: 36, height: 36, borderRadius: RADII.md - 2, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: 2 },
  rowValue: { maxWidth: '40%' },
  avatar: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: SPACING.xs,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    alignSelf: 'flex-start',
  },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xxs + 2 },
  eyebrowText: { textTransform: 'uppercase', letterSpacing: 0.8, fontSize: 11, flexShrink: 1 },
  section: { gap: SPACING.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 32 },
  sectionTitle: { flex: 1 },
  sectionAction: { minWidth: 0, paddingHorizontal: SPACING.xs, marginRight: -SPACING.xs },
  stat: { flex: 1, minWidth: 0, borderRadius: RADII.card, padding: SPACING.card, gap: SPACING.xs },
  statPlain: { padding: 0, borderRadius: 0 },
  statHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xxs + 2 },
  statValueRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: SPACING.xxs },
  statValue: { flexShrink: 1 },
  empty: { alignItems: 'center', paddingVertical: SPACING.xxl, paddingHorizontal: SPACING.xl, gap: SPACING.xs },
  emptyCompact: { paddingVertical: SPACING.lg },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: SPACING.xs },
  emptyMessage: { maxWidth: 320 },
  emptyAction: { marginTop: SPACING.sm, alignSelf: 'center' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xxl },
  loadingInline: { padding: SPACING.lg, alignItems: 'center' },
});
