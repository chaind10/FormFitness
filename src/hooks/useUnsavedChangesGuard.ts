import { usePreventRemove } from 'expo-router';
import { useRef, useState } from 'react';

import { useDialog } from '@/components/ui/Dialog';

/**
 * Asks before leaving a screen with unsaved edits (back button, swipe, Android back, and closing
 * the browser tab on web). Call `allowLeave()` right before navigating away after a save.
 */
export function useUnsavedChangesGuard(dirty: boolean, message = 'Your changes will be lost.') {
  const dialog = useDialog();
  const [bypass, setBypass] = useState(false);
  const asking = useRef(false);
  const disable = usePreventRemove(dirty && !bypass, ({ repeat }) => {
    if (asking.current) return;
    asking.current = true;
    void dialog
      .confirm({ title: 'Discard changes?', message, confirmLabel: 'Discard', cancelLabel: 'Keep editing', destructive: true })
      .then((ok) => {
        asking.current = false;
        if (!ok) return;
        setBypass(true);
        // `repeat` lifts the prevention itself before replaying the navigation.
        repeat();
      });
  });
  return {
    allowLeave: () => {
      setBypass(true);
      disable();
    },
  };
}
