import { router, useLocalSearchParams } from 'expo-router';
import { ArrowDown, ArrowLeftRight, ArrowUp, Check, Dumbbell, Link2, ListOrdered, Play, Plus, SearchX, StickyNote, Timer, Trash2, Unlink } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ActionSheet, type SheetAction } from '@/components/ui/ActionSheet';
import { Button } from '@/components/ui/Button';
import { ChipGroup } from '@/components/ui/Chip';
import { Divider, EmptyState, ErrorState, ListRow, LoadingState } from '@/components/ui/display';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { ReorderableList } from '@/components/ui/ReorderableList';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import { openExercisePicker } from '@/features/exercises/picker';
import { toExerciseSnapshot } from '@/features/exercises/types';
import { useProfile } from '@/features/profile/hooks';
import type { Profile } from '@/features/profile/types';
import { useStartWorkout } from '@/features/workouts/active/useStartWorkout';
import { RoutineExerciseEditor } from '@/features/workouts/components/RoutineExerciseEditor';
import { useRoutine, useSaveRoutine } from '@/features/workouts/hooks';
import { addExercisesToDraft, addTarget, defaultTargetsFor, emptyRoutineDraft, sameDraft, targetSummary } from '@/features/workouts/logic/routine-draft';
import { isLinkedWithNext, moveGrouped, removeGrouped, supersetLetter, toggleLinkWithNext } from '@/features/workouts/logic/supersets';
import type { RoutineDraft } from '@/features/workouts/repository';
import { ROUTINE_LIMITS, RoutineDraftSchema } from '@/features/workouts/schemas';
import { type Routine, SET_TYPE_INFO, SET_TYPES, type SetTarget, type SetType } from '@/features/workouts/types';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';
import type { Weekday } from '@/utils/dates';
import { weekdayShort } from '@/utils/dates';
import { createId } from '@/utils/ids';
import { formatDuration } from '@/utils/units';
import { friendlyError } from '@/utils/errors';

const REST_CHOICES = [0, 30, 45, 60, 90, 120, 150, 180, 240, 300];
const COMPACT_ROW = 64;

export default function RoutineBuilderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const routineId = !isNew && typeof id === 'string' ? id.slice(0, 64) : undefined;
  const routine = useRoutine(routineId);
  const profile = useProfile();

  if (profile.isError || routine.isError) return <ErrorState onRetry={() => void Promise.all([profile.refetch(), routine.refetch()])} />;
  if (!profile.data || (routineId && routine.isPending)) return <LoadingState />;
  if (routineId && !routine.data) {
    return (
      <Screen>
        <ScreenHeader title="Routine" back />
        <EmptyState icon={SearchX} title="Routine not found" message="It may have been deleted on another device." actionLabel="Back to Train" onAction={() => router.replace('/train')} />
      </Screen>
    );
  }
  return <RoutineBuilder key={routine.data?.id ?? 'new'} existing={routine.data ?? null} profile={profile.data} />;
}

function draftOf(r: Routine | null): RoutineDraft {
  if (!r) return emptyRoutineDraft();
  return { name: r.name, notes: r.notes, scheduledWeekdays: [...r.scheduledWeekdays], exercises: r.exercises.map((e) => ({ ...e, targets: e.targets.map((t) => ({ ...t })) })) };
}

type SheetState =
  | { kind: 'menu'; index: number }
  | { kind: 'setType'; index: number; setIndex: number }
  | { kind: 'rest'; index: number }
  | { kind: 'notes'; index: number; text: string }
  | null;

