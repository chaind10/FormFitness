import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Ellipsis,
  Focus,
  Info,
  Link2,
  List,
  ListOrdered,
  Plus,
  SkipForward,
  StickyNote,
  Timer,
  Trash2,
  Undo2,
  Unlink,
} from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionSheet, type SheetAction } from '@/components/ui/ActionSheet';
import { Button } from '@/components/ui/Button';
import { useDialog } from '@/components/ui/Dialog';
import { Badge, Divider, EmptyState, ListRow, LoadingState } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { PressableScale } from '@/components/ui/PressableScale';
import { ReorderableList } from '@/components/ui/ReorderableList';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import { ExerciseDemoCard } from '@/features/exercises/components/ExerciseDemoCard';
import { useExercises } from '@/features/exercises/hooks';
import { findAlternatives } from '@/features/exercises/logic/library';
import { openExercisePicker } from '@/features/exercises/picker';
import { MUSCLE_LABELS, toExerciseSnapshot } from '@/features/exercises/types';
import { useProfile } from '@/features/profile/hooks';
import type { Profile } from '@/features/profile/types';
import { useActiveWorkout, useActiveWorkoutActions, useActiveWorkoutSnapshot } from '@/features/workouts/active/ActiveWorkoutProvider';
import { ActiveExerciseCard, type ActiveExerciseCallbacks } from '@/features/workouts/active/components/ActiveExerciseCard';
import { FinishSheet } from '@/features/workouts/active/components/FinishSheet';
import { RestTimerCard } from '@/features/workouts/active/components/RestTimerCard';
import { RestTimerPanel } from '@/features/workouts/active/components/RestTimerPanel';
import { SetOptionsSheet } from '@/features/workouts/active/components/SetOptionsSheet';
import { positionLabel, setKindPatch, upNextList } from '@/features/workouts/active/focus';
import { completedSetCount, elapsedSeconds, nextInSuperset, nextUpLabel, restSecondsFor, totalSetCount, upNextIndex } from '@/features/workouts/active/selectors';
import { applyProgression, completeWithSuggestion } from '@/features/workouts/active/suggestions';
import { targetLabels } from '@/features/workouts/components/RoutineExerciseEditor';
import {
  addExercise,
  addSet,
  copyPreviousPerformance,
  moveExercise,
  removeExercise,
  removeSet,
  renameSession,
  setExerciseRest,
  setExerciseSkipped,
  substituteExercise,
  toggleSupersetWithNext,
  uncompleteSet,
  updateExerciseNotes,
  updateSet,
  MAX_SESSION_NAME,
} from '@/features/workouts/logic/session';
import { isLinkedWithNext, supersetLetter } from '@/features/workouts/logic/supersets';
import type { WorkoutSession } from '@/features/workouts/types';
import { useNow } from '@/hooks/useNow';
import { haptics } from '@/services/haptics';
import { getDevicePref, setDevicePref } from '@/services/storage/device-prefs';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SIZES, SPACING } from '@/theme/tokens';
import { createId } from '@/utils/ids';
import { formatDuration } from '@/utils/units';
import { friendlyError } from '@/utils/errors';

const REST_CHOICES = [0, 30, 45, 60, 90, 120, 150, 180, 240, 300];

/**
 * "focus": one exercise at a time with the rest timer, its demo and "Up next", as in the designs.
 * "list": every exercise on one screen. The choice is remembered on this device.
 */
type WorkoutView = 'focus' | 'list';
const VIEW_PREF = 'workout.view';

export default function ActiveWorkoutScreen() {
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });
  const ready = useActiveWorkout((s) => s.ready);
  const session = useActiveWorkout((s) => s.session);
  const profile = useProfile();
  const [leaving, setLeaving] = useState(false);

  if (leaving || !ready || !profile.data) return <LoadingState />;
  if (!session) return <NoWorkout />;
  return <ActiveWorkout session={session} profile={profile.data} onLeaving={() => setLeaving(true)} />;
}

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/train');
}

function NoWorkout() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  return (
    <View style={[styles.root, { paddingTop: insets.top + SPACING.lg, backgroundColor: colors.background }]}>
      <EmptyState icon={Dumbbell} title="No workout in progress" message="Start one from the Train tab or from a routine." actionLabel="Go to Train" onAction={() => router.replace('/train')} />
    </View>
  );
}

