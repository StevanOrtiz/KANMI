import type { ChecklistItem } from "@/lib/types";

/** Children of each parent, by parent id. */
export function childrenOf(items: ChecklistItem[]): Map<string, ChecklistItem[]> {
  const map = new Map<string, ChecklistItem[]>();
  for (const item of items) {
    if (!item.parentId) continue;
    map.set(item.parentId, [...(map.get(item.parentId) ?? []), item]);
  }
  return map;
}

/** Steps with nothing under them: the ones that are actually worked on. */
export function leaves(items: ChecklistItem[]): ChecklistItem[] {
  const parents = new Set(items.map((i) => i.parentId).filter(Boolean));
  return items.filter((i) => !parents.has(i.id));
}

/**
 * Flips a step the way the backend does: a parent and its children always
 * agree, and a parent is done exactly when all its children are.
 */
export function toggled(items: ChecklistItem[], id: string, at = new Date()): ChecklistItem[] {
  const target = items.find((i) => i.id === id);
  if (!target) return items;
  const done = !target.done;
  const stamp = done ? at.toISOString() : null;
  const next = items.map((i) =>
    i.id === id || i.parentId === id ? { ...i, done, completedAt: stamp } : i,
  );
  if (!target.parentId) return next;
  const siblings = next.filter((i) => i.parentId === target.parentId);
  const all = siblings.every((i) => i.done);
  return next.map((i) =>
    i.id === target.parentId
      ? { ...i, done: all, completedAt: all ? (i.completedAt ?? stamp) : null }
      : i,
  );
}

/** Hours left on the steps that are not done yet; null when nothing is estimated. */
export function remainingHours(items: ChecklistItem[]): number | null {
  const open = leaves(items).filter((i) => !i.done && i.estimateHours != null);
  return open.length ? open.reduce((sum, i) => sum + (i.estimateHours ?? 0), 0) : null;
}
