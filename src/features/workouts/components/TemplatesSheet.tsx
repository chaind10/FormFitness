import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/display';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { useExercises } from '@/features/exercises/hooks';
import { EQUIPMENT_LABELS, EXPERIENCE_LABELS } from '@/features/profile/labels';
import type { Equipment } from '@/features/profile/types';
import { useSaveRoutine } from '@/features/workouts/hooks';
import { ROUTINE_TEMPLATES, templateEquipment, templateToDraft, type RoutineTemplate } from '@/features/workouts/templates';
import { SPACING } from '@/theme/tokens';
import { createId } from '@/utils/ids';
import { friendlyError } from '@/utils/errors';

export function TemplatesSheet({ visible, onClose, available }: { visible: boolean; onClose: () => void; available: readonly Equipment[] }) {
  const exercises = useExercises();
  const save = useSaveRoutine();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const catalog = useMemo(() => new Map((exercises.data ?? []).map((e) => [e.id, e])), [exercises.data]);
  const owned = new Set(available);

  const add = async (template: RoutineTemplate) => {
    if (busy) return;
    setBusy(template.id);
    try {
      const routine = await save.mutateAsync({ draft: templateToDraft(template, catalog, createId) });
      onClose();
      toast.show(`Added "${routine.name}". Adjust it however you like.`, { tone: 'success' });
      router.push(`/routine/${routine.id}`);
    } catch (e) {
      toast.show(friendlyError(e, 'Could not add this routine.'), { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Start from a template" subtitle="Each one becomes your own routine to edit." testID="templates-sheet">
      <View style={styles.list}>
        {ROUTINE_TEMPLATES.map((t) => {
          const needs = templateEquipment(t, catalog);
          const missing = owned.size > 0 ? needs.filter((eq) => !owned.has(eq)) : [];
          return (
            <Card
              key={t.id}
              variant="outline"
              onPress={() => void add(t)}
              accessibilityLabel={`${t.name}. ${t.description} ${EXPERIENCE_LABELS[t.level].title}. ${t.daysPerWeek}.`}
              accessibilityHint="Adds this routine"
              style={[styles.card, busy === t.id ? styles.busy : null]}
              testID={`template-${t.id}`}
            >
              <Text variant="cardTitle">{t.name}</Text>
              <Text variant="supporting" color="textSecondary">
                {t.description}
              </Text>
              <View style={styles.badges}>
                <Badge label={EXPERIENCE_LABELS[t.level].title} tone="neutral" />
                <Badge label={t.daysPerWeek} tone="neutral" />
              </View>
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
  badges: { flexDirection: 'row', gap: SPACING.xs, flexWrap: 'wrap' },
});
