import { ArrowDownRight, ArrowUp, ArrowUpRight, CircleHelp, EqualApproximately, type LucideIcon } from 'lucide-react-native';

import type { Tone } from '@/components/ui/display';
import type { PrimaryGoal } from '@/features/profile/types';

/** Icons and colours for each goal, as in the designs: up for muscle, down for fat loss, steady for maintenance. */
export const GOAL_ICONS: Record<PrimaryGoal, { icon: LucideIcon; tone: Tone }> = {
  build_muscle: { icon: ArrowUp, tone: 'accent' },
  lose_fat: { icon: ArrowDownRight, tone: 'motivation' },
  maintain: { icon: EqualApproximately, tone: 'hydration' },
  improve_fitness: { icon: ArrowUpRight, tone: 'progress' },
  unsure: { icon: CircleHelp, tone: 'neutral' },
};
