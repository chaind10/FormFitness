import { Plus, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ChipGroup } from '@/components/ui/Chip';
import { SwitchRow } from '@/components/ui/controls';
import { Divider, ListRow } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { NumberField } from '@/components/ui/NumberField';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { WeightInput } from '@/features/workouts/components/MeasureInputs';
import { SET_LIMITS, TEMPO_RE } from '@/features/workouts/schemas';
import { SET_TYPE_INFO, SET_TYPES, type SessionExercise, type SetType, type WorkoutSet } from '@/features/workouts/types';
import { SPACING } from '@/theme/tokens';
import { METERS_PER_FOOT, roundTo, type UnitSystem } from '@/utils/units';

const RPE_VALUES = ['5', '5.5', '6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10'] as const;
const RIR_VALUES = ['0', '1', '2', '3', '4', '5', '6'] as const;

export interface SetOptionsSheetProps {
  visible: boolean;
  onClose: () => void;
  exercise: SessionExercise | null;
  set: WorkoutSet | null;
  label: string;
  system: UnitSystem;
  onPatch: (patch: Partial<WorkoutSet>) => void;
  onSetType: (type: SetType) => void;
  onRemove: () => void;
}

export function SetOptionsSheet(props: SetOptionsSheetProps) {
  const { visible, onClose, exercise, set, label } = props;
  return (
    <Sheet visible={visible && exercise !== null && set !== null} onClose={onClose} title={set ? `Set ${label}` : 'Set'} subtitle={exercise?.snapshot.name} testID="set-options">
      {exercise && set ? <SetOptionsBody key={set.id} {...props} exercise={exercise} set={set} /> : null}
    </Sheet>
  );
}

