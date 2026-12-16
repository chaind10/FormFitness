import { Check, Utensils } from 'lucide-react-native';

import { ActionSheet } from '@/components/ui/ActionSheet';
import type { MealSlot } from '@/features/profile/types';

export interface MealPickerSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  slots: readonly MealSlot[];
  value: string | null;
  onPick: (mealKey: string) => void;
  testID?: string;
}

/** Choose one of the person's meals. The current meal is marked. */
export function MealPickerSheet({ visible, onClose, title = 'Choose a meal', slots, value, onPick, testID }: MealPickerSheetProps) {
  return (
    <ActionSheet
      visible={visible}
      onClose={onClose}
      title={title}
      actions={slots.map((slot) => ({
        key: slot.key,
        label: slot.name,
        icon: slot.key === value ? Check : Utensils,
        hint: slot.key === value ? 'Selected' : undefined,
        onPress: () => onPick(slot.key),
      }))}
      testID={testID}
    />
  );
}
