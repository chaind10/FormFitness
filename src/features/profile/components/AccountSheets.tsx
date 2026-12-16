import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';
import { z } from 'zod';

import { FormTextField } from '@/components/form/FormTextField';
import { Button } from '@/components/ui/Button';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { toAuthFlowError } from '@/features/auth/errors';
import { ChangePasswordSchema, EmailSchema, PASSWORD_RULES, passwordStrength, type ChangePasswordInput } from '@/features/auth/schemas';
import { changeEmail, changePassword } from '@/features/auth/service';
import { haptics } from '@/services/haptics';
import { SPACING } from '@/theme/tokens';

export function ChangeEmailSheet({ visible, onClose, currentEmail }: { visible: boolean; onClose: () => void; currentEmail: string }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Change email" subtitle="We’ll send a confirmation link to both addresses." testID="change-email-sheet">
      {visible ? <ChangeEmailForm currentEmail={currentEmail} onDone={onClose} /> : null}
    </Sheet>
  );
}

function ChangeEmailForm({ currentEmail, onDone }: { currentEmail: string; onDone: () => void }) {
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const schema = z.object({
    email: EmailSchema.refine((e) => e.toLowerCase() !== currentEmail.toLowerCase(), 'That’s already your email.'),
  });
  const form = useForm<z.input<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { email: '' } });

  const submit = form.handleSubmit(async ({ email }) => {
    setError(null);
    try {
      await changeEmail(email);
      haptics.success();
      onDone();
      toast.show('Check both inboxes. Your email changes once you confirm the links.', { tone: 'success' });
    } catch (e) {
      setError(toAuthFlowError(e).message);
    }
  });

  return (
    <View style={styles.body}>
      <Text variant="supporting" color="textSecondary">
        Current email: {currentEmail}
      </Text>
      <FormTextField
        control={form.control}
        name="email"
        label="New email"
        autoComplete="email"
        textContentType="emailAddress"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        testID="new-email"
      />
      {error ? <InlineAlert tone="danger" message={error} /> : null}
      <Button label="Send confirmation" fullWidth loading={form.formState.isSubmitting} onPress={() => void submit()} testID="send-email-change" />
    </View>
  );
}

export function ChangePasswordSheet({ visible, onClose, email }: { visible: boolean; onClose: () => void; email: string }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Change password" scroll testID="change-password-sheet">
      {visible ? <ChangePasswordForm email={email} onDone={onClose} /> : null}
    </Sheet>
  );
}

function ChangePasswordForm({ email, onDone }: { email: string; onDone: () => void }) {
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ChangePasswordInput>({ resolver: zodResolver(ChangePasswordSchema), defaultValues: { current: '', password: '', confirm: '' } });
  const password = useWatch({ control: form.control, name: 'password' });
  const strength = passwordStrength(password);

  const submit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await changePassword(email, values);
      haptics.success();
      onDone();
      toast.show('Password changed.', { tone: 'success' });
    } catch (e) {
      setError(toAuthFlowError(e).message);
    }
  });

  return (
    <View style={styles.body}>
      <FormTextField control={form.control} name="current" label="Current password" secure autoComplete="current-password" textContentType="password" testID="current-password" />
      <FormTextField
        control={form.control}
        name="password"
        label="New password"
        secure
        autoComplete="new-password"
        textContentType="newPassword"
        helper={strength.label ? `Strength: ${strength.label}` : `At least ${PASSWORD_RULES.min} characters, with letters and numbers.`}
        testID="new-password"
      />
      <FormTextField control={form.control} name="confirm" label="Confirm new password" secure autoComplete="new-password" textContentType="newPassword" testID="confirm-password" />
      {error ? <InlineAlert tone="danger" message={error} /> : null}
      <Button label="Change password" fullWidth loading={form.formState.isSubmitting} onPress={() => void submit()} testID="submit-password-change" />
    </View>
  );
}

const styles = StyleSheet.create({ body: { gap: SPACING.md } });
