import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Apple, ChartLine, Dumbbell, House, Sparkles, type LucideIcon } from 'lucide-react-native';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { ActiveWorkoutBar } from '@/features/workouts/active/ActiveWorkoutBar';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SIZES, SPACING } from '@/theme/tokens';

export const TABS: Record<string, { label: string; icon: LucideIcon }> = {
  index: { label: 'Today', icon: House },
  train: { label: 'Train', icon: Dumbbell },
  nutrition: { label: 'Nutrition', icon: Apple },
  progress: { label: 'Progress', icon: ChartLine },
  coach: { label: 'Coach', icon: Sparkles },
};

/** FORM's tab bar: five tabs, with the active workout indicator docked above them. */
export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { colors, scheme } = useTheme();
  const keyboardVisible = useKeyboardVisible();
  // On Android the window resizes for the keyboard, which would lift the bar above it.
  if (keyboardVisible && Platform.OS === 'android') return null;

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.tabBar, borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, SPACING.xs), paddingLeft: insets.left, paddingRight: insets.right },
      ]}
    >
      <ActiveWorkoutBar />
      <View role="tablist" style={styles.row}>
        {state.routes.map((route, index) => {
          const focused = index === state.index;
          const options = descriptors[route.key]?.options;
          const meta = TABS[route.name];
          const label = meta?.label ?? options?.title ?? route.name;
          const Icon = meta?.icon ?? House;
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) {
              haptics.selection();
              navigateToTab(route.key);
            }
          };
          const iconColor = focused ? (scheme === 'dark' ? colors.accent : colors.accentText) : colors.textSecondary;
          return (
            <Pressable
              key={route.key}
              role="tab"
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={options?.tabBarAccessibilityLabel ?? `${label}, tab ${index + 1} of ${state.routes.length}`}
              testID={`tab-${route.name}`}
              onPress={onPress}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              style={styles.tab}
            >
              <View style={[styles.indicator, focused ? { backgroundColor: colors.accentMuted } : null]}>
                <Icon size={22} color={iconColor} strokeWidth={focused ? 2.4 : 2} />
              </View>
              <Text
                variant="meta"
                color={focused ? 'text' : 'textSecondary'}
                weight={focused ? 'semibold' : 'medium'}
                numberOfLines={1}
                maxFontSizeMultiplier={1.25}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: SPACING.xs },
  row: { flexDirection: 'row', minHeight: SIZES.tabBarHeight - SPACING.xs },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: SIZES.touch + 8, paddingVertical: 2 },
  indicator: { width: 56, height: 30, borderRadius: RADII.pill, alignItems: 'center', justifyContent: 'center' },
});
