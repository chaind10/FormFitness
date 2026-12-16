import { TriangleAlert } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/ui/display';
import { useTheme } from '@/theme/ThemeProvider';

/** Shown when a build is misconfigured; the app refuses to run rather than run insecurely. */
export function ConfigurationErrorScreen({ message }: { message: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <EmptyState icon={TriangleAlert} tone="danger" title="FORM can't start" message={`${message} Please update the app or contact support.`} />
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, justifyContent: 'center' } });
