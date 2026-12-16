import { router } from 'expo-router';
import { Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useDialog } from '@/components/ui/Dialog';
import { ErrorState, LoadingState } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { ReorderableList } from '@/components/ui/ReorderableList';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import { useProfile, useUpdateProfile } from '@/features/profile/hooks';
import {
  draftsFromSlots,
  MAX_MEAL_SLOTS,
  MEAL_NAME_MAX,
  mealSlotsChanged,
  moveItem,
  validateMealDrafts,
  type MealSlotDraft,
} from '@/features/profile/logic/meal-slots';
import { DEFAULT_MEAL_SLOTS, type Profile } from '@/features/profile/types';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { haptics } from '@/services/haptics';
import { SPACING } from '@/theme/tokens';
import { friendlyError } from '@/utils/errors';

const ROW_HEIGHT = 64;

export default function MealsScreen() {
  const profile = useProfile();
  if (profile.isError) return <ErrorState onRetry={() => void profile.refetch()} />;
  if (!profile.data) return <LoadingState />;
  return <MealsForm key={profile.data.updatedAt} profile={profile.data} />;
}

function MealsForm({ profile }: { profile: Profile }) {
  const update = useUpdateProfile();
  const toast = useToast();
  const dialog = useDialog();
  const [drafts, setDrafts] = useState<MealSlotDraft[]>(() => draftsFromSlots(profile.mealSlots));
  const [nextId, setNextId] = useState(1);
  const [problem, setProblem] = useState<{ message: string; ids: string[] } | null>(null);
  const dirty = mealSlotsChanged(drafts, profile.mealSlots);
  const { allowLeave } = useUnsavedChangesGuard(dirty);

  const edit = (next: MealSlotDraft[]) => {
    setDrafts(next);
    if (problem) setProblem(null);
  };

  const add = () => {
    if (drafts.length >= MAX_MEAL_SLOTS) return;
    haptics.selection();
    edit([...drafts, { id: `new_${nextId}`, key: null, name: '' }]);
    setNextId((n) => n + 1);
  };

  const remove = async (draft: MealSlotDraft) => {
    if (drafts.length <= 1) return;
    if (draft.key !== null) {
      const ok = await dialog.confirm({
        title: `Remove ${draft.name.trim() || 'this meal'}?`,
        message: 'Food you already logged under it stays in your diary, shown under its old name.',
        confirmLabel: 'Remove',
        destructive: true,
      });
      if (!ok) return;
    }
    edit(drafts.filter((d) => d.id !== draft.id));
  };

  const save = async () => {
    const result = validateMealDrafts(drafts);
    if (!result.ok) {
      haptics.warning();
      // Name the meals involved, since the rows themselves have no room for messages.
      const names = [...new Set(result.invalidIds.map((id) => drafts.find((d) => d.id === id)?.name.trim()).filter((n): n is string => Boolean(n)))];
      setProblem({ message: names.length > 0 ? `${result.message} Check: ${names.join(', ')}.` : result.message, ids: result.invalidIds });
      return;
    }
    try {
      await update.mutateAsync({ mealSlots: result.slots });
      haptics.success();
      allowLeave();
      router.back();
      toast.show('Meal names saved.', { tone: 'success' });
    } catch (e) {
      toast.show(friendlyError(e, 'Could not save your meal names.'), { tone: 'error' });
    }
  };

  const isDefault = JSON.stringify(drafts.map((d) => [d.key, d.name.trim()])) === JSON.stringify(DEFAULT_MEAL_SLOTS.map((s) => [s.key, s.name]));

  return (
    <Screen
      testID="meals-screen"
      footer={<Button label="Save" fullWidth disabled={!dirty} loading={update.isPending} onPress={() => void save()} testID="meals-save" />}
    >
      <ScreenHeader title="Meal names" subtitle={`Up to ${MAX_MEAL_SLOTS} meals, in the order you eat them.`} back />
      {problem ? <InlineAlert tone="danger" message={problem.message} testID="meals-problem" /> : null}
      <ReorderableList
        items={drafts}
        keyOf={(d) => d.id}
        labelOf={(d) => d.name.trim() || 'New meal'}
        rowHeight={ROW_HEIGHT}
        onReorder={(from, to) => edit(moveItem(drafts, from, to))}
        renderItem={(d, index, handle) => (
          <Card padded={false} style={styles.row}>
            {handle}
            <TextField
              label={`Meal ${index + 1} name`}
              hideLabel
              value={d.name}
              onChangeText={(name) => edit(drafts.map((x) => (x.id === d.id ? { ...x, name } : x)))}
              maxLength={MEAL_NAME_MAX}
              placeholder="Meal name"
              autoCapitalize="sentences"
              containerStyle={styles.field}
              testID={`meal-name-${index}`}
            />
            <IconButton
              icon={Trash2}
              accessibilityLabel={`Remove ${d.name.trim() || 'this meal'}`}
              onPress={() => void remove(d)}
              disabled={drafts.length <= 1}
              testID={`meal-remove-${index}`}
            />
          </Card>
        )}
        testID="meal-list"
      />
      <View style={styles.actions}>
        <Button label="Add a meal" icon={Plus} variant="secondary" onPress={add} disabled={drafts.length >= MAX_MEAL_SLOTS} testID="meal-add" />
        {!isDefault ? (
          <Button
            label="Use the defaults"
            variant="ghost"
            onPress={() => edit(draftsFromSlots(DEFAULT_MEAL_SLOTS))}
            testID="meal-defaults"
          />
        ) : null}
      </View>
      <Text variant="supporting" color="textTertiary">
        Renaming a meal keeps everything already logged under it.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { height: ROW_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, paddingLeft: SPACING.xs, paddingRight: SPACING.xxs },
  field: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, alignItems: 'center' },
});
