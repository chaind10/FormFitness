import { router } from 'expo-router';
import { Archive, ArchiveRestore, Copy, Dumbbell, History, LayoutTemplate, Pencil, Play, Plus, Trash2 } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ActionSheet, type SheetAction } from '@/components/ui/ActionSheet';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useDialog } from '@/components/ui/Dialog';
import { Divider, EmptyState, ErrorState, ListRow, Skeleton } from '@/components/ui/display';
import { ReorderableList } from '@/components/ui/ReorderableList';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { TabHeader } from '@/features/app-shell/TabHeader';
import { dayStartIso, routineForToday } from '@/features/dashboard/useDashboardData';
import { useProfile } from '@/features/profile/hooks';
import { sessionDayKey } from '@/features/progress/logic/progress';
import { useStartWorkout } from '@/features/workouts/active/useStartWorkout';
import { ProgramCard } from '@/features/workouts/components/ProgramCard';
import { ProgramsSheet } from '@/features/workouts/components/ProgramsSheet';
import { ROUTINE_ROW_HEIGHT, RoutineCard, routineStats } from '@/features/workouts/components/RoutineCard';
import { TemplatesSheet } from '@/features/workouts/components/TemplatesSheet';
import {
  useArchiveRoutine,
  useDuplicateRoutine,
  useRemoveRoutine,
  useReorderRoutines,
  useRoutines,
  useSessions,
} from '@/features/workouts/hooks';
import { currentPlan, doneToday, nextPlanned } from '@/features/workouts/programs';
import type { Routine } from '@/features/workouts/types';
import { useData } from '@/services/data/DataProvider';
import { SPACING } from '@/theme/tokens';
import { toDayKey } from '@/utils/dates';

