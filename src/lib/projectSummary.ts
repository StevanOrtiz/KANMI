import { leaves } from "@/lib/checklist";
import { daysUntil } from "@/lib/dates";
import type { ChecklistItem, Project } from "@/lib/types";

export type Tone = "neutral" | "success" | "warning" | "danger";

export function deliveryTone(project: Project, now: Date): Tone {
  if (!project.estimatedDeliveryDate || project.status === "completed") return "neutral";
  const days = daysUntil(project.estimatedDeliveryDate, now);
  if (days < 0) return "danger";
  return days < 7 ? "warning" : "success";
}

export interface ProjectSummary {
  daysLeft: number | null;
  deliveryTone: Tone;
  paid: number;
  pending: number;
  fullyPaid: boolean;
  stepsDone: number;
  stepsTotal: number;
  progress: number;
  nextStep: ChecklistItem | null;
}

/** Everything the summary view shows, derived in one place. */
export function projectSummary(
  project: Project,
  steps: ChecklistItem[],
  now = new Date(),
): ProjectSummary {
  const work = leaves(steps);
  const done = work.filter((s) => s.done).length;
  const paid = project.paidAmount;
  return {
    daysLeft: project.estimatedDeliveryDate ? daysUntil(project.estimatedDeliveryDate, now) : null,
    deliveryTone: deliveryTone(project, now),
    paid,
    pending: Math.max(project.totalPrice - paid, 0),
    fullyPaid: project.totalPrice > 0 && paid >= project.totalPrice,
    stepsDone: done,
    stepsTotal: work.length,
    progress: work.length ? done / work.length : 0,
    nextStep: [...work].sort((a, b) => a.position - b.position).find((s) => !s.done) ?? null,
  };
}
