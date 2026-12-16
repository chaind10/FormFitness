import { CircleAlert, CircleCheck, Info } from 'lucide-react-native';
import { createContext, use, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SIZES, SPACING } from '@/theme/tokens';

export type ToastTone = 'info' | 'success' | 'error';

export interface ToastOptions {
  tone?: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
  /** Milliseconds; toasts with an action stay longer so there is time to undo. */
  duration?: number;
}

interface ToastItem extends ToastOptions {
  id: number;
  message: string;
}

interface ToastApi {
  show(message: string, options?: ToastOptions): void;
}

const ToastContext = createContext<ToastApi | null>(null);

/** Height of the bottom tab bar the toast must clear. */
const TAB_CLEARANCE = SIZES.tabBarHeight + SPACING.md;

export function ToastProvider({ children }: { children: ReactNode }) {
  const { colors, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastItem | null>(null);
  const counter = useRef(0);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast((t) => (t?.id === toast.id ? null : t)), toast.duration ?? (toast.onAction ? 6000 : 3500));
    return () => clearTimeout(timer);
  }, [toast]);

  // Stable so screens can safely depend on it in memoized callbacks.
  const api = useMemo<ToastApi>(
    () => ({
      show(message, options = {}) {
        counter.current += 1;
        setToast({ id: counter.current, message, ...options });
        AccessibilityInfo.announceForAccessibility(message);
      },
    }),
    [],
  );

  const Icon = toast?.tone === 'error' ? CircleAlert : toast?.tone === 'success' ? CircleCheck : Info;
  const iconColor = toast?.tone === 'error' ? colors.danger : toast?.tone === 'success' ? colors.accentText : colors.hydrationText;

  return (
    <ToastContext value={api}>
      {children}
      <View pointerEvents="box-none" style={[styles.host, { bottom: insets.bottom + TAB_CLEARANCE }]}>
        {toast ? (
          <Animated.View
            key={toast.id}
            entering={reduceMotion ? undefined : FadeInDown.duration(200)}
            exiting={reduceMotion ? undefined : FadeOutDown.duration(150)}
            style={[styles.toast, { backgroundColor: colors.elevated, borderColor: colors.border }]}
            accessibilityLiveRegion="polite"
            testID="toast"
          >
            <Icon size={18} color={iconColor} />
            <Text variant="supportingStrong" style={styles.message} numberOfLines={3}>
              {toast.message}
            </Text>
            {toast.actionLabel && toast.onAction ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={toast.actionLabel}
                hitSlop={8}
                style={styles.action}
                onPress={() => {
                  toast.onAction?.();
                  setToast(null);
                }}
                testID="toast-action"
              >
                <Text variant="supportingStrong" color="accentText">
                  {toast.actionLabel}
                </Text>
              </Pressable>
            ) : null}
          </Animated.View>
        ) : null}
      </View>
    </ToastContext>
  );
}

export function useToast(): ToastApi {
  const api = use(ToastContext);
  if (!api) throw new Error('useToast must be used inside <ToastProvider>.');
  return api;
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: SPACING.screen, right: SPACING.screen, alignItems: 'center' },
  toast: {
    width: '100%',
    maxWidth: 520,
    minHeight: 52,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    boxShadow: '0px 6px 20px rgba(0, 0, 0, 0.25)',
  },
  message: { flex: 1 },
  action: { minHeight: SIZES.touch, minWidth: SIZES.touch, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACING.xs },
});
