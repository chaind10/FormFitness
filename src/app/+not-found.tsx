import { router } from 'expo-router';
import { Compass } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/ui/display';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';

/** Any address the app doesn't know, including mistyped or outdated links. */
export default function NotFoundScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom }]} testID="not-found-screen">
      <EmptyState
        icon={Compass}
        title="This page doesn’t exist"
        message="The link may be out of date. Everything you’ve logged is safe."
        actionLabel="Go to Today"
        onAction={() => router.replace('/')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', paddingHorizontal: SPACING.lg },
});
