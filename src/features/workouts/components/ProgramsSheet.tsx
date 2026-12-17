import { Check } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { useDialog } from '@/components/ui/Dialog';
import { Badge } from '@/components/ui/display';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { useExercises } from '@/features/exercises/hooks';
import { EQUIPMENT_LABELS, EXPERIENCE_LABELS } from '@/features/profile/labels';
import type { Equipment } from '@/features/profile/types';
import { scheduleText } from '@/features/workouts/components/RoutineCard';
import { useApplySchedule } from '@/features/workouts/hooks';
import {
  PROGRAMS,
  programDaysPerWeek,
  programDrafts,
  programEquipment,
  programRoutineNames,
  type CurrentPlan,
  type Program,
} from '@/features/workouts/programs';
import { SPACING } from '@/theme/tokens';
import type { Weekday } from '@/utils/dates';
import { friendlyError } from '@/utils/errors';
import { createId } from '@/utils/ids';

export interface ProgramsSheetProps {
  visible: boolean;
  onClose: () => void;
  /** The person's equipment; programs that need more say so. */
  available: readonly Equipment[];
  current: CurrentPlan | null;
  weekStartsOn: Weekday;
}

/** Ready-made weekly plans. Choosing one schedules its routines; nothing is deleted. */
export function ProgramsSheet({ visible, onClose, available, current, weekStartsOn }: ProgramsSheetProps) {
  const exercises = useExercises();
  const apply = useApplySchedule();
  const dialog = useDialog();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const catalog = useMemo(() => new Map((exercises.data ?? []).map((e) => [e.id, e])), [exercises.data]);
  const owned = new Set(available);

  const choose = async (program: Program) => {
    if (busy || !exercises.data) return;
    if (current?.program?.id === program.id) {
      onClose();
      return;
    }
    if (current) {
      const ok = await dialog.confirm({
        title: `Switch to ${program.name}?`,
        message: `Your routines all stay. ${current.name} comes off your weekly schedule and ${program.name} takes its place.`,
        confirmLabel: 'Switch program',
      });
      if (!ok) return;
    }
    setBusy(program.id);
    try {
      await apply.mutateAsync(programDrafts(program, catalog, createId));
      onClose();
      toast.show(`${program.name} is on your schedule. Edit any workout to make it yours.`, { tone: 'success' });
    } catch (e) {
      toast.show(friendlyError(e, 'Could not set up this program.'), { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Choose a program" subtitle="A weekly plan of workouts. You can edit or move any of them later." testID="programs-sheet">
      <View style={styles.list}>
        {PROGRAMS.map((program) => {
          const needs = programEquipment(program, catalog);
          const missing = owned.size > 0 ? needs.filter((eq) => !owned.has(eq)) : [];
          const isCurrent = current?.program?.id === program.id;
          const days = programDaysPerWeek(program);
          const routines = programRoutineNames(program);
          const scheduled = scheduleText([...new Set(program.days.flatMap((d) => d.weekdays))], weekStartsOn);
          return (
            <Card
              key={program.id}
              variant="outline"
              onPress={() => void choose(program)}
              accessibilityLabel={`${program.name}${isCurrent ? ', your current program' : ''}. ${program.description} ${EXPERIENCE_LABELS[program.level].title}, ${days} days a week: ${scheduled}.`}
              accessibilityHint={isCurrent ? undefined : 'Puts this program on your schedule'}
              style={[styles.card, busy === program.id ? styles.busy : null]}
              testID={`program-${program.id}`}
            >
              <View style={styles.titleRow}>
                <Text variant="cardTitle" style={styles.flex}>
                  {program.name}
                </Text>
                {isCurrent ? <Badge label="Current" tone="accent" icon={Check} /> : null}
              </View>
              <Text variant="supporting" color="textSecondary">
                {program.description}
              </Text>
              <View style={styles.badges}>
                <Badge label={EXPERIENCE_LABELS[program.level].title} tone="neutral" />
                <Badge label={`${days} days a week`} tone="neutral" />
              </View>
              <Text variant="meta" color="textSecondary">
                {`${scheduled}: ${routines.join(', ')}`}
              </Text>
              <Text variant="meta" color={missing.length > 0 ? 'motivationText' : 'textTertiary'}>
                {needs.length === 0
                  ? 'No equipment needed'
                  : missing.length > 0
                    ? `Needs ${missing.map((m) => EQUIPMENT_LABELS[m].toLowerCase()).join(', ')}, which isn't in your equipment list`
                    : `Uses ${needs.map((m) => EQUIPMENT_LABELS[m].toLowerCase()).join(', ')}`}
              </Text>
            </Card>
          );
        })}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: SPACING.sm },
  card: { gap: SPACING.xs },
  busy: { opacity: 0.5 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  flex: { flex: 1 },
  badges: { flexDirection: 'row', gap: SPACING.xs, flexWrap: 'wrap' },
});
