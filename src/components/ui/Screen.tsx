import { router, useScrollToTop } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useRef, type ReactNode, type Ref, type RefObject } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from '@/components/ui/IconButton';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';

export interface ScreenProps {
  children: ReactNode;
  /** Scrollable content (default). Use false for screens that manage their own lists. */
  scroll?: boolean;
  /** Horizontal screen padding (default true). */
  padded?: boolean;
  /** Pad for the status bar / notch. False when a native header is shown. */
  insetTop?: boolean;
  /** Pad for the home indicator. False inside tabs, where the tab bar handles it. */
  insetBottom?: boolean;
  /** Sticky footer, typically the primary action of a flow. */
  footer?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
  scrollRef?: Ref<ScrollViewInstance>;
  /** Tab root screens scroll to the top when their tab is pressed again. */
  tabRoot?: boolean;
  testID?: string;
}

function ScrollToTop({ target }: { target: RefObject<ScrollViewInstance | null> }) {
  useScrollToTop(target);
  return null;
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value);
  else if (ref && typeof ref === 'object') (ref as { current: T | null }).current = value;
}

export function Screen({
  children,
  scroll = true,
  padded = true,
  insetTop = true,
  insetBottom = true,
  footer,
  refreshing,
  onRefresh,
  contentStyle,
  scrollRef,
  tabRoot = false,
  testID,
}: ScreenProps) {
  const ownRef = useRef<ScrollViewInstance | null>(null);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = footer ? SPACING.lg : (insetBottom ? insets.bottom : 0) + SPACING.xxl;
  const inner: StyleProp<ViewStyle> = [
    styles.content,
    padded ? styles.padded : null,
    { paddingTop: (insetTop ? insets.top : 0) + SPACING.xs, paddingBottom: bottomPad },
    contentStyle,
  ];

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]} testID={testID}>
      {tabRoot && scroll ? <ScrollToTop target={ownRef} /> : null}
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
        {scroll ? (
          <ScrollView
            ref={(node) => {
              ownRef.current = node;
              assignRef(scrollRef, node);
            }}
            style={styles.root}
            contentContainerStyle={inner}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            refreshControl={
              onRefresh ? (
                <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={colors.accentText} colors={[colors.accentText]} />
              ) : undefined
            }
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.root, inner]}>{children}</View>
        )}
        {footer ? (
          <View
            style={[
              styles.footer,
              padded ? styles.padded : null,
              { paddingBottom: (insetBottom ? insets.bottom : 0) + SPACING.md, backgroundColor: colors.background, borderTopColor: colors.border },
            ]}
          >
            {footer}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

export interface ScreenHeaderProps {
  title: string;
  subtitle?: string | null;
  right?: ReactNode;
  /** Shows a back button that pops the current screen. */
  back?: boolean;
  onBack?: () => void;
  testID?: string;
}

/** Large in-content title used by tab roots and header-less flows. */
export function ScreenHeader({ title, subtitle, right, back = false, onBack, testID }: ScreenHeaderProps) {
  return (
    <View style={styles.header} testID={testID}>
      {back ? (
        <IconButton
          icon={ChevronLeft}
          accessibilityLabel="Back"
          onPress={() => {
            if (onBack) onBack();
            else if (router.canGoBack()) router.back();
          }}
          style={styles.back}
          iconSize={26}
        />
      ) : null}
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text variant="title">{title}</Text>
          {subtitle ? (
            <Text variant="supporting" color="textSecondary">
              {subtitle}
            </Text>
          ) : null}
        </View>
        {right}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { gap: SPACING.section },
  padded: { paddingHorizontal: SPACING.screen },
  footer: { paddingTop: SPACING.sm, borderTopWidth: StyleSheet.hairlineWidth, gap: SPACING.sm },
  header: { gap: SPACING.xs },
  back: { marginLeft: -SPACING.sm },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  headerText: { flex: 1, gap: 2 },
});
