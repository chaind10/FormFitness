import { X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from '@/components/ui/IconButton';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  /** Sticky actions at the bottom of the sheet. */
  footer?: ReactNode;
  /** When false, the scrim and back button do not close the sheet (use for unsaved work). */
  dismissible?: boolean;
  scroll?: boolean;
  testID?: string;
}

/** Bottom sheet for focused tasks (log water, edit a set, pick a meal). */
export function Sheet({ visible, onClose, title, subtitle, children, footer, dismissible = true, scroll = true, testID }: SheetProps) {
  const { colors, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const close = () => {
    if (dismissible) onClose();
  };
  const body = scroll ? (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  ) : (
    <View style={styles.body}>{children}</View>
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close"
          importantForAccessibility={dismissible ? 'yes' : 'no-hide-descendants'}
        />
        <Animated.View
          testID={testID}
          entering={reduceMotion ? undefined : SlideInDown.duration(260)}
          accessibilityViewIsModal
          style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: insets.bottom + SPACING.md }]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text variant="section">{title}</Text>
              {subtitle ? (
                <Text variant="supporting" color="textSecondary">
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <IconButton icon={X} accessibilityLabel="Close" variant="tonal" size={36} onPress={onClose} />
          </View>
          {body}
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '92%',
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    paddingTop: SPACING.xs,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  handle: { width: 36, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: SPACING.xs },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.screen, paddingBottom: SPACING.sm },
  headerText: { flex: 1, gap: 2 },
  scroll: { flexGrow: 0 },
  body: { paddingHorizontal: SPACING.screen, paddingBottom: SPACING.md, gap: SPACING.md },
  footer: { paddingHorizontal: SPACING.screen, paddingTop: SPACING.sm, gap: SPACING.sm },
});
