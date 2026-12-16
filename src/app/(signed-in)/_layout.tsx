import { Stack } from 'expo-router';

import { DataErrorScreen } from '@/features/app-shell/DataErrorScreen';
import { LoadingScreen } from '@/features/app-shell/LoadingScreen';
import { usePreferenceBridge } from '@/features/app-shell/usePreferenceBridge';
import { useAuth } from '@/features/auth/AuthProvider';
import { useProfile } from '@/features/profile/hooks';
import { DataProvider } from '@/services/data/DataProvider';
import { useTheme } from '@/theme/ThemeProvider';

export default function SignedInLayout() {
  const auth = useAuth();
  if (auth.status !== 'signed-in') return <LoadingScreen />;
  return (
    <DataProvider
      key={`${auth.mode}:${auth.user.id}`}
      userId={auth.user.id}
      mode={auth.mode}
      loading={<LoadingScreen label="Opening your data" />}
      renderError={(error, retry, reset) => <DataErrorScreen error={error} onRetry={retry} onReset={reset} canReset={auth.mode === 'cloud'} />}
    >
      <SignedInNavigator />
    </DataProvider>
  );
}

function SignedInNavigator() {
  const { colors, reduceMotion } = useTheme();
  const profile = useProfile();
  usePreferenceBridge(profile.data);

  if (profile.isPending) return <LoadingScreen />;
  if (!profile.data) {
    return (
      <DataErrorScreen
        error={new Error("We couldn't load your profile. Check your connection and try again.")}
        onRetry={() => void profile.refetch()}
        onReset={async () => undefined}
        canReset={false}
      />
    );
  }
  const onboarded = Boolean(profile.data.onboardingCompletedAt);
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background }, animation: reduceMotion ? 'none' : 'default' }}>
      <Stack.Protected guard={!onboarded}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={onboarded}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}
