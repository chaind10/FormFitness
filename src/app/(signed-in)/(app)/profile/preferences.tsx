import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Stepper, SwitchRow } from '@/components/ui/controls';
import { ErrorState, LoadingState } from '@/components/ui/display';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Text } from '@/components/ui/Text';
import { useProfile } from '@/features/profile/hooks';
import type { ThemePreference } from '@/features/profile/types';
import { useProfileSetting } from '@/features/profile/useProfileSetting';
import { setHapticsEnabled } from '@/services/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';
import type { Weekday } from '@/utils/dates';
import { formatDuration, type UnitSystem } from '@/utils/units';

const UNIT_OPTIONS = [
  { value: 'metric' as const, label: 'Metric', accessibilityLabel: 'Metric: kilograms, centimetres and millilitres' },
  { value: 'imperial' as const, label: 'Imperial', accessibilityLabel: 'Imperial: pounds, inches and fluid ounces' },
];
const THEME_OPTIONS = [
  { value: 'system' as const, label: 'Automatic', accessibilityLabel: 'Automatic: follow the device setting' },
  { value: 'dark' as const, label: 'Dark' },
  { value: 'light' as const, label: 'Light' },
];
const WEEK_OPTIONS = [
  { value: '1', label: 'Monday' },
  { value: '0', label: 'Sunday' },
  { value: '6', label: 'Saturday' },
];
const REST_STEP = 15;
const REST_MAX = 600;

function restLabel(seconds: number): string {
  return seconds === 0 ? 'Off' : formatDuration(seconds);
}

export default function PreferencesScreen() {
  const profile = useProfile();
  const { save } = useProfileSetting();
  const { setPreference } = useTheme();
  if (profile.isError) return <ErrorState onRetry={() => void profile.refetch()} />;
  if (!profile.data) return <LoadingState />;
  const p = profile.data;

  return (
    <Screen testID="preferences-screen">
      <ScreenHeader title="Preferences" back />

      <Section title="Units" description="Changes how numbers are shown. Everything you’ve logged is kept exactly.">
        <SegmentedControl<UnitSystem>
          options={UNIT_OPTIONS}
          value={p.unitSystem}
          onChange={(unitSystem) => void save({ unitSystem })}
          accessibilityLabel="Units"
          testID="pref-units"
        />
      </Section>

      <Section title="Appearance">
        <SegmentedControl<ThemePreference>
          options={THEME_OPTIONS}
          value={p.theme}
          onChange={(theme) => {
            setPreference(theme);
            void save({ theme });
          }}
          accessibilityLabel="Theme"
          testID="pref-theme"
        />
      </Section>

      <Section title="Week starts on" description="Used for weekly goals, streaks and charts.">
        <SegmentedControl<string>
          options={WEEK_OPTIONS}
          value={String(p.weekStartsOn)}
          onChange={(v) => void save({ weekStartsOn: Number(v) as Weekday })}
          accessibilityLabel="Week starts on"
          testID="pref-week-start"
        />
      </Section>

      <Section title="Workouts">
        <Card style={styles.card}>
          <View style={styles.restRow}>
            <View style={styles.flex}>
              <Text variant="bodyStrong">Default rest</Text>
              <Text variant="supporting" color="textSecondary">
                Used when an exercise has no rest time of its own.
              </Text>
            </View>
            <Stepper
              label="Default rest"
              value={p.defaultRestSeconds}
              min={0}
              max={REST_MAX}
              step={REST_STEP}
              format={restLabel}
              onChange={(defaultRestSeconds) => void save({ defaultRestSeconds })}
              testID="pref-rest"
            />
          </View>
          <SwitchRow
            label="Start rest timer automatically"
            description="Starts when you complete a set."
            value={p.autoStartRestTimer}
            onValueChange={(autoStartRestTimer) => void save({ autoStartRestTimer })}
            testID="pref-auto-rest"
          />
        </Card>
      </Section>

      <Section title="Feel">
        <Card style={styles.card}>
          <SwitchRow
            label="Haptics"
            description="Gentle vibrations when you complete sets and log food."
            value={p.hapticsEnabled}
            onValueChange={(hapticsEnabled) => {
              setHapticsEnabled(hapticsEnabled);
              void save({ hapticsEnabled });
            }}
            testID="pref-haptics"
          />
        </Card>
      </Section>
    </Screen>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="label" color="textSecondary" accessibilityRole="header">
        {title}
      </Text>
      {children}
      {description ? (
        <Text variant="supporting" color="textTertiary">
          {description}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.xs },
  card: { gap: SPACING.md },
  restRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, flexWrap: 'wrap' },
  flex: { flex: 1, minWidth: 160, gap: 2 },
});