export default function TrainScreen() {
  const profile = useProfile();
  const routines = useRoutines();
  const all = useRoutines({ includeArchived: true });
  const [today, setToday] = useState(toDayKey());
  const todaysSessions = useSessions({ from: dayStartIso(today) });
  const start = useStartWorkout();
  const reorder = useReorderRoutines();
  const duplicate = useDuplicateRoutine();
  const archive = useArchiveRoutine();
  const remove = useRemoveRoutine();
  const dialog = useDialog();
  const toast = useToast();
  const { syncNow } = useData();
  const [menuFor, setMenuFor] = useState<Routine | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [programsOpen, setProgramsOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // Optimistic order while a drag is being saved; ignored once the saved list changes.
  const [pendingOrder, setPendingOrder] = useState<{ base: string; ids: string[] } | null>(null);

  const weekStartsOn = profile.data?.weekStartsOn ?? 1;
  const list = useMemo(() => routines.data ?? [], [routines.data]);
  const signature = list.map((r) => r.id).join('|');
  const ordered = useMemo(() => {
    if (!pendingOrder || pendingOrder.base !== signature) return list;
    const byId = new Map(list.map((r) => [r.id, r]));
    return pendingOrder.ids.map((id) => byId.get(id)).filter((r): r is Routine => Boolean(r));
  }, [list, pendingOrder, signature]);
  const archived = (all.data ?? []).filter((r) => r.archivedAt !== null);

  const sessionsToday = (todaysSessions.data ?? []).filter((s) => sessionDayKey(s) === today);
  const plan = currentPlan(list, weekStartsOn);
  const todaysRoutine = routineForToday(list, sessionsToday, today);
  const finishedToday = plan ? plan.routines.some((r) => doneToday(r, sessionsToday)) : false;

  const refresh = async () => {
    setRefreshing(true);
    setToday(toDayKey());
    try {
      await syncNow();
      await Promise.all([routines.refetch(), all.refetch(), todaysSessions.refetch()]);
    } finally {
      setRefreshing(false);
    }
  };

  const onReorder = (from: number, to: number) => {
    const ids = ordered.map((r) => r.id);
    const [moved] = ids.splice(from, 1);
    if (!moved) return;
    ids.splice(to, 0, moved);
    setPendingOrder({ base: signature, ids });
    reorder.mutate(ids, {
      onError: () => {
        setPendingOrder(null);
        toast.show('Could not save the new order.', { tone: 'error' });
      },
    });
  };

  const confirmDelete = async (routine: Routine) => {
    const ok = await dialog.confirm({
      title: `Delete "${routine.name}"?`,
      message: 'Workouts you already did with it stay in your history.',
      confirmLabel: 'Delete routine',
      destructive: true,
    });
    if (!ok) return;
    try {
      await remove.mutateAsync(routine.id);
      toast.show('Routine deleted.');
    } catch {
      toast.show('Could not delete the routine.', { tone: 'error' });
    }
  };

  const setArchived = async (routine: Routine, value: boolean) => {
    try {
      await archive.mutateAsync({ id: routine.id, archived: value });
      toast.show(value ? `Archived "${routine.name}".` : `Restored "${routine.name}".`, {
        actionLabel: 'Undo',
        onAction: () => archive.mutate({ id: routine.id, archived: !value }),
      });
    } catch {
      toast.show('Could not update the routine.', { tone: 'error' });
    }
  };

  const menuActions = (routine: Routine): SheetAction[] =>
    routine.archivedAt
      ? [
          { key: 'restore', label: 'Restore', icon: ArchiveRestore, onPress: () => void setArchived(routine, false) },
          { key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onPress: () => void confirmDelete(routine) },
        ]
      : [
          {
            key: 'start',
            label: 'Start workout',
            icon: Play,
            disabled: routine.exercises.length === 0,
            hint: routine.exercises.length === 0 ? 'Add an exercise first' : undefined,
            onPress: () => void start.startRoutine(routine),
          },
          { key: 'edit', label: 'Edit', icon: Pencil, onPress: () => router.push(`/routine/${routine.id}`) },
          {
            key: 'duplicate',
            label: 'Duplicate',
            icon: Copy,
            onPress: () =>
              duplicate.mutate(routine.id, {
                onSuccess: (copy) => toast.show(`Created "${copy.name}".`, { tone: 'success' }),
                onError: () => toast.show('Could not duplicate the routine.', { tone: 'error' }),
              }),
          },
          { key: 'archive', label: 'Archive', icon: Archive, hint: 'Hides it without deleting', onPress: () => void setArchived(routine, true) },
          { key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onPress: () => void confirmDelete(routine) },
        ];

  return (
    <Screen insetBottom={false} tabRoot refreshing={refreshing} onRefresh={() => void refresh()} contentStyle={styles.content} testID="train-screen">
      <TabHeader title="Train." subtitle="Your routines, your pace." />

      {routines.isPending ? (
        <Skeleton height={168} radius={16} />
      ) : (
        <ProgramCard
          plan={plan}
          todaysRoutine={todaysRoutine}
          doneToday={finishedToday}
          next={nextPlanned(list, today)}
          today={today}
          experienceLevel={profile.data?.experienceLevel ?? null}
          onChoose={() => setProgramsOpen(true)}
        />
      )}

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text variant="section" style={styles.flex}>
            My routines
          </Text>
          <Button label="New routine" icon={Plus} variant="ghost" size="compact" onPress={() => router.push('/routine/new')} style={styles.headerAction} testID="new-routine" />
        </View>

        {routines.isError ? (
          <ErrorState message="Your routines could not be loaded." onRetry={() => void routines.refetch()} />
        ) : routines.isPending ? (
          <View style={styles.section}>
            <Skeleton height={ROUTINE_ROW_HEIGHT} radius={16} />
            <Skeleton height={ROUTINE_ROW_HEIGHT} radius={16} />
          </View>
        ) : ordered.length === 0 ? (
          <Card>
            <EmptyState
              icon={Dumbbell}
              title="No routines yet"
              message="Choose a program above, start from a template, or build your own."
              actionLabel="Browse templates"
              onAction={() => setTemplatesOpen(true)}
              compact
              testID="routines-empty"
            />
          </Card>
        ) : (
          <>
            <ReorderableList
              items={ordered}
              keyOf={(r) => r.id}
              labelOf={(r) => r.name}
              rowHeight={ROUTINE_ROW_HEIGHT}
              onReorder={onReorder}
              renderItem={(routine, _index, handle) => (
                <RoutineCard
                  routine={routine}
                  weekStartsOn={weekStartsOn}
                  handle={ordered.length > 1 ? handle : <View style={styles.noHandle} />}
                  onOpen={() => router.push(`/routine/${routine.id}`)}
                  onMore={() => setMenuFor(routine)}
                />
              )}
              testID="routine-list"
            />
            {ordered.length > 1 ? (
              <Text variant="meta" color="textTertiary">
                Press and hold a handle to reorder.
              </Text>
            ) : null}
          </>
        )}
      </View>

      <Button label="Explore exercise library" fullWidth onPress={() => router.push('/exercises')} testID="open-library" />

      <Card padded={false}>
        <ListRow title="Start an empty workout" subtitle="Add exercises as you go." icon={Plus} iconTone="accent" onPress={() => void start.startEmpty()} testID="start-empty" />
        <Divider inset={SPACING.md} />
        <ListRow title="Starter routines" subtitle="Add one ready-made workout." icon={LayoutTemplate} onPress={() => setTemplatesOpen(true)} testID="open-templates" />
        <Divider inset={SPACING.md} />
        <ListRow title="Workout history" subtitle="Every workout you've finished." icon={History} onPress={() => router.push('/workout/history')} testID="open-history" />
        {archived.length > 0 ? (
          <>
            <Divider inset={SPACING.md} />
            <ListRow
              title={`Archived routines (${archived.length})`}
              icon={Archive}
              value={showArchived ? 'Hide' : 'Show'}
              chevron={false}
              onPress={() => setShowArchived((v) => !v)}
              accessibilityHint={showArchived ? 'Hides archived routines' : 'Shows archived routines'}
              testID="toggle-archived"
            />
          </>
        ) : null}
      </Card>

      {showArchived && archived.length > 0 ? (
        <Card padded={false}>
          {archived.map((r, i) => (
            <View key={r.id}>
              {i > 0 ? <Divider inset={SPACING.md} /> : null}
              <ListRow title={r.name} subtitle={routineStats(r)} icon={Archive} onPress={() => setMenuFor(r)} testID={`archived-${r.id}`} />
            </View>
          ))}
        </Card>
      ) : null}

      <ActionSheet
        visible={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor?.name ?? ''}
        subtitle={menuFor ? routineStats(menuFor) : undefined}
        actions={menuFor ? menuActions(menuFor) : []}
        testID="routine-menu"
      />
      <TemplatesSheet visible={templatesOpen} onClose={() => setTemplatesOpen(false)} available={profile.data?.equipment ?? []} />
      <ProgramsSheet
        visible={programsOpen}
        onClose={() => setProgramsOpen(false)}
        available={profile.data?.equipment ?? []}
        current={plan}
        weekStartsOn={weekStartsOn}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: SPACING.lg },
  section: { gap: SPACING.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 32 },
  headerAction: { minWidth: 0, paddingHorizontal: SPACING.xs, marginRight: -SPACING.xs },
  flex: { flex: 1 },
  noHandle: { width: SPACING.sm },
});
