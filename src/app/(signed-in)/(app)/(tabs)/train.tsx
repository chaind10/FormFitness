import { router } from 'expo-router';
import { Archive, ArchiveRestore, ChevronDown, ChevronUp, Copy, Dumbbell, LayoutTemplate, Library, Pencil, Play, Plus, Trash2 } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ActionSheet, type SheetAction } from '@/components/ui/ActionSheet';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useDialog } from '@/components/ui/Dialog';
import { Divider, EmptyState, ErrorState, ListRow, Skeleton } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { ReorderableList } from '@/components/ui/ReorderableList';
import { Screen } from '@/components/ui/Screen';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { TabHeader } from '@/features/app-shell/TabHeader';
import { useProfile } from '@/features/profile/hooks';
import { useStartWorkout } from '@/features/workouts/active/useStartWorkout';
import { HistoryList } from '@/features/workouts/components/HistoryList';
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
import type { Routine } from '@/features/workouts/types';
import { useData } from '@/services/data/DataProvider';
import { SPACING } from '@/theme/tokens';

const HISTORY_PAGE = 20;
type Segment = 'routines' | 'history';

export default function TrainScreen() {
  const profile = useProfile();
  const routines = useRoutines();
  const all = useRoutines({ includeArchived: true });
  const [segment, setSegment] = useState<Segment>('routines');
  const [historyLimit, setHistoryLimit] = useState(HISTORY_PAGE);
  // One extra row tells us whether there is an older page.
  const sessions = useSessions({ limit: historyLimit + 1 }, { keepPrevious: true });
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
  const [showArchived, setShowArchived] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // Optimistic order while a drag is being saved; ignored once the saved list changes.
  const [pendingOrder, setPendingOrder] = useState<{ base: string; ids: string[] } | null>(null);

  const weekStartsOn = profile.data?.weekStartsOn ?? 1;
  const unitSystem = profile.data?.unitSystem ?? 'metric';
  const list = useMemo(() => routines.data ?? [], [routines.data]);
  const signature = list.map((r) => r.id).join('|');
  const ordered = useMemo(() => {
    if (!pendingOrder || pendingOrder.base !== signature) return list;
    const byId = new Map(list.map((r) => [r.id, r]));
    return pendingOrder.ids.map((id) => byId.get(id)).filter((r): r is Routine => Boolean(r));
  }, [list, pendingOrder, signature]);
  const archived = (all.data ?? []).filter((r) => r.archivedAt !== null);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await syncNow();
      await Promise.all([routines.refetch(), all.refetch(), sessions.refetch()]);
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

  const history = sessions.data ?? [];
  const hasMore = history.length > historyLimit;

  return (
    <Screen insetBottom={false} tabRoot refreshing={refreshing} onRefresh={() => void refresh()} testID="train-screen">
      <TabHeader
        title="Train"
        actions={<IconButton icon={Library} accessibilityLabel="Exercise library" onPress={() => router.push('/exercises')} testID="open-library" />}
      />

      {start.active ? (
        <Button label={`Continue ${start.active.name}`} icon={Play} onPress={start.resume} testID="continue-workout" />
      ) : (
        <Button label="Start an empty workout" icon={Plus} onPress={() => void start.startEmpty()} testID="start-empty" />
      )}

      <SegmentedControl
        accessibilityLabel="Show routines or history"
        value={segment}
        onChange={setSegment}
        options={[
          { value: 'routines', label: 'Routines' },
          { value: 'history', label: 'History' },
        ]}
        testID="train-segment"
      />

      {segment === 'routines' ? (
        <View style={styles.section}>
          <View style={styles.actionsRow}>
            <Button label="New routine" icon={Plus} variant="secondary" size="compact" onPress={() => router.push('/routine/new')} style={styles.flex} testID="new-routine" />
            <Button label="Templates" icon={LayoutTemplate} variant="outline" size="compact" onPress={() => setTemplatesOpen(true)} style={styles.flex} testID="open-templates" />
          </View>

          {routines.isError ? (
            <ErrorState message="Your routines could not be loaded." onRetry={() => void routines.refetch()} />
          ) : routines.isPending ? (
            <View style={styles.section}>
              <Skeleton height={ROUTINE_ROW_HEIGHT} radius={16} />
              <Skeleton height={ROUTINE_ROW_HEIGHT} radius={16} />
            </View>
          ) : ordered.length === 0 ? (
            <EmptyState
              icon={Dumbbell}
              title="No routines yet"
              message="Save the workouts you repeat, or start from a template and make it yours."
              actionLabel="Browse templates"
              onAction={() => setTemplatesOpen(true)}
              testID="routines-empty"
            />
          ) : (
            <>
              {ordered.length > 1 ? (
                <Text variant="meta" color="textTertiary">
                  Press and hold the handle to reorder.
                </Text>
              ) : null}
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
                    onStart={() => void start.startRoutine(routine)}
                    onMore={() => setMenuFor(routine)}
                  />
                )}
                testID="routine-list"
              />
            </>
          )}

          {archived.length > 0 ? (
            <View style={styles.section}>
              <Button
                label={`${showArchived ? 'Hide' : 'Show'} archived (${archived.length})`}
                icon={showArchived ? ChevronUp : ChevronDown}
                variant="ghost"
                size="compact"
                onPress={() => setShowArchived((v) => !v)}
                style={styles.center}
                testID="toggle-archived"
              />
              {showArchived ? (
                <Card padded={false}>
                  {archived.map((r, i) => (
                    <View key={r.id}>
                      {i > 0 ? <Divider inset={SPACING.md} /> : null}
                      <ListRow title={r.name} subtitle={routineStats(r)} icon={Archive} onPress={() => setMenuFor(r)} testID={`archived-${r.id}`} />
                    </View>
                  ))}
                </Card>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : sessions.isError ? (
        <ErrorState message="Your workout history could not be loaded." onRetry={() => void sessions.refetch()} />
      ) : sessions.isPending ? (
        <Skeleton height={220} radius={16} />
      ) : (
        <HistoryList
          sessions={history.slice(0, historyLimit)}
          unitSystem={unitSystem}
          weekStartsOn={weekStartsOn}
          canLoadMore={hasMore}
          loadingMore={sessions.isPlaceholderData}
          onLoadMore={() => setHistoryLimit((n) => n + HISTORY_PAGE)}
        />
      )}

      <ActionSheet
        visible={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor?.name ?? ''}
        subtitle={menuFor ? routineStats(menuFor) : undefined}
        actions={menuFor ? menuActions(menuFor) : []}
        testID="routine-menu"
      />
      <TemplatesSheet visible={templatesOpen} onClose={() => setTemplatesOpen(false)} available={profile.data?.equipment ?? []} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.md },
  actionsRow: { flexDirection: 'row', gap: SPACING.sm },
  flex: { flex: 1 },
  center: { alignSelf: 'center' },
  noHandle: { width: SPACING.sm },
});
