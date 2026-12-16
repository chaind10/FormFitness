import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { ListRow } from '@/components/ui/display';
import { Sheet } from '@/components/ui/Sheet';

export interface SheetAction {
  key: string;
  label: string;
  icon?: LucideIcon;
  destructive?: boolean;
  disabled?: boolean;
  hint?: string;
  onPress: () => void;
}

export interface ActionSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  actions: readonly SheetAction[];
  testID?: string;
}

/** A list of actions in a bottom sheet (the "more" menu). Closes before running the action. */
export function ActionSheet({ visible, onClose, title, subtitle, actions, testID }: ActionSheetProps) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title} subtitle={subtitle} testID={testID}>
      <View style={styles.list}>
        {actions
          .filter((a) => !a.disabled)
          .map((a) => (
            <ListRow
              key={a.key}
              title={a.label}
              subtitle={a.hint}
              icon={a.icon}
              iconTone={a.destructive ? 'danger' : 'neutral'}
              destructive={a.destructive}
              chevron={false}
              onPress={() => {
                onClose();
                // Let the sheet start closing before navigation or dialogs open.
                setTimeout(a.onPress, 120);
              }}
              testID={testID ? `${testID}-${a.key}` : undefined}
            />
          ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({ list: { gap: 2 } });
