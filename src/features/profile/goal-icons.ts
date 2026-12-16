import { CircleHelp, Dumbbell, Flame, HeartPulse, Scale, type LucideIcon } from 'lucide-react-native';

import type { Tone } from '@/components/ui/display';
import type { PrimaryGoal } from '@/features/profile/types';

export const GOAL_ICONS: Record<PrimaryGoal, { icon: LucideIcon; tone: Tone }> = {
  build_muscle: { icon: Dumbbell, tone: 'progress' },
  lose_fat: { icon: Flame, tone: 'motivation' },
  maintain: { icon: Scale, tone: 'hydration' },
  improve_fitness: { icon: HeartPulse, tone: 'accent' },
  unsure: { icon: CircleHelp, tone: 'neutral' },
};
