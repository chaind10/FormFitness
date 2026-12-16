import { StyleSheet, View } from 'react-native';

import { LoadingState } from '@/components/ui/display';
import { useTheme } from '@/theme/ThemeProvider';

export function LoadingScreen({ label = 'Loading' }: { label?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <LoadingState label={label} />
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
