/**
 * Superset grouping shared by routines and live workouts. A superset is a contiguous run of two or
 * more exercises with the same group number; numbers are 1, 2, 3… in list order so they map to
 * letters A, B, C… Every operation returns a normalized list, so a "superset of one" or two runs
 * sharing a number can never be stored.
 */

export interface Groupable {
  supersetGroup: number | null;
}

export function normalizeSupersets<T extends Groupable>(items: readonly T[]): T[] {
  const out: T[] = [];
  let label = 1;
  let i = 0;
  while (i < items.length) {
    const group = items[i]!.supersetGroup;
    let j = i + 1;
    if (group !== null) while (j < items.length && items[j]!.supersetGroup === group) j += 1;
    const grouped = group !== null && j - i >= 2;
    const value = grouped ? label : null;
    if (grouped) label += 1;
    for (let k = i; k < j; k += 1) {
      const item = items[k]!;
      out.push(item.supersetGroup === value ? item : { ...item, supersetGroup: value });
    }
    i = j;
  }
  return out;
}

function freshGroup(items: readonly Groupable[]): number {
  return items.reduce((max, item) => Math.max(max, item.supersetGroup ?? 0), 0) + 1;
}

export function isLinkedWithNext(items: readonly Groupable[], index: number): boolean {
  const current = items[index];
  const next = items[index + 1];
  return Boolean(current && next && current.supersetGroup !== null && current.supersetGroup === next.supersetGroup);
}

/**
 * Links the item at `index` with the one after it (joining their supersets), or, when they are
 * already linked, splits the superset between them. Returns null when there is no next item.
 */
export function toggleLinkWithNext<T extends Groupable>(items: readonly T[], index: number): T[] | null {
  const current = items[index];
  const next = items[index + 1];
  if (!current || !next) return null;
  const list = items.slice();
  if (isLinkedWithNext(items, index)) {
    const fresh = freshGroup(items);
    for (let k = index + 1; k < list.length && items[k]!.supersetGroup === current.supersetGroup; k += 1) {
      list[k] = { ...list[k]!, supersetGroup: fresh };
    }
  } else {
    const group = current.supersetGroup ?? freshGroup(items);
    list[index] = { ...current, supersetGroup: group };
    const nextGroup = next.supersetGroup;
    for (let k = index + 1; k < list.length; k += 1) {
      if (k !== index + 1 && (nextGroup === null || items[k]!.supersetGroup !== nextGroup)) break;
      list[k] = { ...list[k]!, supersetGroup: group };
    }
  }
  return normalizeSupersets(list);
}

/** Moves an item to a new position. A moved item leaves its superset so groups never interleave. */
export function moveGrouped<T extends Groupable>(items: readonly T[], from: number, to: number): T[] {
  const n = items.length;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from >= n || to < 0 || to >= n || from === to) {
    return items.slice();
  }
  const list = items.slice();
  const [moved] = list.splice(from, 1);
  list.splice(to, 0, moved!.supersetGroup === null ? moved! : { ...moved!, supersetGroup: null });
  return normalizeSupersets(list);
}

export function removeGrouped<T extends Groupable>(items: readonly T[], index: number): T[] {
  return normalizeSupersets(items.filter((_, i) => i !== index));
}

/** "A", "B", … for superset numbers (wrapping to "AA" after "Z"). */
export function supersetLetter(group: number): string {
  let n = Math.max(1, Math.floor(group));
  let out = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}
