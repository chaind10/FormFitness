import { router, useLocalSearchParams } from 'expo-router';
import { CircleCheck, Copy, Pencil, SearchX, Trash2, Trophy } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChipGroup } from '@/components/ui/Chip';
import { useDialog } from '@/components/ui/Dialog';
import { Badge, Divider, EmptyState, ErrorState, LoadingState, Section, StatTile } from '@/components/ui/display';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import { MUSCLE_GROUP_LABELS, type MuscleGroup } from '@/features/exercises/types';
import { useProfile } from '@/features/profile/hooks';
import type { Profile } from '@/features/profile/types';
import { groupMuscleSets, sessionDayKey } from '@/features/progress/logic/progress';
import { describeSet, formatRecordValue, formatVolumeKg } from '@/features/workouts/format';
import { useRemoveSession, useSaveRoutine, useSession, useSessionsBefore, useUpdateSessionDetails } from '@/features/workouts/hooks';
import { detectPersonalRecords, RECORD_LABELS, summarizeSession } from '@/features/workouts/logic/performance';
import { bestsByExercise } from '@/features/workouts/logic/records';
import { routineDraftFromSession } from '@/features/workouts/logic/routine-draft';
import { supersetLetter } from '@/features/workouts/logic/supersets';
import { SET_TYPE_INFO, type WorkoutSession } from '@/features/workouts/types';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';
import { formatDayLong } from '@/utils/dates';
import { createId } from '@/utils/ids';
import { formatDistance, formatDurationWords } from '@/utils/units';
import { friendlyError } from '@/utils/errors';

const FEELINGS = ['Rough', 'Hard', 'OK', 'Good', 'Great'] as const;

export default function WorkoutDetailScreen() {
  const { id, summary } = useLocalSearchParams<{ id: string; summary?: string }>();
  const sessionId = typeof id === 'string' ? id.slice(0, 64) : undefined;
  const session = useSession(sessionId);
  const profile = useProfile();
  if (session.isError || profile.isError) return <ErrorState onRetry={() => void Promise.all([session.refetch(), profile.refetch()])} />;
  if (session.isPending || !profile.data) return <LoadingState />;
  if (!session.data || session.data.status !== 'completed') {
    return (
      <Screen>
        <ScreenHeader title="Workout" back />
        <EmptyState icon={SearchX} title="Workout not found" message="It may have been deleted on another device." actionLabel="Back to Train" onAction={() => router.replace('/train')} />
      </Screen>
    );
  }
  return <WorkoutDetail session={session.data} profile={profile.data} justFinished={summary === '1'} />;
}

