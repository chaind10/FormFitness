import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ChipGroup } from '@/components/ui/Chip';
import { StatTile } from '@/components/ui/display';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { OptionCard } from '@/features/onboarding/components/OptionCard';
import { formatVolumeKg } from '@/features/workouts/format';
import { summarizeSession } from '@/features/workouts/logic/performance';
import { pendingSets } from '@/features/workouts/logic/session';
import type { WorkoutSession } from '@/features/workouts/types';
import { SPACING } from '@/theme/tokens';
import { formatDurationWords, type UnitSystem } from '@/utils/units';

const FEELINGS = ['Rough', 'Hard', 'OK', 'Good', 'Great'] as const;

export interface FinishSheetProps {
  visible: boolean;
  onClose: () => void;
  session: WorkoutSession;
  system: UnitSystem;
  saving: boolean;
  error: string | null;
  onFinish: (params: { pendingMode: 'discard' | 'complete_valid'; notes: string | null; rating: number | null }) => void;
  onDiscard: () => void;
}

export function FinishSheet({ visible, onClose, session, system, saving, error, onFinish, onDiscard }: FinishSheetProps) {
  const [mode, setMode] = useState<'discard' | 'complete_valid'>('complete_valid');
  const [rating, setRating] = useState<number | null>(session.rating);
  const [notes, setNotes] = useState(session.notes ?? '');
  const pending = pendingSets(session);
  const summary = summarizeSession(session);
  const canSave = pending.completed > 0 || (mode === 'complete_valid' && pending.pendingWithValues > 0);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      dismissible={!saving}
      title="Finish workout"
      subtitle={session.name}
      testID="finish-sheet"
      footer={
        <View style={styles.footer}>
          <Button
            label="Save workout"
            fullWidth
            loading={saving}
            disabled={!canSave}
            onPress={() => onFinish({ pendingMode: mode, notes: notes.trim() ? notes.trim() : null, rating })}
            testID="save-workout"
          />
          <Button label="Discard workout" variant="ghost" fullWidth disabled={saving} onPress={onDiscard} testID="discard-workout" />
        </View>
      }
    >
      <View style={styles.body}>
        <View style={styles.tiles}>
          <StatTile label="Time" value={formatDurationWords(summary.durationSeconds)} style={styles.tile} />
          <StatTile label="Sets done" value={String(pending.completed)} style={styles.tile} />
          {summary.volumeKg > 0 ? <StatTile label="Volume" value={formatVolumeKg(summary.volumeKg, system)} style={styles.tile} /> : null}
        </View>

        {error ? <InlineAlert message={error} /> : null}

        {pending.pendingWithValues > 0 ? (
          <View style={styles.group}>
            <Text variant="supportingStrong" color="textSecondary">
              {pending.pendingWithValues === 1 ? '1 set has values but isn’t ticked' : `${pending.pendingWithValues} sets have values but aren’t ticked`}
            </Text>
            <OptionCard title="Log them too" description="Count them as done with the values you entered." selected={mode === 'complete_valid'} onPress={() => setMode('complete_valid')} testID="pending-complete" />
            <OptionCard title="Leave them out" description="Only ticked sets are saved." selected={mode === 'discard'} onPress={() => setMode('discard')} testID="pending-discard" />
          </View>
        ) : null}
        {pending.pendingEmpty > 0 ? (
          <Text variant="supporting" color="textSecondary">
            {pending.pendingEmpty === 1 ? '1 empty set will be left out.' : `${pending.pendingEmpty} empty sets will be left out.`}
          </Text>
        ) : null}
        {!canSave ? (
          <InlineAlert tone="info" message="Tick off at least one set to save this workout, or discard it." />
        ) : null}

        <View style={styles.group}>
          <Text variant="supportingStrong" color="textSecondary">
            How did it feel?
          </Text>
          <ChipGroup
            accessibilityLabel="How did it feel"
            options={FEELINGS.map((label, i) => ({ value: String(i + 1), label }))}
            value={rating !== null ? String(rating) : null}
            onChange={(v) => setRating(rating === Number(v) ? null : Number(v))}
            testID="workout-rating"
          />
        </View>
        <TextField label="Notes" optional multiline value={notes} onChangeText={setNotes} maxLength={2000} placeholder="Energy, sleep, anything worth remembering" testID="workout-notes" />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: SPACING.lg },
  footer: { gap: SPACING.xs },
  group: { gap: SPACING.xs },
  tiles: { flexDirection: 'row', gap: SPACING.sm, flexWrap: 'wrap' },
  tile: { flexGrow: 1, flexBasis: '30%', minWidth: 140 },
});