function SetOptionsBody({ exercise, set, system, onPatch, onSetType, onRemove }: SetOptionsSheetProps & { exercise: SessionExercise; set: WorkoutSet }) {
  const tracking = exercise.snapshot.trackingType;
  const repsBased = tracking === 'weight_reps' || tracking === 'bodyweight_reps' || tracking === 'weighted_bodyweight' || tracking === 'assisted_bodyweight';
  const [effortMode, setEffortMode] = useState<'none' | 'rpe' | 'rir'>(set.rpe !== null ? 'rpe' : set.rir !== null ? 'rir' : 'none');
  const [tempo, setTempo] = useState(set.tempo ?? '');
  const [notes, setNotes] = useState(set.notes ?? '');
  const tempoValid = tempo.trim() === '' || TEMPO_RE.test(tempo.trim().toUpperCase());

  const changeMode = (mode: 'none' | 'rpe' | 'rir') => {
    setEffortMode(mode);
    if (mode === 'none') onPatch({ rpe: null, rir: null });
    if (mode === 'rpe') onPatch({ rir: null });
    if (mode === 'rir') onPatch({ rpe: null });
  };

  const elevationFactor = system === 'metric' ? 1 : METERS_PER_FOOT;

  return (
    <View style={styles.body}>
      <View style={styles.group}>
        <Text variant="supportingStrong" color="textSecondary">
          Set type
        </Text>
        <ChipGroup
          accessibilityLabel="Set type"
          options={SET_TYPES.map((t) => ({ value: t, label: SET_TYPE_INFO[t].label }))}
          value={set.setType}
          onChange={onSetType}
          testID="set-type"
        />
        <Text variant="supporting" color="textSecondary">
          {SET_TYPE_INFO[set.setType].description}
        </Text>
      </View>

      {set.setType === 'drop' && (tracking === 'weight_reps' || tracking === 'weighted_bodyweight') ? (
        <View style={styles.group}>
          <Text variant="supportingStrong" color="textSecondary">
            Drops
          </Text>
          {set.dropSegments.map((seg, i) => (
            <View key={i} style={styles.dropRow}>
              <Text variant="supportingStrong" color="textTertiary" style={styles.dropLabel}>
                {i + 1}
              </Text>
              <View style={styles.flex}>
                <WeightInput
                  kg={seg.weightKg}
                  onChange={(kg) => onPatch({ dropSegments: set.dropSegments.map((d, k) => (k === i ? { ...d, weightKg: kg } : d)) })}
                  system={system}
                  accessibilityLabel={`Drop ${i + 1} weight`}
                />
              </View>
              <NumberField
                value={seg.reps}
                onChange={(reps) => onPatch({ dropSegments: set.dropSegments.map((d, k) => (k === i ? { ...d, reps } : d)) })}
                max={SET_LIMITS.maxReps}
                accessibilityLabel={`Drop ${i + 1} reps`}
                placeholder="reps"
                style={styles.flex}
              />
              <IconButton icon={X} accessibilityLabel={`Remove drop ${i + 1}`} onPress={() => onPatch({ dropSegments: set.dropSegments.filter((_, k) => k !== i) })} />
            </View>
          ))}
          {set.dropSegments.length < SET_LIMITS.maxDropSegments ? (
            <ListRow
              title="Add a drop"
              icon={Plus}
              onPress={() => onPatch({ dropSegments: [...set.dropSegments, { weightKg: null, reps: null }] })}
              testID="add-drop"
            />
          ) : null}
        </View>
      ) : null}

      {repsBased ? (
        <View style={styles.group}>
          <Text variant="supportingStrong" color="textSecondary">
            Effort
          </Text>
          <SegmentedControl
            accessibilityLabel="Effort scale"
            value={effortMode}
            onChange={changeMode}
            options={[
              { value: 'none', label: 'None' },
              { value: 'rpe', label: 'RPE', accessibilityLabel: 'Rating of perceived exertion' },
              { value: 'rir', label: 'RIR', accessibilityLabel: 'Reps in reserve' },
            ]}
            testID="effort-mode"
          />
          {effortMode === 'rpe' ? (
            <>
              <ChipGroup
                accessibilityLabel="Rating of perceived exertion"
                options={RPE_VALUES.map((v) => ({ value: v, label: v }))}
                value={set.rpe !== null ? String(set.rpe) : null}
                onChange={(v) => onPatch({ rpe: set.rpe === Number(v) ? null : Number(v) })}
                testID="rpe"
              />
              <Text variant="meta" color="textTertiary">
                10 means you couldn&apos;t have done another rep; 8 means about two left.
              </Text>
            </>
          ) : null}
          {effortMode === 'rir' ? (
            <>
              <ChipGroup
                accessibilityLabel="Reps in reserve"
                options={RIR_VALUES.map((v) => ({ value: v, label: v === '6' ? '6+' : v }))}
                value={set.rir !== null ? String(Math.min(6, set.rir)) : null}
                onChange={(v) => onPatch({ rir: set.rir === Number(v) ? null : Number(v) })}
                testID="rir"
              />
              <Text variant="meta" color="textTertiary">
                How many more good reps you had left.
              </Text>
            </>
          ) : null}
          <SwitchRow label="Went to failure" description="You couldn't complete another rep with good form." value={set.toFailure} onValueChange={(toFailure) => onPatch({ toFailure })} testID="to-failure" />
          {tracking === 'weight_reps' ? (
            <View style={styles.inlineField}>
              <Text variant="body" style={styles.flex}>
                Reps with a spotter&apos;s help
              </Text>
              <NumberField
                value={set.assistedReps}
                onChange={(assistedReps) => onPatch({ assistedReps })}
                max={Math.min(100, set.reps ?? 100)}
                accessibilityLabel="Reps completed with a spotter's help"
                placeholder="0"
                style={styles.smallField}
                testID="assisted-reps"
              />
            </View>
          ) : null}
        </View>
      ) : null}

      {tracking === 'distance_duration' ? (
        <View style={styles.group}>
          <Text variant="supportingStrong" color="textSecondary">
            Details
          </Text>
          <View style={styles.inlineField}>
            <Text variant="body" style={styles.flex}>
              Incline (%)
            </Text>
            <NumberField
              value={set.inclinePct}
              onChange={(inclinePct) => onPatch({ inclinePct })}
              decimals={1}
              min={0}
              max={SET_LIMITS.maxIncline}
              accessibilityLabel="Incline in percent"
              style={styles.smallField}
            />
          </View>
          <View style={styles.inlineField}>
            <Text variant="body" style={styles.flex}>
              Average heart rate (bpm)
            </Text>
            <NumberField
              value={set.avgHeartRate}
              onChange={(avgHeartRate) => onPatch({ avgHeartRate })}
              min={SET_LIMITS.minHeartRate}
              max={SET_LIMITS.maxHeartRate}
              accessibilityLabel="Average heart rate in beats per minute"
              style={styles.smallField}
            />
          </View>
          <View style={styles.inlineField}>
            <Text variant="body" style={styles.flex}>
              Elevation gain ({system === 'metric' ? 'm' : 'ft'})
            </Text>
            <NumberField
              value={set.elevationGainM === null ? null : roundTo(set.elevationGainM / elevationFactor, 0)}
              onChange={(v) => onPatch({ elevationGainM: v === null ? null : roundTo(v * elevationFactor, 1) })}
              max={roundTo(SET_LIMITS.maxElevationM / elevationFactor, 0)}
              accessibilityLabel={`Elevation gain in ${system === 'metric' ? 'metres' : 'feet'}`}
              style={styles.smallField}
            />
          </View>
        </View>
      ) : null}

      {repsBased ? (
        <TextField
          label="Tempo"
          optional
          value={tempo}
          onChangeText={(t) => {
            const next = t.toUpperCase().replace(/[^0-9X-]/g, '').slice(0, 11);
            setTempo(next);
            if (next === '') onPatch({ tempo: null });
            else if (TEMPO_RE.test(next)) onPatch({ tempo: next });
          }}
          error={tempoValid ? null : 'Use four parts, like 3-1-1-0 (X means explosive).'}
          helper={tempoValid ? 'Seconds down, pause, up, pause. For example 3-1-1-0.' : null}
          autoCapitalize="characters"
          autoCorrect={false}
          testID="set-tempo"
        />
      ) : null}

      <TextField
        label="Note"
        optional
        multiline
        value={notes}
        onChangeText={(t) => {
          const next = t.slice(0, SET_LIMITS.maxNotes);
          setNotes(next);
          onPatch({ notes: next.trim() ? next : null });
        }}
        maxLength={SET_LIMITS.maxNotes}
        testID="set-note"
      />

      <Divider />
      <ListRow title="Remove set" icon={Trash2} destructive onPress={onRemove} testID="remove-set" />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: SPACING.lg },
  group: { gap: SPACING.xs },
  flex: { flex: 1 },
  dropRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  dropLabel: { width: 20, textAlign: 'center' },
  inlineField: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  smallField: { width: 88, flex: 0 },
});
