/**
 * Cross-platform confirm/alert dialogs. React Native Web has no Alert implementation, so FORM uses
 * its own accessible modal everywhere for consistent behaviour.
 */
import { createContext, use, useMemo, useRef, useState, type ReactNode } from 'react';
import { Modal, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

export interface AlertOptions {
  title: string;
  message?: string;
  okLabel?: string;
}

interface DialogApi {
  confirm(options: ConfirmOptions): Promise<boolean>;
  alert(options: AlertOptions): Promise<void>;
}

interface Request {
  kind: 'confirm' | 'alert';
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive: boolean;
  resolve: (ok: boolean) => void;
}

const DialogContext = createContext<DialogApi | null>(null);

export function DialogProvider({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const queue = useRef<Request[]>([]);
  const [current, setCurrent] = useState<Request | null>(null);

  const settle = (ok: boolean) => {
    const done = queue.current.shift();
    done?.resolve(ok);
    setCurrent(queue.current[0] ?? null);
  };

  // Stable so screens can safely depend on it in memoized callbacks.
  const api = useMemo<DialogApi>(() => {
    const enqueue = (request: Request) => {
      queue.current.push(request);
      setCurrent((existing) => existing ?? queue.current[0] ?? null);
    };
    return {
      confirm: (o) =>
        new Promise<boolean>((resolve) =>
          enqueue({
            kind: 'confirm',
            title: o.title,
            message: o.message,
            confirmLabel: o.confirmLabel ?? 'Confirm',
            cancelLabel: o.cancelLabel ?? 'Cancel',
            destructive: o.destructive ?? false,
            resolve,
          }),
        ),
      alert: (o) =>
        new Promise<void>((resolve) =>
          enqueue({
            kind: 'alert',
            title: o.title,
            message: o.message,
            confirmLabel: o.okLabel ?? 'OK',
            cancelLabel: '',
            destructive: false,
            resolve: () => resolve(),
          }),
        ),
    };
  }, []);

  return (
    <DialogContext value={api}>
      {children}
      <Modal visible={current !== null} transparent animationType="fade" onRequestClose={() => settle(false)} statusBarTranslucent>
        <View style={[styles.backdrop, { backgroundColor: colors.scrim }]}>
          {current ? (
            <View
              accessibilityViewIsModal
              accessibilityRole="alert"
              style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
              testID="dialog"
            >
              <Text variant="section">{current.title}</Text>
              {current.message ? (
                <Text variant="body" color="textSecondary">
                  {current.message}
                </Text>
              ) : null}
              <View style={styles.actions}>
                <Button
                  testID="dialog-confirm"
                  label={current.confirmLabel}
                  variant={current.destructive ? 'destructive' : 'primary'}
                  fullWidth
                  onPress={() => settle(true)}
                />
                {current.kind === 'confirm' ? (
                  <Button testID="dialog-cancel" label={current.cancelLabel} variant="secondary" fullWidth onPress={() => settle(false)} />
                ) : null}
              </View>
            </View>
          ) : null}
        </View>
      </Modal>
    </DialogContext>
  );
}

export function useDialog(): DialogApi {
  const api = use(DialogContext);
  if (!api) throw new Error('useDialog must be used inside <DialogProvider>.');
  return api;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xl },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: RADII.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.xl,
    gap: SPACING.sm,
  },
  actions: { gap: SPACING.sm, marginTop: SPACING.sm },
});