type SheetState =
  | { kind: 'menu'; exerciseId: string }
  | { kind: 'set'; exerciseId: string; setId: string }
  | { kind: 'rest'; exerciseId: string }
  | { kind: 'notes'; exerciseId: string; text: string }
  | { kind: 'rename'; text: string }
  | { kind: 'reorder' }
  | { kind: 'finish' }
  | null;

function ActiveWorkout({ session, profile, onLeaving }: { session: WorkoutSession; profile: Profile; onLeaving: () => void }) {
  const { colors, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const actions = useActiveWorkoutActions();
  const snapshot = useActiveWorkoutSnapshot();
  const focusIndex = useActiveWorkout((s) => s.focusIndex);
  const canUndo = useActiveWorkout((s) => s.undo.length > 0);
  const resting = useActiveWorkout((s) => s.rest.timer.status !== 'idle');
  const exercises = useExercises();
  const toast = useToast();
  const dialog = useDialog();
  const [sheet, setSheet] = useState<SheetState>(null);
  const [saving, setSaving] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const positions = useRef(new Map<string, number>());
  const system = profile.unitSystem;
  const [view, setView] = useState<WorkoutView>(() => (getDevicePref(VIEW_PREF) === 'list' ? 'list' : 'focus'));
  // Focused view: whether the rest timer card at the top has been scrolled out of sight.
  const [timerHidden, setTimerHidden] = useState(false);
  const timerBottom = useRef(Number.POSITIVE_INFINITY);
  // Read by focusOn, which is memoised; kept in step by changeView.
  const viewRef = useRef(view);
  const changeView = (next: WorkoutView) => {
    haptics.selection();
    viewRef.current = next;
    setView(next);
    setTimerHidden(false);
    setDevicePref(VIEW_PREF, next);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const run = useCallback(
    (label: string | null, op: (s: WorkoutSession, nowIso: string) => WorkoutSession) => {
      const result = actions.apply(label, op);
      if (!result.ok) {
        haptics.warning();
        toast.show(result.message, { tone: 'error' });
      }
      return result.ok;
    },
    [actions, toast],
  );

  const focusOn = useCallback(
    (index: number) => {
      actions.setFocus(index);
      // The focused view swaps the exercise in place, so it starts again from the top.
      if (viewRef.current === 'focus') {
        scrollRef.current?.scrollTo({ y: 0, animated: !reduceMotion });
        return;
      }
      const current = snapshot().session;
      const id = current?.exercises[index]?.id;
      const y = id ? positions.current.get(id) : undefined;
      if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - SPACING.sm), animated: !reduceMotion });
    },
    [actions, snapshot, reduceMotion],
  );

  const callbacks = useMemo<ActiveExerciseCallbacks>(
    () => ({
      onOpenMenu: (exerciseId) => setSheet({ kind: 'menu', exerciseId }),
      onOpenSet: (exerciseId, setId) => setSheet({ kind: 'set', exerciseId, setId }),
      onOpenRest: (exerciseId) => setSheet({ kind: 'rest', exerciseId }),
      onChangeSet: (exerciseId, setId, patch) => {
        run(null, (s, now) => updateSet(s, exerciseId, setId, patch, now));
      },
      onAddSet: (exerciseId) => {
        if (run('Add set', (s, now) => addSet(s, exerciseId, { nowIso: now, createId }))) haptics.selection();
      },
      onCopyPrevious: (exerciseId, previous) => {
        if (run('Copy last time', (s, now) => copyPreviousPerformance(s, exerciseId, previous, now))) toast.show('Filled the empty sets with last time’s values.');
      },
      onUseProgression: (exerciseId, suggestion) => {
        if (run('Use suggestion', (s, now) => applyProgression(s, exerciseId, suggestion, now))) haptics.selection();
      },
      onUnskip: (exerciseId) => {
        run('Unskip exercise', (s, now) => setExerciseSkipped(s, exerciseId, false, now));
      },
      onCycleType: (exerciseId, set, next) => {
        if (run('Change set type', (s, now) => updateSet(s, exerciseId, set.id, setKindPatch(next, set), now))) haptics.selection();
      },
      onToggleSet: (exerciseId, set, suggestion) => {
        if (set.completedAt !== null) {
          if (run('Untick set', (s, now) => uncompleteSet(s, exerciseId, set.id, now))) haptics.selection();
          return;
        }
        if (!run('Tick set', (s, now) => completeWithSuggestion(s, exerciseId, set.id, suggestion, now))) return;
        haptics.impact();
        const current = snapshot().session;
        if (!current) return;
        const index = current.exercises.findIndex((e) => e.id === exerciseId);
        const exercise = current.exercises[index];
        if (!exercise) return;
        // Mid-superset: go straight to the next exercise of the round, no rest.
        const partner = nextInSuperset(current, exerciseId);
        if (partner) {
          focusOn(current.exercises.indexOf(partner));
          return;
        }
        const next = upNextIndex(current, exerciseId);
        if (next === -1) {
          toast.show('Every set is done. Finish when you’re ready.', { tone: 'success' });
          return;
        }
        if (profile.autoStartRestTimer) {
          const seconds = restSecondsFor(exercise, profile.defaultRestSeconds);
          if (seconds > 0) actions.startRest(seconds, exerciseId, current.exercises[next]?.snapshot.name ?? null);
        }
        if (next !== index) focusOn(next);
      },
    }),
    [run, actions, snapshot, focusOn, toast, profile.autoStartRestTimer, profile.defaultRestSeconds],
  );

  const undo = () => {
    const label = actions.undoLast();
    if (label) {
      haptics.selection();
      toast.show(`Undone: ${label.toLowerCase()}`);
    }
  };

  const addExercises = () =>
    openExercisePicker({
      mode: 'multiple',
      title: 'Add exercises',
      excludeIds: [],
      onPick: (picked) => {
        if (picked.length === 0) return;
        const before = snapshot().session?.exercises.length ?? 0;
        const ok = run(picked.length === 1 ? 'Add exercise' : 'Add exercises', (s, now) =>
          picked.reduce((acc, e) => addExercise(acc, toExerciseSnapshot(e), { nowIso: now, createId }), s),
        );
        if (ok) setTimeout(() => focusOn(before), 50);
      },
    });

  const substitute = (exerciseId: string) => {
    const entry = session.exercises.find((e) => e.id === exerciseId);
    if (!entry) return;
    if (entry.sets.some((s) => s.completedAt !== null)) {
      toast.show('This exercise already has ticked sets. Add a new exercise instead.', { tone: 'info' });
      return;
    }
    const all = exercises.data ?? [];
    const current = all.find((e) => e.id === entry.exerciseId);
    const suggested = current ? findAlternatives(current, all, { availableEquipment: profile.equipment, limit: 6 }).map((e) => e.id) : [];
    openExercisePicker({
      mode: 'single',
      title: `Swap ${entry.snapshot.name}`,
      confirmVerb: 'Swap',
      suggestedIds: suggested,
      excludeIds: [entry.exerciseId],
      onPick: ([picked]) => {
        if (!picked) return;
        if (run('Swap exercise', (s, now) => substituteExercise(s, exerciseId, toExerciseSnapshot(picked), { nowIso: now, createId }))) {
          toast.show(`Swapped in ${picked.name}.`);
        }
      },
    });
  };

  const removeWithConfirm = async (exerciseId: string) => {
    const entry = session.exercises.find((e) => e.id === exerciseId);
    if (!entry) return;
    const done = entry.sets.filter((s) => s.completedAt !== null).length;
    if (done > 0) {
      const ok = await dialog.confirm({
        title: `Remove ${entry.snapshot.name}?`,
        message: `${done} ticked ${done === 1 ? 'set' : 'sets'} will be removed from this workout. You can undo this.`,
        confirmLabel: 'Remove',
        destructive: true,
      });
      if (!ok) return;
    }
    if (run('Remove exercise', (s, now) => removeExercise(s, exerciseId, now))) {
      toast.show(`Removed ${entry.snapshot.name}.`, { actionLabel: 'Undo', onAction: undo });
    }
  };

  const finish = async (params: { pendingMode: 'discard' | 'complete_valid'; notes: string | null; rating: number | null }) => {
    setSaving(true);
    setFinishError(null);
    try {
      const saved = await actions.finish(params);
      haptics.success();
      onLeaving();
      setSheet(null);
      router.replace({ pathname: '/workout/[id]', params: { id: saved.id, summary: '1' } });
    } catch (e) {
      setFinishError(friendlyError(e, 'Could not save the workout. It is still on this device.'));
      setSaving(false);
    }
  };

  const discard = async () => {
    const ok = await dialog.confirm({
      title: 'Discard this workout?',
      message: 'Everything you logged in this workout will be deleted. This can’t be undone.',
      confirmLabel: 'Discard workout',
      destructive: true,
    });
    if (!ok) return;
    setSheet(null);
    onLeaving();
    await actions.discard();
    close();
  };

  const letters = useMemo(() => {
    const labels = new Map<string, string>();
    let position = 0;
    session.exercises.forEach((e, i) => {
      if (e.supersetGroup === null) {
        position = 0;
        return;
      }
      position = i > 0 && session.exercises[i - 1]!.supersetGroup === e.supersetGroup ? position + 1 : 1;
      labels.set(e.id, `${supersetLetter(e.supersetGroup)}${position}`);
    });
    return labels;
  }, [session.exercises]);

  const menuEntryIndex = sheet?.kind === 'menu' ? session.exercises.findIndex((e) => e.id === sheet.exerciseId) : -1;
  const menuEntry = session.exercises[menuEntryIndex];
  const menuActions: SheetAction[] = menuEntry
    ? [
        { key: 'info', label: 'How to do it', icon: Info, onPress: () => router.push(`/exercises/${encodeURIComponent(menuEntry.exerciseId)}`) },
        { key: 'swap', label: 'Swap exercise', icon: ArrowLeftRight, hint: 'Choose an alternative', onPress: () => substitute(menuEntry.id) },
        { key: 'rest', label: 'Rest time', icon: Timer, onPress: () => setSheet({ kind: 'rest', exerciseId: menuEntry.id }) },
        { key: 'notes', label: menuEntry.notes ? 'Edit note' : 'Add note', icon: StickyNote, onPress: () => setSheet({ kind: 'notes', exerciseId: menuEntry.id, text: menuEntry.notes ?? '' }) },
        ...(menuEntryIndex < session.exercises.length - 1
          ? [
              {
                key: 'link',
                label: isLinkedWithNext(session.exercises, menuEntryIndex) ? 'Unlink from next' : 'Superset with next',
                icon: isLinkedWithNext(session.exercises, menuEntryIndex) ? Unlink : Link2,
                onPress: () => run('Change superset', (s, now) => toggleSupersetWithNext(s, menuEntry.id, now)),
              },
            ]
          : []),
        ...(menuEntryIndex > 0
          ? [{ key: 'up', label: 'Move up', icon: ArrowUp, onPress: () => run('Move exercise', (s, now) => moveExercise(s, menuEntryIndex, menuEntryIndex - 1, now)) }]
          : []),
        ...(menuEntryIndex < session.exercises.length - 1
          ? [{ key: 'down', label: 'Move down', icon: ArrowDown, onPress: () => run('Move exercise', (s, now) => moveExercise(s, menuEntryIndex, menuEntryIndex + 1, now)) }]
          : []),
        {
          key: 'skip',
          label: 'Skip exercise',
          icon: SkipForward,
          hint: 'Unticked sets won’t be saved',
          onPress: () => {
            if (run('Skip exercise', (s, now) => setExerciseSkipped(s, menuEntry.id, true, now))) {
              const current = snapshot().session;
              const next = current ? upNextIndex(current, menuEntry.id) : -1;
              if (next >= 0) focusOn(next);
            }
          },
        },
        { key: 'remove', label: 'Remove exercise', icon: Trash2, destructive: true, onPress: () => void removeWithConfirm(menuEntry.id) },
      ]
    : [];

  const setSheetEntry = sheet?.kind === 'set' ? session.exercises.find((e) => e.id === sheet.exerciseId) : undefined;
  const setSheetSet = sheet?.kind === 'set' ? setSheetEntry?.sets.find((s) => s.id === sheet.setId) : undefined;
  const setSheetLabel = setSheetEntry && setSheetSet ? (targetLabels(setSheetEntry.sets)[setSheetEntry.sets.indexOf(setSheetSet)] ?? '') : '';
  const restEntry = sheet?.kind === 'rest' ? session.exercises.find((e) => e.id === sheet.exerciseId) : undefined;
  const done = completedSetCount(session);
  const total = totalSetCount(session);

  const count = session.exercises.length;
  const index = count === 0 ? 0 : Math.min(Math.max(focusIndex, 0), count - 1);
  const current = session.exercises[index] ?? null;
  const catalogEntry = current ? (exercises.data?.find((e) => e.id === current.exerciseId) ?? null) : null;
  const upNext = view === 'focus' ? upNextList(session, index) : [];
  const muscles = current ? [...current.snapshot.primaryMuscles, ...current.snapshot.secondaryMuscles].slice(0, 4).map((m) => MUSCLE_LABELS[m]) : [];

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + SPACING.xs }, view === 'list' ? { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth } : null]}>
      <IconButton icon={ChevronLeft} accessibilityLabel="Minimize workout" accessibilityHint="The workout keeps running" onPress={close} iconSize={26} testID="minimize-workout" />
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${session.name}. Rename`}
        onPress={() => setSheet({ kind: 'rename', text: session.name })}
        style={styles.title}
        pressedScale={1}
      >
        <Text variant="cardTitle" numberOfLines={1}>
          {session.name}
        </Text>
        <Elapsed startedAt={session.startedAt} done={done} total={total} />
      </PressableScale>
      <IconButton icon={Undo2} accessibilityLabel="Undo last change" disabled={!canUndo} onPress={undo} testID="undo" />
      <IconButton
        icon={view === 'focus' ? List : Focus}
        accessibilityLabel={view === 'focus' ? 'Show all exercises' : 'Show one exercise at a time'}
        onPress={() => changeView(view === 'focus' ? 'list' : 'focus')}
        testID="toggle-workout-view"
      />
      {view === 'focus' && count > 0 ? (
        <Text variant="supportingStrong" color="accentText" tabular style={styles.position} accessibilityLabel={`Exercise ${index + 1} of ${count}`} testID="exercise-position">
          {positionLabel(index, count)}
        </Text>
      ) : null}
    </View>
  );

  const workoutActions = (
    <>
      <Button label="Add exercises" icon={Plus} variant="outline" onPress={addExercises} style={styles.center} testID="add-exercise" />
      {count > 1 ? <Button label="Reorder exercises" icon={ListOrdered} variant="ghost" size="compact" onPress={() => setSheet({ kind: 'reorder' })} style={styles.center} /> : null}
      <Button label="Discard workout" icon={Trash2} variant="ghost" size="compact" onPress={() => void discard()} style={styles.center} testID="discard-inline" />
    </>
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]} testID="active-workout">
      {header}

      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scrollRef}
          style={styles.root}
          contentContainerStyle={[styles.content, { paddingBottom: SPACING.xxl }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          scrollEventThrottle={32}
          onScroll={(e) => {
            const hidden = e.nativeEvent.contentOffset.y > timerBottom.current;
            if (hidden !== timerHidden) setTimerHidden(hidden);
          }}
        >
          {count === 0 ? (
            <EmptyState icon={Dumbbell} title="Add your first exercise" message="Pick from the library, then log your sets as you go." compact />
          ) : view === 'focus' && current ? (
            <>
              <View
                onLayout={(e) => {
                  // Hidden once most of the card is above the top edge.
                  timerBottom.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height * 0.6;
                }}
              >
                <RestTimerCard exercise={current} defaultRestSeconds={profile.defaultRestSeconds} nextName={nextUpLabel(session, current.id)} />
              </View>
              <View style={styles.exerciseHead}>
                <View style={styles.flex}>
                  {letters.get(current.id) ? <Badge label={`Superset ${letters.get(current.id)}`} tone="progress" style={styles.badge} /> : null}
                  <Text variant="title" numberOfLines={3} testID="focused-exercise-name">
                    {current.snapshot.name}
                  </Text>
                  {muscles.length > 0 ? (
                    <Text variant="supportingStrong" color="accentText" numberOfLines={2}>
                      {muscles.join(' · ')}
                    </Text>
                  ) : null}
                </View>
                {count > 1 ? (
                  <>
                    <IconButton icon={ChevronLeft} accessibilityLabel="Previous exercise" disabled={index === 0} onPress={() => focusOn(index - 1)} testID="prev-exercise" />
                    <IconButton icon={ChevronRight} accessibilityLabel="Next exercise" disabled={index === count - 1} onPress={() => focusOn(index + 1)} testID="next-exercise" />
                  </>
                ) : null}
                <IconButton icon={Ellipsis} accessibilityLabel={`Options for ${current.snapshot.name}`} onPress={() => setSheet({ kind: 'menu', exerciseId: current.id })} testID={`exercise-options-${current.id}`} />
              </View>
              {catalogEntry && !current.skipped ? <ExerciseDemoCard key={catalogEntry.id} exercise={catalogEntry} compact /> : null}
              <ActiveExerciseCard
                layout="focus"
                exercise={current}
                focused
                supersetLabel={letters.get(current.id) ?? null}
                system={system}
                defaultRestSeconds={profile.defaultRestSeconds}
                {...callbacks}
              />
              {upNext.length > 0 ? (
                <View style={styles.upNext} testID="up-next">
                  <View style={styles.upNextHead}>
                    <Text variant="section">Up next</Text>
                    <Text variant="supporting" color="textSecondary">
                      {upNext.length} {upNext.length === 1 ? 'exercise' : 'exercises'} remaining
                    </Text>
                  </View>
                  {upNext.map((item) => (
                    <PressableScale
                      key={item.exercise.id}
                      accessibilityRole="button"
                      accessibilityLabel={`${item.exercise.snapshot.name}, ${item.setsLeft} ${item.setsLeft === 1 ? 'set' : 'sets'} left. Go to this exercise`}
                      onPress={() => focusOn(item.index)}
                      style={[styles.upNextRow, { backgroundColor: colors.surface }]}
                      testID={`up-next-${item.exercise.id}`}
                    >
                      <Text variant="body" numberOfLines={1} style={styles.flex}>
                        {letters.get(item.exercise.id) ? `${letters.get(item.exercise.id)} · ` : ''}
                        {item.exercise.snapshot.name}
                      </Text>
                      <Text variant="supporting" color="textSecondary" tabular>
                        {item.setsLeft} {item.setsLeft === 1 ? 'set' : 'sets'}
                      </Text>
                      <ChevronRight size={16} color={colors.textTertiary} />
                    </PressableScale>
                  ))}
                </View>
              ) : null}
            </>
          ) : (
            session.exercises.map((e, i) => (
              <View key={e.id} onLayout={(ev) => positions.current.set(e.id, ev.nativeEvent.layout.y)}>
                <ActiveExerciseCard
                  exercise={e}
                  focused={i === focusIndex && session.exercises.length > 1}
                  supersetLabel={letters.get(e.id) ?? null}
                  system={system}
                  defaultRestSeconds={profile.defaultRestSeconds}
                  {...callbacks}
                />
              </View>
            ))
          )}
          {workoutActions}
        </ScrollView>
        <View style={[styles.dock, { paddingBottom: insets.bottom + SPACING.xs }]}>
          {/* The list view shows the rest countdown here while resting; the focused view has it at the top. */}
          {resting && view === 'list' ? (
            <RestTimerPanel />
          ) : resting && timerHidden && count > 0 ? (
            <RestTimerPanel compact />
          ) : (
            <Button label="Finish workout" fullWidth onPress={() => setSheet({ kind: 'finish' })} testID="finish-workout" />
          )}
        </View>
      </KeyboardAvoidingView>

      <ActionSheet visible={sheet?.kind === 'menu'} onClose={() => setSheet(null)} title={menuEntry?.snapshot.name ?? ''} actions={menuActions} testID="active-exercise-menu" />

      <SetOptionsSheet
        visible={sheet?.kind === 'set'}
        onClose={() => setSheet(null)}
        exercise={setSheetEntry ?? null}
        set={setSheetSet ?? null}
        label={setSheetLabel}
        system={system}
        onPatch={(patch) => {
          if (sheet?.kind === 'set') run(null, (s, now) => updateSet(s, sheet.exerciseId, sheet.setId, patch, now));
        }}
        onSetType={(setType) => {
          if (sheet?.kind === 'set') run('Change set type', (s, now) => updateSet(s, sheet.exerciseId, sheet.setId, { setType, dropSegments: setType === 'drop' ? (setSheetSet?.dropSegments ?? []) : [] }, now));
        }}
        onRemove={() => {
          if (sheet?.kind !== 'set') return;
          const { exerciseId, setId } = sheet;
          setSheet(null);
          if (run('Remove set', (s, now) => removeSet(s, exerciseId, setId, now))) toast.show('Set removed.', { actionLabel: 'Undo', onAction: undo });
        }}
      />

      <Sheet visible={sheet?.kind === 'rest'} onClose={() => setSheet(null)} title="Rest time" subtitle={restEntry?.snapshot.name} testID="active-rest-sheet">
        {sheet?.kind === 'rest' && restEntry ? (
          <View>
            <ListRow
              title={`Default (${formatDuration(profile.defaultRestSeconds)})`}
              right={restEntry.restSeconds === null ? <Check size={20} color={colors.accentText} /> : undefined}
              onPress={() => {
                run('Change rest', (s, now) => setExerciseRest(s, restEntry.id, null, now));
                setSheet(null);
              }}
            />
            {REST_CHOICES.map((seconds) => (
              <View key={seconds}>
                <Divider />
                <ListRow
                  title={seconds === 0 ? 'No rest timer' : formatDuration(seconds)}
                  right={restEntry.restSeconds === seconds ? <Check size={20} color={colors.accentText} /> : undefined}
                  onPress={() => {
                    run('Change rest', (s, now) => setExerciseRest(s, restEntry.id, seconds, now));
                    setSheet(null);
                  }}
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
                run('Edit note', (s, now) => updateExerciseNotes(s, sheet.exerciseId, sheet.text, now));
                setSheet(null);
              }}
            />
          ) : undefined
        }
      >
        {sheet?.kind === 'notes' ? (
          <TextField label="Note" hideLabel multiline autoFocus value={sheet.text} onChangeText={(text) => setSheet({ ...sheet, text })} maxLength={1000} placeholder="Seat height, grip, how it felt…" />
        ) : null}
      </Sheet>

      <Sheet
        visible={sheet?.kind === 'rename'}
        onClose={() => setSheet(null)}
        title="Workout name"
        footer={
          sheet?.kind === 'rename' ? (
            <Button
              label="Save"
              fullWidth
              disabled={!sheet.text.trim()}
              onPress={() => {
                if (run('Rename workout', (s, now) => renameSession(s, sheet.text, now))) setSheet(null);
              }}
              testID="save-name"
            />
          ) : undefined
        }
      >
        {sheet?.kind === 'rename' ? (
          <TextField label="Name" hideLabel autoFocus value={sheet.text} onChangeText={(text) => setSheet({ kind: 'rename', text })} maxLength={MAX_SESSION_NAME} testID="workout-name" />
        ) : null}
      </Sheet>

      <Sheet visible={sheet?.kind === 'reorder'} onClose={() => setSheet(null)} title="Reorder exercises" subtitle="Press and hold a handle, then drag." scroll={false}>
        <ReorderableList
          items={session.exercises}
          keyOf={(e) => e.id}
          labelOf={(e) => e.snapshot.name}
          rowHeight={56}
          onReorder={(from, to) => run('Move exercise', (s, now) => moveExercise(s, from, to, now))}
          renderItem={(e, _i, handle) => (
            <View style={[styles.reorderRow, { backgroundColor: colors.elevated }]}>
              {handle}
              <Text variant="bodyStrong" numberOfLines={1} style={styles.flex}>
                {letters.get(e.id) ? `${letters.get(e.id)} · ` : ''}
                {e.snapshot.name}
              </Text>
            </View>
          )}
        />
      </Sheet>

      {sheet?.kind === 'finish' ? (
        <FinishSheet
          visible
          onClose={() => (saving ? undefined : setSheet(null))}
          session={session}
          system={system}
          saving={saving}
          error={finishError}
          onFinish={(p) => void finish(p)}
          onDiscard={() => void discard()}
        />
      ) : null}
    </View>
  );
}

function Elapsed({ startedAt, done, total }: { startedAt: string; done: number; total: number }) {
  const now = useNow(1000);
  return (
    <Text variant="meta" color="textSecondary" tabular>
      {formatDuration(elapsedSeconds({ startedAt }, now))} · {done}/{total} sets
    </Text>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xxs,
    paddingHorizontal: SPACING.sm,
    paddingBottom: SPACING.xs,
  },
  position: { paddingHorizontal: SPACING.xs, minWidth: 64, textAlign: 'right' },
  exerciseHead: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.xxs, marginRight: -SPACING.xs },
  badge: { alignSelf: 'flex-start', marginBottom: SPACING.xxs },
  upNext: { gap: SPACING.xs },
  upNextHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: SPACING.sm, marginBottom: SPACING.xxs },
  upNextRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: SIZES.touch, borderRadius: RADII.md, paddingHorizontal: SPACING.md },
  title: { flex: 1, paddingHorizontal: SPACING.xxs, minHeight: 44, justifyContent: 'center' },
  content: { padding: SPACING.md, gap: SPACING.md },
  center: { alignSelf: 'center' },
  dock: { paddingHorizontal: SPACING.md },
  reorderRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, borderRadius: RADII.md, paddingRight: SPACING.md },
});
