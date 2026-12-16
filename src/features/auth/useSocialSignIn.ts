import { useState } from 'react';

import { useToast } from '@/components/ui/Toast';
import { toAuthFlowError } from '@/features/auth/errors';
import { signInWithProvider, type SocialProvider } from '@/features/auth/service';

/** Runs a Google/Apple sign-in with busy state; cancelling is silent, failures show a toast. */
export function useSocialSignIn() {
  const toast = useToast();
  const [busy, setBusy] = useState<SocialProvider | null>(null);
  const start = async (provider: SocialProvider) => {
    if (busy) return;
    setBusy(provider);
    try {
      await signInWithProvider(provider);
    } catch (error) {
      const flow = toAuthFlowError(error);
      if (flow.kind !== 'cancelled') toast.show(flow.message, { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };
  return { busy, start };
}
