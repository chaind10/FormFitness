/**
 * Haptic feedback that honours the person's in-app setting. Haptics are a supplement: every
 * action they accompany is also visible and announced, so failures are ignored.
 */
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

let enabled = true;

export function setHapticsEnabled(value: boolean): void {
  enabled = value;
}

function run(effect: () => Promise<void>): void {
  if (!enabled || Platform.OS === 'web') return;
  effect().catch(() => undefined);
}

export const haptics = {
  /** A light tap for selections and toggles. */
  selection: () => run(() => Haptics.selectionAsync()),
  /** Primary actions such as completing a set. */
  impact: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};
