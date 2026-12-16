import { DASHBOARD_WIDGETS, type DashboardWidgetSetting } from '@/features/profile/types';

/**
 * The saved list in its saved order, without duplicates or unknown keys, followed by any widget
 * the list doesn't mention yet (switched off), so every widget can be shown and ordered.
 */
export function normalizeWidgets(saved: readonly DashboardWidgetSetting[]): DashboardWidgetSetting[] {
  const known = new Set<string>(DASHBOARD_WIDGETS);
  const seen = new Set<string>();
  const out: DashboardWidgetSetting[] = [];
  for (const w of saved) {
    if (!known.has(w.key) || seen.has(w.key)) continue;
    seen.add(w.key);
    out.push({ key: w.key, enabled: w.enabled === true });
  }
  for (const key of DASHBOARD_WIDGETS) if (!seen.has(key)) out.push({ key, enabled: false });
  return out;
}