function WorkoutDetail({ session, profile, justFinished }: { session: WorkoutSession; profile: Profile; justFinished: boolean }) {
  const { colors } = useTheme();
  const system = profile.unitSystem;
  const exerciseIds = useMemo(() => session.exercises.map((e) => e.exerciseId), [session.exercises]);
  const before = useSessionsBefore(session.startedAt, exerciseIds);
  const update = useUpdateSessionDetails();
  const remove = useRemoveSession();
  const saveRoutine = useSaveRoutine();
  const dialog = useDialog();
  const toast = useToast();
  const [editing, setEditing] = useState<{ name: string; notes: string; rating: number | null } | null>(null);

  const summary = useMemo(() => summarizeSession(session), [session]);
  const records = useMemo(() => (before.data ? detectPersonalRecords(session, bestsByExercise(before.data, session.id)) : []), [before.data, session]);
  const groups = useMemo(() => {
    const g = groupMuscleSets(summary.muscleSets);
    return (Object.keys(g) as MuscleGroup[]).filter((k) => g[k] > 0).sort((a, b) => g[b] - g[a]).map((k) => ({ key: k, sets: g[k] }));
  }, [summary.muscleSets]);
  const firstTimers = before.data ? session.exercises.filter((e) => !e.skipped && !before.data.some((s) => s.exercises.some((x) => x.exerciseId === e.exerciseId))) : [];

  const started = new Date(session.startedAt);
  const timeText = started.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  const done = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/train');
  };

  const saveDetails = async () => {
    if (!editing) return;
    const name = editing.name.replace(/\s+/g, ' ').trim();
    if (!name) {
      toast.show('Give the workout a name.', { tone: 'error' });
      return;
    }
    try {
      await update.mutateAsync({ id: session.id, patch: { name: name.slice(0, 80), notes: editing.notes.trim() ? editing.notes.trim().slice(0, 2000) : null, rating: editing.rating } });
      setEditing(null);
      toast.show('Workout updated.', { tone: 'success' });
    } catch (e) {
      toast.show(friendlyError(e, 'Could not update the workout.'), { tone: 'error' });
    }
  };

  const deleteWorkout = async () => {
    const ok = await dialog.confirm({
      title: 'Delete this workout?',
      message: 'It will be removed from your history and progress on all your devices.',
      confirmLabel: 'Delete workout',
      destructive: true,
    });
    if (!ok) return;
    try {
      await remove.mutateAsync(session.id);
      toast.show('Workout deleted.');
      done();
    } catch {
      toast.show('Could not delete the workout.', { tone: 'error' });
    }
  };

  const asRoutine = async () => {
    try {
      const routine = await saveRoutine.mutateAsync({ draft: routineDraftFromSession(session, createId) });
      toast.show(`Saved "${routine.name}" as a routine.`, { tone: 'success' });
      router.push(`/routine/${routine.id}`);
    } catch (e) {
      toast.show(friendlyError(e, 'Could not create the routine.'), { tone: 'error' });
    }
  };

  return (
    <Screen
      testID="workout-detail"
      footer={justFinished ? <Button label="Done" fullWidth onPress={done} testID="summary-done" /> : undefined}
    >
      <ScreenHeader title={session.name} subtitle={`${formatDayLong(sessionDayKey(session))} · ${timeText}`} back={!justFinished} />

      {justFinished ? (
        <Card style={[styles.hero, { backgroundColor: colors.accentMuted }]} testID="summary-hero">
          <CircleCheck size={28} color={colors.accentText} />
          <View style={styles.flex}>
            <Text variant="cardTitle">Workout saved</Text>
            <Text variant="supporting" color="textSecondary">
              {records.length > 0
                ? `You set ${records.length} new ${records.length === 1 ? 'record' : 'records'}. Nice work.`
                : 'Every session counts. Nice work showing up.'}
            </Text>
          </View>
        </Card>
      ) : null}

      <View style={styles.tiles}>
        <StatTile label="Time" value={formatDurationWords(summary.durationSeconds)} style={styles.tile} />
        <StatTile label="Sets" value={String(summary.workingSets)} caption={summary.completedSets > summary.workingSets ? `+${summary.completedSets - summary.workingSets} warm-up` : undefined} style={styles.tile} />
        {summary.volumeKg > 0 ? <StatTile label="Volume" value={formatVolumeKg(summary.volumeKg, system)} tone="progress" style={styles.tile} /> : null}
        {summary.cardioDistanceM > 0 ? <StatTile label="Distance" value={formatDistance(summary.cardioDistanceM, system)} tone="hydration" style={styles.tile} /> : null}
        {session.rating ? <StatTile label="Felt" value={FEELINGS[session.rating - 1] ?? '—'} style={styles.tile} /> : null}
      </View>

      {records.length > 0 ? (
        <Section title="New records">
          <Card padded={false} testID="summary-records">
            {records.map((r, i) => (
              <View key={`${r.exerciseId}-${r.kind}`}>
                {i > 0 ? <Divider inset={SPACING.md} /> : null}
                <View style={styles.recordRow}>
                  <View style={[styles.trophy, { backgroundColor: colors.motivationMuted }]}>
                    <Trophy size={18} color={colors.motivationText} />
                  </View>
                  <View style={styles.flex}>
                    <Text variant="bodyStrong">{r.exerciseName}</Text>
                    <Text variant="supporting" color="textSecondary">
                      {RECORD_LABELS[r.kind]}: {formatRecordValue(r.kind, r.value, system)}
                      {r.previous !== null ? ` (was ${formatRecordValue(r.kind, r.previous, system)})` : ''}
                    </Text>
                  </View>
                </View>
              </View>
            ))}
          </Card>
        </Section>
      ) : null}
      {justFinished && firstTimers.length > 0 ? (
        <Text variant="supporting" color="textSecondary">
          First time logging {firstTimers.map((e) => e.snapshot.name).slice(0, 3).join(', ')}
          {firstTimers.length > 3 ? ` and ${firstTimers.length - 3} more` : ''}. That’s your starting point to beat.
        </Text>
      ) : null}

      {groups.length > 0 ? (
        <Section title="Muscles worked">
          <View style={styles.badges}>
            {groups.map((g) => (
              <Badge key={g.key} label={`${MUSCLE_GROUP_LABELS[g.key]} · ${Math.round(g.sets * 10) / 10} sets`} tone="progress" />
            ))}
          </View>
        </Section>
      ) : null}

      <Section title="Exercises">
        <View style={styles.list}>
          {session.exercises.map((e) => {
            const sets = e.sets.filter((s) => s.completedAt !== null);
            let n = 0;
            return (
              <Card key={e.id} style={styles.exercise}>
                <View style={styles.exerciseHeader}>
                  {e.supersetGroup !== null ? <Badge label={supersetLetter(e.supersetGroup)} tone="progress" /> : null}
                  <Text variant="cardTitle" style={styles.flex} onPress={() => router.push(`/exercises/${encodeURIComponent(e.exerciseId)}`)} accessibilityRole="link">
                    {e.snapshot.name}
                  </Text>
                  {e.skipped ? <Badge label="Skipped" /> : null}
                </View>
                {e.substitutedFromExerciseId ? (
                  <Text variant="meta" color="textTertiary">
                    Swapped in for another exercise
                  </Text>
                ) : null}
                {sets.map((s) => {
                  const label = s.setType === 'warmup' ? 'W' : String((n += 1));
                  return (
                    <View key={s.id} style={styles.setLine}>
                      <Text variant="supportingStrong" color={s.setType === 'warmup' ? 'motivationText' : 'textSecondary'} tabular style={styles.setLabel}>
                        {label}
                      </Text>
                      <Text variant="body" tabular style={styles.flex}>
                        {describeSet(s, e.snapshot.trackingType, system)}
                        {s.setType !== 'working' && s.setType !== 'warmup' ? ` · ${SET_TYPE_INFO[s.setType].label}` : ''}
                      </Text>
                    </View>
                  );
                })}
                {e.notes ? (
                  <Text variant="supporting" color="textSecondary">
                    {e.notes}
                  </Text>
                ) : null}
              </Card>
            );
          })}
        </View>
      </Section>

      {session.notes ? (
        <Section title="Notes">
          <Text variant="body">{session.notes}</Text>
        </Section>
      ) : null}

      <View style={styles.actions}>
        <Button label="Save as routine" icon={Copy} variant="secondary" loading={saveRoutine.isPending} onPress={() => void asRoutine()} testID="save-as-routine" />
        <Button
          label="Edit details"
          icon={Pencil}
          variant="outline"
          onPress={() => setEditing({ name: session.name, notes: session.notes ?? '', rating: session.rating })}
          testID="edit-workout"
        />
        <Button label="Delete workout" icon={Trash2} variant="ghost" onPress={() => void deleteWorkout()} testID="delete-workout" />
      </View>

      <Sheet
        visible={editing !== null}
        onClose={() => setEditing(null)}
        title="Edit workout"
        footer={<Button label="Save" fullWidth loading={update.isPending} onPress={() => void saveDetails()} testID="save-workout-details" />}
      >
        {editing ? (
          <View style={styles.form}>
            <TextField label="Name" value={editing.name} onChangeText={(name) => setEditing({ ...editing, name })} maxLength={80} />
            <View style={styles.group}>
              <Text variant="supportingStrong" color="textSecondary">
                How did it feel?
              </Text>
              <ChipGroup
                accessibilityLabel="How did it feel"
                options={FEELINGS.map((label, i) => ({ value: String(i + 1), label }))}
                value={editing.rating !== null ? String(editing.rating) : null}
                onChange={(v) => setEditing({ ...editing, rating: editing.rating === Number(v) ? null : Number(v) })}
              />
            </View>
            <TextField label="Notes" optional multiline value={editing.notes} onChangeText={(notes) => setEditing({ ...editing, notes })} maxLength={2000} />
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  tile: { flexBasis: '30%', flexGrow: 1, minWidth: 140 },
  recordRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, padding: SPACING.md },
  trophy: { width: 36, height: 36, borderRadius: RADII.md, alignItems: 'center', justifyContent: 'center' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  list: { gap: SPACING.sm },
  exercise: { gap: SPACING.xs },
  exerciseHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  setLine: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'baseline' },
  setLabel: { width: 20, textAlign: 'center' },
  actions: { gap: SPACING.xs },
  form: { gap: SPACING.md },
  group: { gap: SPACING.xs },
});
