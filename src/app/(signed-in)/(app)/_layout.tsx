import { Stack } from 'expo-router';

import { useReminderSync } from '@/features/app-shell/useReminderSync';
import { ActiveWorkoutProvider } from '@/features/workouts/active/ActiveWorkoutProvider';
import { useTheme } from '@/theme/ThemeProvider';

export const unstable_settings = {
  // Deep links into a detail screen keep the tabs underneath, so Back always has somewhere to go.
  initialRouteName: '(tabs)',
};

export default function AppLayout() {
  return (
    <ActiveWorkoutProvider>
      <AppStack />
    </ActiveWorkoutProvider>
  );
}

function AppStack() {
  const { colors, reduceMotion } = useTheme();
  useReminderSync();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
        animation: reduceMotion ? 'none' : 'default',
      }}
    >
      <Stack.Screen name="(tabs)" />
      <Stack.Screen
        name="workout/active"
        options={{
          // Tabs are hidden while training; the workout is closed with its own Minimize button.
          presentation: 'fullScreenModal',
          animation: reduceMotion ? 'none' : 'slide_from_bottom',
          gestureEnabled: false,
        }}
      />
      <Stack.Screen name="food/scan" options={{ presentation: 'fullScreenModal', animation: reduceMotion ? 'none' : 'slide_from_bottom' }} />
    </Stack>
  );
}