function RoutineBuilder({ existing, profile }: { existing: Routine | null; profile: Profile }) {
  const save = useSaveRoutine();
  const toast = useToast();
  const start = useStartWorkout();
  const [initial] = useState(() => draftOf(existing));
  const [draft, setDraft] = useState<RoutineDraft>(initial);
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [reorder, setReorder] = useState(false);
  const [sheet, setSheet] = useState<SheetState>(null);
  const dirty = !sameDraft(draft, initial);
  const guard = useUnsavedChangesGuard(dirty, 'Your changes to this routine will be lost.');
  const system = profile.unitSystem;
  const { colors } = useTheme();

  const letters = useMemo(() => {
    const labels: (string | null)[] = [];
    let position = 0;
    draft.exercises.forEach((e, i) => {
      if (e.supersetGroup === null) {
        labels.push(null);
        position = 0;
        return;
      }
      position = i > 0 && draft.exercises[i - 1]!.supersetGroup === e.supersetGroup ? position + 1 : 1;
      labels.push(`${supersetLetter(e.supersetGroup)}${position}`);
    });
    return labels;
  }, [draft.exercises]);

  const weekdays = useMemo(() => Array.from({ length: 7 }, (_, i) => ((profile.weekStartsOn + i) % 7) as Weekday), [profile.weekStartsOn]);

  const setExercises = useCallback((fn: (list: RoutineDraft['exercises']) => RoutineDraft['exercises']) => setDraft((d) => ({ ...d, exercises: fn(d.exercises) })), []);

  const onChangeTargets = useCallback(
    (index: number, targets: SetTarget[]) => setExercises((list) => list.map((e, i) => (i === index ? { ...e, targets } : e))),
    [setExercises],
  );
  const onAddSet = useCallback(
    (index: number) =>
      setExercises((list) =>
        list.map((e, i) => {
          if (i !== index) return e;
          if (e.targets.length >= ROUTINE_LIMITS.maxTargets) {
            toast.show(`Up to ${ROUTINE_LIMITS.maxTargets} sets per exercise.`, { tone: 'info' });
            return e;
          }
          return { ...e, targets: addTarget(e.targets, e.snapshot) };
        }),
      ),
    [setExercises, toast],
  );
  const onToggleLink = useCallback(
    (index: number) => setExercises((list) => toggleLinkWithNext(list, index) ?? list),
    [setExercises],
  );
  const onOpenMenu = useCallback((index: number) => setSheet({ kind: 'menu', index }), []);
  const onOpenSetType = useCallback((index: number, setIndex: number) => setSheet({ kind: 'setType', index, setIndex }), []);
  const onOpenRest = useCallback((index: number) => setSheet({ kind: 'rest', index }), []);
  const onOpenNotes = useCallback((index: number, notes: string | null) => setSheet({ kind: 'notes', index, text: notes ?? '' }), []);

  const addExercises = () =>
    openExercisePicker({
      mode: 'multiple',
      title: 'Add exercises',
      max: Math.max(1, ROUTINE_LIMITS.maxExercises - draft.exercises.length),
      onPick: (picked) =>
        setDraft((d) => {
          const result = addExercisesToDraft(d, picked, createId);
          if (result.skipped > 0) toast.show(`A routine can have up to ${ROUTINE_LIMITS.maxExercises} exercises.`, { tone: 'info' });
          return result.draft;
        }),
    });

  const replaceExercise = (index: number) => {
    const current = draft.exercises[index];
    if (!current) return;
    openExercisePicker({
      mode: 'single',
      title: `Replace ${current.snapshot.name}`,
      confirmVerb: 'Use',
      excludeIds: [current.exerciseId],
      onPick: ([picked]) => {
        if (!picked) return;
        setExercises((list) =>
          list.map((e, i) => {
            if (i !== index) return e;
            const snapshot = toExerciseSnapshot(picked);
            const sameTracking = snapshot.trackingType === e.snapshot.trackingType;
            return { ...e, exerciseId: picked.id, snapshot, targets: sameTracking ? e.targets : defaultTargetsFor(snapshot).slice(0, Math.max(1, e.targets.length)) };
          }),
        );
      },
    });
  };

  const submit = async () => {
    const normalized: RoutineDraft = { ...draft, name: draft.name.replace(/\s+/g, ' ').trim(), notes: draft.notes?.trim() ? draft.notes.trim() : null };
    const result = RoutineDraftSchema.safeParse(normalized);
    if (!result.success) {
      const issue = result.error.issues[0];
      if (issue?.path[0] === 'name') setNameError(issue.message);
      else setFormError(issue?.message ?? 'Check this routine and try again.');
      toast.show(issue?.message ?? 'Check this routine.', { tone: 'error' });
      return;
    }
    const badRange = normalized.exercises.find((e) => e.targets.some((t) => t.repsMin !== null && t.repsMax !== null && t.repsMax < t.repsMin));
    if (badRange) {
      setFormError(`In ${badRange.snapshot.name}, a rep range has its highest number below its lowest.`);
      return;
    }
    setNameError(null);
    setFormError(null);
    try {
      const saved = await save.mutateAsync({ draft: normalized, id: existing?.id });
      guard.allowLeave();
      toast.show(existing ? 'Routine saved.' : `Created "${saved.name}".`, { tone: 'success' });
      if (router.canGoBack()) router.back();
      else router.replace('/train');
    } catch (e) {
      setFormError(friendlyError(e, 'Could not save the routine.'));
    }
  };

  const menuIndex = sheet?.kind === 'menu' ? sheet.index : -1;
  const menuItem = draft.exercises[menuIndex];
  const menuActions: SheetAction[] = menuItem
    ? [
        { key: 'replace', label: 'Replace exercise', icon: ArrowLeftRight, onPress: () => replaceExercise(menuIndex) },
        { key: 'rest', label: 'Rest time', icon: Timer, onPress: () => setSheet({ kind: 'rest', index: menuIndex }) },
        { key: 'notes', label: menuItem.notes ? 'Edit note' : 'Add note', icon: StickyNote, onPress: () => setSheet({ kind: 'notes', index: menuIndex, text: menuItem.notes ?? '' }) },
        ...(menuIndex < draft.exercises.length - 1
          ? [
              {
                key: 'link',
                label: isLinkedWithNext(draft.exercises, menuIndex) ? 'Unlink from next' : 'Superset with next',
                icon: isLinkedWithNext(draft.exercises, menuIndex) ? Unlink : Link2,
                onPress: () => onToggleLink(menuIndex),
              },
            ]
          : []),
        ...(menuIndex > 0 ? [{ key: 'up', label: 'Move up', icon: ArrowUp, onPress: () => setExercises((l) => moveGrouped(l, menuIndex, menuIndex - 1)) }] : []),
        ...(menuIndex < draft.exercises.length - 1
          ? [{ key: 'down', label: 'Move down', icon: ArrowDown, onPress: () => setExercises((l) => moveGrouped(l, menuIndex, menuIndex + 1)) }]
          : []),
        {
          key: 'remove',
          label: 'Remove exercise',
          icon: Trash2,
          destructive: true,
          onPress: () => {
            const removed = draft.exercises;
            setExercises((l) => removeGrouped(l, menuIndex));
            toast.show(`Removed ${menuItem.snapshot.name}.`, { actionLabel: 'Undo', onAction: () => setExercises(() => removed) });
          },
        },
      ]
    : [];

  const setTypeTarget = sheet?.kind === 'setType' ? draft.exercises[sheet.index]?.targets[sheet.setIndex] : undefined;
  const restItem = sheet?.kind === 'rest' ? draft.exercises[sheet.index] : undefined;

  return (
    <Screen
      testID="routine-builder"
      footer={
        <View style={styles.footer}>
          {existing && !dirty && existing.exercises.length > 0 ? (
            <Button label="Start" icon={Play} variant="secondary" onPress={() => void start.startRoutine(existing)} style={styles.flex} testID="start-routine" />
          ) : null}
          <Button label={existing ? 'Save routine' : 'Create routine'} loading={save.isPending} disabled={existing !== null && !dirty} onPress={() => void submit()} style={styles.flex} testID="save-routine" />
        </View>
      }
    >
      <ScreenHeader title={existing ? 'Edit routine' : 'New routine'} back />
      {formError ? <InlineAlert message={formError} /> : null}

      <TextField
        label="Name"
        value={draft.name}
        onChangeText={(name) => {
          setDraft((d) => ({ ...d, name }));
          if (nameError) setNameError(null);
        }}
        error={nameError}
        placeholder="e.g. Upper body"
        maxLength={ROUTINE_LIMITS.maxName}
        autoCapitalize="sentences"
        testID="routine-name"
      />
      <TextField
        label="Notes"
        optional
        multiline
        value={draft.notes ?? ''}
        onChangeText={(notes) => setDraft((d) => ({ ...d, notes }))}
        maxLength={ROUTINE_LIMITS.maxNotes}
        placeholder="Warm-up reminders, goals, cues"
        testID="routine-notes"
      />

      <View style={styles.group}>
        <Text variant="supportingStrong" color="textSecondary">
          Planned days
        </Text>
        <ChipGroup
          multiple
          accessibilityLabel="Planned days"
          options={weekdays.map((d) => ({ value: String(d), label: weekdayShort(d) }))}
          value={draft.scheduledWeekdays.map(String)}
          onChange={(values) => setDraft((d) => ({ ...d, scheduledWeekdays: values.map((v) => Number(v) as Weekday) }))}
          testID="routine-days"
        />
        <Text variant="meta" color="textTertiary">
          Shows this routine on Today on those days. Optional.
        </Text>
      </View>

      <View style={styles.group}>
        <View style={styles.sectionRow}>
          <Text variant="section" accessibilityRole="header">
            Exercises
          </Text>
          {draft.exercises.length > 1 ? (
            <Button
              label={reorder ? 'Done' : 'Reorder'}
              icon={reorder ? Check : ListOrdered}
              variant="ghost"
              size="compact"
              onPress={() => setReorder((v) => !v)}
              testID="toggle-reorder"
            />
          ) : null}
        </View>

        {draft.exercises.length === 0 ? (
          <EmptyState icon={Dumbbell} title="No exercises yet" message="Add the exercises you want to do, then set your target sets and reps." compact />
        ) : reorder ? (
          <>
            <Text variant="meta" color="textTertiary">
              Press and hold a handle, then drag. Moving an exercise takes it out of its superset.
            </Text>
            <ReorderableList
              items={draft.exercises}
              keyOf={(e) => e.id}
              labelOf={(e) => e.snapshot.name}
              rowHeight={COMPACT_ROW}
              onReorder={(from, to) => setExercises((l) => moveGrouped(l, from, to))}
              renderItem={(e, i, handle) => (
                <View style={[styles.compact, { height: COMPACT_ROW, backgroundColor: colors.surface, borderColor: letters[i] ? colors.progress : colors.border }]}>
                  {handle}
                  <View style={styles.flex}>
                    <Text variant="bodyStrong" numberOfLines={1}>
                      {letters[i] ? `${letters[i]} · ` : ''}
                      {e.snapshot.name}
                    </Text>
                    <Text variant="supporting" color="textSecondary" numberOfLines={1}>
                      {targetSummary(e.targets, e.snapshot.trackingType, system)}
                    </Text>
                  </View>
                </View>
              )}
              testID="reorder-exercises"
            />
          </>
        ) : (
          draft.exercises.map((e, i) => (
            <RoutineExerciseEditor
              key={e.id}
              item={e}
              index={i}
              supersetLabel={letters[i] ?? null}
              linkedWithNext={isLinkedWithNext(draft.exercises, i)}
              hasNext={i < draft.exercises.length - 1}
              system={system}
              defaultRestSeconds={profile.defaultRestSeconds}
              onChangeTargets={onChangeTargets}
              onAddSet={onAddSet}
              onOpenMenu={onOpenMenu}
              onOpenSetType={onOpenSetType}
              onOpenRest={onOpenRest}
              onOpenNotes={onOpenNotes}
              onToggleLink={onToggleLink}
            />
          ))
        )}

        {!reorder ? (
          <Button
            label="Add exercises"
            icon={Plus}
            variant="outline"
            onPress={addExercises}
            disabled={draft.exercises.length >= ROUTINE_LIMITS.maxExercises}
            testID="add-exercises"
          />
        ) : null}
      </View>

      <ActionSheet visible={sheet?.kind === 'menu'} onClose={() => setSheet(null)} title={menuItem?.snapshot.name ?? ''} actions={menuActions} testID="exercise-menu" />

      <Sheet visible={sheet?.kind === 'setType'} onClose={() => setSheet(null)} title="Set type" testID="set-type-sheet">
        {sheet?.kind === 'setType' && setTypeTarget ? (
          <View>
            {SET_TYPES.map((type: SetType, i) => (
              <View key={type}>
                {i > 0 ? <Divider /> : null}
                <ListRow
                  title={SET_TYPE_INFO[type].label}
                  subtitle={SET_TYPE_INFO[type].description}
                  right={setTypeTarget.setType === type ? <Check size={20} color={colors.accentText} /> : undefined}
                  onPress={() => {
                    const { index, setIndex } = sheet;
                    setExercises((l) => l.map((e, ei) => (ei === index ? { ...e, targets: e.targets.map((t, ti) => (ti === setIndex ? { ...t, setType: type } : t)) } : e)));
                    setSheet(null);
                  }}
                  testID={`set-type-${type}`}
                />
              </View>
            ))}
            <Divider />
            <ListRow
              title="Remove set"
              icon={Trash2}
              destructive
              onPress={() => {
                const { index, setIndex } = sheet;
                setExercises((l) => l.map((e, ei) => (ei === index ? { ...e, targets: e.targets.filter((_, ti) => ti !== setIndex) } : e)));
                setSheet(null);
              }}
              testID="remove-target"
            />
          </View>
        ) : null}
      </Sheet>

      <Sheet visible={sheet?.kind === 'rest'} onClose={() => setSheet(null)} title="Rest time" subtitle={restItem ? `After each set of ${restItem.snapshot.name}` : undefined} testID="rest-sheet">
        {sheet?.kind === 'rest' && restItem ? (
          <View>
            <ListRow
              title={`Default (${formatDuration(profile.defaultRestSeconds)})`}
              subtitle="Your rest setting from Preferences"
              right={restItem.restSeconds === null ? <Check size={20} color={colors.accentText} /> : undefined}
              onPress={() => {
                const { index } = sheet;
                setExercises((l) => l.map((e, i) => (i === index ? { ...e, restSeconds: null } : e)));
                setSheet(null);
              }}
            />
            {REST_CHOICES.map((seconds) => (
              <View key={seconds}>
                <Divider />
                <ListRow
                  title={seconds === 0 ? 'No rest timer' : formatDuration(seconds)}
                  right={restItem.restSeconds === seconds ? <Check size={20} color={colors.accentText} /> : undefined}
                  onPress={() => {
                    const { index } = sheet;
                    setExercises((l) => l.map((e, i) => (i === index ? { ...e, restSeconds: seconds } : e)));
                    setSheet(null);
                  }}
                  testID={`rest-${seconds}`}
                />
              </View>
            ))}
          </View>
        ) : null}
      </Sheet>

      <Sheet
        visible={sheet?.kind === 'notes'}
        onClose={() => setSheet(null)}
        title="Exercise note"
        footer={
          sheet?.kind === 'notes' ? (
            <Button
              label="Save note"
              fullWidth
              onPress={() => {
                const { index, text } = sheet;
                const trimmed = text.trim().slice(0, 1000);
                setExercises((l) => l.map((e, i) => (i === index ? { ...e, notes: trimmed ? trimmed : null } : e)));
                setSheet(null);
              }}
              testID="save-note"
            />
          ) : undefined
        }
      >
        {sheet?.kind === 'notes' ? (
          <TextField
            label="Note"
            hideLabel
            multiline
            autoFocus
            value={sheet.text}
            onChangeText={(text) => setSheet({ ...sheet, text })}
            maxLength={1000}
            placeholder="Seat height, grip, cues…"
            testID="exercise-note"
          />
        ) : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { flexDirection: 'row', gap: SPACING.sm },
  flex: { flex: 1 },
  group: { gap: SPACING.sm },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  compact: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, paddingRight: SPACING.md, borderRadius: RADII.card, borderWidth: StyleSheet.hairlineWidth * 2 },
});
