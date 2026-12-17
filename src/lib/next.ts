/**
 * What to do next across every commission, ranked by simple rules so each
 * suggestion can say why it is on top.
 */
import { leaves, remainingHours } from "@/lib/checklist";
import { daysUntil } from "@/lib/dates";
import { t } from "@/lib/i18n";
import type { ChecklistItem, Project } from "@/lib/types";

export type NextKind = "payment" | "balance" | "step" | "update" | "deliver";

export interface NextAction {
  key: string;
  kind: NextKind;
  project: Project;
  title: string;
  /** One line that explains why this is suggested. */
  why: string;
  score: number;
  stepId?: string;
  /** Hours estimated for the step, when known. */
  hours?: number | null;
  /** True when the hours left do not fit in the days left. */
  tight?: boolean;
}

const PRIORITY = { high: 30, medium: 15, low: 5 } as const;
/** Focused working hours assumed per day when comparing with estimates. */
const HOURS_PER_DAY = 4;

function deadlineScore(days: number): number {
  if (days < 0) return 120 + Math.min(-days, 30);
  if (days <= 1) return 100;
  if (days <= 3) return 70;
  if (days <= 7) return 40;
  return 10;
}

function deadlineText(days: number): string {
  if (days < 0) return t("Entrega vencida hace {0} días", -days);
  if (days === 0) return t("Entrega hoy");
  if (days === 1) return t("Entrega mañana");
  return t("Entrega en {0} días", days);
}

export function nextActions(
  projects: Project[],
  steps: ChecklistItem[],
  now = new Date(),
): NextAction[] {
  const actions: NextAction[] = [];

  for (const project of projects) {
    if (project.status === "completed") continue;
    const own = steps.filter((s) => s.projectId === project.id);
    const priority = PRIORITY[project.priority as keyof typeof PRIORITY] ?? 15;

    // Once the deposit is in, work can start even if the status was not moved.
    if (project.status === "waiting_payment" && project.upfrontPrice > project.paidAmount) {
      actions.push({
        key: `p-${project.id}`,
        kind: "payment",
        project,
        title: t("Cobrar el anticipo de {0}", project.name),
        why: t("No conviene empezar sin anticipo"),
        score: 80 + priority,
      });
      continue;
    }

    const pending = Math.max(project.totalPrice - project.paidAmount, 0);
    if (project.status === "delivered" || project.status === "post_delivery_support") {
      if (pending > 0) {
        actions.push({
          key: `b-${project.id}`,
          kind: "balance",
          project,
          title: t("Cobrar el saldo de {0}", project.name),
          why: t("Ya entregaste y falta {0} {1}", pending, project.currency),
          score: 65 + priority,
        });
      }
      continue;
    }

    const days = project.estimatedDeliveryDate
      ? daysUntil(project.estimatedDeliveryDate, now)
      : null;
    const left = remainingHours(own);
    const tight = days !== null && left !== null && days >= 0 && left > days * HOURS_PER_DAY;
    const deadline = days === null ? 0 : deadlineScore(days);

    const work = leaves(own).sort((a, b) => a.position - b.position);
    const step = work.find((s) => !s.done);
    if (step) {
      const parent = own.find((s) => s.id === step.parentId);
      const reasons: string[] = [];
      if (days !== null) reasons.push(deadlineText(days));
      if (tight) reasons.push(t("Quedan {0} h y {1} días", Math.round(left!), days));
      else if (left !== null) reasons.push(t("Faltan ~{0} h", Math.round(left)));
      if (project.status === "in_revision") reasons.push(t("En correcciones"));
      actions.push({
        key: `s-${step.id}`,
        kind: "step",
        project,
        title: parent ? `${t(parent.label)}: ${t(step.label)}` : t(step.label),
        why: reasons.join(" · ") || t("Siguiente paso de {0}", project.name),
        score:
          deadline +
          priority +
          (tight ? 20 : 0) +
          (project.status === "in_revision" ? 20 : 0) +
          (step.dueDate && daysUntil(step.dueDate, now) <= 0 ? 70 : 0),
        stepId: step.id,
        hours: step.estimateHours,
        tight,
      });
    } else if (own.length > 0) {
      actions.push({
        key: `d-${project.id}`,
        kind: "deliver",
        project,
        title: t("Entregar {0}", project.name),
        why: days !== null ? deadlineText(days) : t("Todos los pasos están hechos"),
        score: 90 + priority,
      });
    }

    const due = project.nextClientUpdateDueAt;
    if (due && new Date(due).getTime() <= now.getTime()) {
      const late = Math.floor((now.getTime() - new Date(due).getTime()) / 86_400_000);
      actions.push({
        key: `u-${project.id}`,
        kind: "update",
        project,
        title: t("Mandar update a {0}", project.client),
        why: late > 0 ? t("Lleva {0} días de retraso", late) : t("Toca hoy"),
        score: 60 + late * 2,
      });
    }
  }
  return actions.sort((a, b) => b.score - a.score);
}
