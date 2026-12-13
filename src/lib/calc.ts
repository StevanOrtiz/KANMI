/** Mirrors the Rust calculation in src-tauri/src/db/mod.rs so the mock API
 * (used for UI preview outside the real Tauri app) behaves identically. */

export function computeUpfrontPrice(totalPrice: number): number {
  return Math.round(totalPrice * 0.5 * 100) / 100;
}

export function computeNextClientUpdateDueAt(
  lastClientUpdateAt: string | null,
  intervalDays: number,
): string | null {
  if (!lastClientUpdateAt) return null;
  const last = new Date(lastClientUpdateAt);
  const due = new Date(last.getTime() + intervalDays * 24 * 60 * 60 * 1000);
  return due.toISOString();
}
