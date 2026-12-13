import type { Project, ReminderLogEntry } from "@/lib/types";

const ACTIVE_STATUSES = new Set([
  "waiting_payment",
  "in_progress",
  "in_revision",
  "delivered",
  "post_delivery_support",
]);

export function isActiveProject(project: Project): boolean {
  return project.status !== "completed";
}

export function isOverdue(project: Project, now: Date): boolean {
  if (!ACTIVE_STATUSES.has(project.status) || !project.nextClientUpdateDueAt) return false;
  return new Date(project.nextClientUpdateDueAt).getTime() < now.getTime();
}

export function isDueSoon(project: Project, now: Date, withinHours = 12): boolean {
  if (!ACTIVE_STATUSES.has(project.status) || !project.nextClientUpdateDueAt) return false;
  const due = new Date(project.nextClientUpdateDueAt).getTime();
  const diffHours = (due - now.getTime()) / (1000 * 60 * 60);
  return diffHours >= 0 && diffHours <= withinHours;
}

export function overdueBy(project: Project, now: Date): string {
  if (!project.nextClientUpdateDueAt) return "";
  const diffMs = now.getTime() - new Date(project.nextClientUpdateDueAt).getTime();
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  if (hours < 1) return "hace instantes";
  if (hours < 24) return `${hours}h de retraso`;
  const days = Math.floor(hours / 24);
  return `${days}d de retraso`;
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Days remaining until the next client update is due, by calendar day
 * (not a raw 24h delta — see CalendarioPage's `bucketFor` for why that
 * matters). Negative once overdue. `null` when there's nothing to count
 * (no due date, or an inactive/completed project). */
export function daysUntilDue(project: Project, now: Date): number | null {
  if (!ACTIVE_STATUSES.has(project.status) || !project.nextClientUpdateDueAt) return null;
  const due = new Date(project.nextClientUpdateDueAt);
  return Math.round((startOfDay(due) - startOfDay(now)) / 86_400_000);
}

export type DueTone = "danger" | "warning" | "neutral";

export function dueTone(days: number): DueTone {
  if (days < 0) return "danger";
  if (days <= 1) return "warning";
  return "neutral";
}

export function upcomingDeliveries(projects: Project[], limit = 5): Project[] {
  return projects
    .filter((p) => isActiveProject(p) && p.estimatedDeliveryDate)
    .sort(
      (a, b) =>
        new Date(a.estimatedDeliveryDate!).getTime() -
        new Date(b.estimatedDeliveryDate!).getTime(),
    )
    .slice(0, limit);
}

export interface MoneySummary {
  collected: number;
  pending: number;
}

/**
 * There's no explicit "payment received" flag in the data model, so the
 * amount collected is inferred from status: the anticipo is assumed paid
 * once a project leaves "esperando pago inicial", and the remainder is
 * assumed paid on delivery.
 */
export function computeMoney(projects: Project[]): MoneySummary {
  let collected = 0;
  let pending = 0;

  for (const p of projects) {
    if (p.status === "waiting_payment") {
      pending += p.totalPrice;
    } else if (p.status === "in_progress" || p.status === "in_revision") {
      collected += p.upfrontPrice;
      pending += p.totalPrice - p.upfrontPrice;
    } else {
      // delivered / post_delivery_support / completed — fully settled
      collected += p.totalPrice;
    }
  }

  return { collected, pending };
}

/** Number of the last 7 days (including today) that had at least one
 * "client_update_sent" check-in logged. */
export function weeklyCheckInStreak(reminders: ReminderLogEntry[], now: Date): number {
  const days = new Set<string>();
  for (const r of reminders) {
    if (r.type !== "client_update_sent") continue;
    const d = new Date(r.triggeredAt);
    const diffDays = Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays >= 0 && diffDays < 7) {
      days.add(d.toISOString().slice(0, 10));
    }
  }
  return days.size;
}
