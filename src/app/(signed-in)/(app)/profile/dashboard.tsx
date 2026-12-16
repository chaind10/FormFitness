import type { ReactNode } from 'react';
import { Platform, Switch, StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { ErrorState, ListRow, LoadingState } from '@/components/ui/display';
import { PressableScale } from '@/components/ui/PressableScale';
import { ReorderableList } from '@/components/ui/ReorderableList';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { WIDGET_INFO } from '@/features/dashboard/components/Widgets';
import { SettingsGroup } from '@/features/profile/components/SettingsGroup';
import { useProfile } from '@/features/profile/hooks';
import { normalizeWidgets } from '@/features/profile/logic/dashboard-widgets';
import { moveItem } from '@/features/profile/logic/meal-slots';
import type { DashboardWidgetSetting } from '@/features/profile/types';
import { useProfileSetting } from '@/features/profile/useProfileSetting';
import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';

const ROW_HEIGHT = 76;

export default function DashboardSettingsScreen() {
  const profile = useProfile();
  const { save } = useProfileSetting();
  if (profile.isError) return <ErrorState onRetry={() => void profile.refetch()} />;
  if (!profile.data) return <LoadingState />;

  const all = normalizeWidgets(profile.data.dashboardWidgets);
  const available = all.filter((w) => WIDGET_INFO[w.key].available);
  const later = all.filter((w) => !WIDGET_INFO[w.key].available);
  const persist = (next: DashboardWidgetSetting[]) => void save({ dashboardWidgets: [...next, ...later] });

  return (
    <Screen testID="dashboard-settings">
      <ScreenHeader title="Today screen" subtitle="Cards shown under your rings, workout and week." back />
      <Text variant="supporting" color="textSecondary">
        Switch cards on or off. To reorder, press and hold the handle, then drag.
      </Text>
      <ReorderableList
        items={available}
        keyOf={(w) => w.key}
        labelOf={(w) => WIDGET_INFO[w.key].title}
        rowHeight={ROW_HEIGHT}
        onReorder={(from, to) => persist(moveItem(available, from, to))}
        renderItem={(w, _index, handle) => (
          <WidgetRow
            setting={w}
            handle={handle}
            onToggle={(enabled) => persist(available.map((x) => (x.key === w.key ? { ...x, enabled } : x)))}
          />
        )}
        testID="widget-list"
      />
      <SettingsGroup title="Coming later" footer="Steps, sleep and recovery need Apple Health or Health Connect, which FORM doesn’t connect to yet.">
        {later.map((w) => (
          <ListRow key={w.key} title={WIDGET_INFO[w.key].title} subtitle={WIDGET_INFO[w.key].description} />
        ))}
      </SettingsGroup>
    </Screen>
  );
}

function WidgetRow({ setting, handle, onToggle }: { setting: DashboardWidgetSetting; handle: ReactNode; onToggle: (enabled: boolean) => void }) {
  const { colors } = useTheme();
  const info = WIDGET_INFO[setting.key];
  return (
    <Card padded={false} style={styles.row}>
      {handle}
      <PressableScale
        accessibilityRole="switch"
        accessibilityLabel={info.title}
        accessibilityHint={info.description}
        accessibilityState={{ checked: setting.enabled }}
        pressedScale={1}
        onPress={() => {
          haptics.selection();
          onToggle(!setting.enabled);
        }}
        style={styles.toggle}
        testID={`widget-${setting.key}`}
      >
        <View style={styles.text}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {info.title}
          </Text>
          <Text variant="supporting" color="textSecondary" numberOfLines={2}>
            {info.description}
          </Text>
        </View>
        <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Switch
            value={setting.enabled}
            trackColor={{ false: colors.borderStrong, true: colors.accentText }}
            thumbColor={Platform.OS === 'android' ? (setting.enabled ? colors.accent : colors.surface) : undefined}
            ios_backgroundColor={colors.borderStrong}
          />
        </View>
      </PressableScale>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { height: ROW_HEIGHT, flexDirection: 'row', alignItems: 'center', paddingLeft: SPACING.xs },
  toggle: { flex: 1, height: '100%', flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingRight: SPACING.card },
  text: { flex: 1, gap: 2 },
});
