/**
 * A vertical list whose rows can be dragged into a new order by their handle (press and hold,
 * then drag). Every row also offers "Move up" / "Move down" accessibility actions, so reordering
 * never depends on a gesture. Rows have a fixed height while the list is shown.
 */
import { GripVertical } from 'lucide-react-native';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { MOTION } from '@/theme/tokens';

export interface ReorderableListProps<T> {
  items: readonly T[];
  keyOf: (item: T) => string;
  /** Spoken name of an item for the move actions. */
  labelOf: (item: T) => string;
  rowHeight: number;
  /** Space between rows. */
  gap?: number;
  renderItem: (item: T, index: number, handle: ReactNode) => ReactNode;
  onReorder: (from: number, to: number) => void;
  testID?: string;
}

/** Index a dragged row should move to, given where it started and how far it moved. */
export function targetIndex(start: number, translationY: number, slot: number, count: number): number {
  'worklet';
  if (count <= 0 || slot <= 0) return 0;
  const raw = Math.round((start * slot + translationY) / slot);
  return Math.min(count - 1, Math.max(0, raw));
}

export function ReorderableList<T>({ items, keyOf, labelOf, rowHeight, gap = 8, renderItem, onReorder, testID }: ReorderableListProps<T>) {
  const slot = rowHeight + gap;
  const keys = items.map(keyOf);
  const order = useSharedValue<string[]>(keys);
  const keySignature = keys.join('|');

  // Re-sync when the list itself changes (after a reorder is saved, or items are added/removed).
  useEffect(() => {
    order.value = keySignature === '' ? [] : keySignature.split('|');
  }, [keySignature, order]);

  const commit = (from: number, to: number) => {
    if (from !== to) onReorder(from, to);
  };

  return (
    <View style={{ height: Math.max(0, items.length * slot - gap) }} testID={testID}>
      {items.map((item, index) => (
        <Row
          key={keys[index]}
          id={keys[index]!}
          index={index}
          count={items.length}
          slot={slot}
          rowHeight={rowHeight}
          order={order}
          label={labelOf(item)}
          onCommit={commit}
        >
          {(handle) => renderItem(item, index, handle)}
        </Row>
      ))}
    </View>
  );
}

interface RowProps {
  id: string;
  index: number;
  count: number;
  slot: number;
  rowHeight: number;
  order: ReturnType<typeof useSharedValue<string[]>>;
  label: string;
  onCommit: (from: number, to: number) => void;
  children: (handle: ReactNode) => ReactNode;
}

function Row({ id, index, count, slot, rowHeight, order, label, onCommit, children }: RowProps) {
  const { colors, reduceMotion } = useTheme();
  const active = useSharedValue(false);
  const start = useSharedValue(index);
  const dragY = useSharedValue(0);

  const animatedStyle = useAnimatedStyle(() => {
    const position = order.value.indexOf(id);
    const top = active.value ? start.value * slot + dragY.value : (position < 0 ? index : position) * slot;
    return {
      top: active.value || reduceMotion ? top : withTiming(top, { duration: MOTION.fast }),
      zIndex: active.value ? 10 : 0,
      transform: [{ scale: active.value && !reduceMotion ? 1.02 : 1 }],
      opacity: active.value ? 0.96 : 1,
    };
  });

  const pan = usePanGesture({
    activateAfterLongPress: 180,
    onActivate: () => {
      'worklet';
      start.value = Math.max(0, order.value.indexOf(id));
      dragY.value = 0;
      active.value = true;
      scheduleOnRN(haptics.selection);
    },
    onUpdate: (e) => {
      'worklet';
      dragY.value = e.translationY;
      const to = targetIndex(start.value, e.translationY, slot, count);
      const from = order.value.indexOf(id);
      if (from !== to && from >= 0) {
        const next = order.value.slice();
        next.splice(from, 1);
        next.splice(to, 0, id);
        order.value = next;
      }
    },
    onFinalize: () => {
      'worklet';
      if (!active.value) return;
      const to = Math.max(0, order.value.indexOf(id));
      active.value = false;
      dragY.value = 0;
      scheduleOnRN(onCommit, start.value, to);
    },
  });

  const handle = (
    <GestureDetector gesture={pan}>
      <View
        style={styles.handle}
        accessible={false}
        importantForAccessibility="no"
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <GripVertical size={20} color={colors.textTertiary} />
      </View>
    </GestureDetector>
  );

  return (
    <Animated.View
      style={[styles.row, { height: rowHeight }, animatedStyle]}
      accessibilityActions={[
        ...(index > 0 ? [{ name: 'moveUp', label: `Move ${label} up` }] : []),
        ...(index < count - 1 ? [{ name: 'moveDown', label: `Move ${label} down` }] : []),
      ]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'moveUp' && index > 0) onCommit(index, index - 1);
        if (e.nativeEvent.actionName === 'moveDown' && index < count - 1) onCommit(index, index + 1);
      }}
    >
      {children(handle)}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { position: 'absolute', left: 0, right: 0 },
  handle: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
