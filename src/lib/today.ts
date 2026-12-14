import { t } from "@/lib/i18n";
import { daysUntil, toDateString } from "@/lib/dates";
import type { ChecklistItem, Project } from "@/lib/types";

export interface TodayItem {
  key: string;
  kind: "delivery" | "step" | "update";
  project: Project;
  title: string;
  subtitle: string;
  date: string | null;
  stepId?: string;
}

/** Deliveries in the next 7 days, steps due by today and client updates owed. */
export function todayItems(
  projects: Project[],
  steps: ChecklistItem[],
  now = new Date(),
): TodayItem[] {
  const open = projects.filter((p) => p.status !== "completed" && p.status !== "delivered");
  const items: TodayItem[] = [];
  for (const project of open) {
    const date = project.estimatedDeliveryDate;
    if (date && daysUntil(date, now) <= 7) {
      items.push({
        key: `d-${project.id}`,
        kind: "delivery",
        project,
        title: t("Entregar {0}", project.name),
        subtitle: project.client,
        date,
      });
    }
    const due = project.nextClientUpdateDueAt;
    if (due && new Date(due).getTime() <= now.getTime()) {
      items.push({
        key: `u-${project.id}`,
        kind: "update",
        project,
        title: t("Mandar update a {0}", project.client),
        subtitle: project.name,
        date: toDateString(new Date(due)),
      });
    }
  }
  for (const step of steps) {
    const project = open.find((p) => p.id === step.projectId);
    if (!project || step.done || !step.dueDate || daysUntil(step.dueDate, now) > 0) continue;
    items.push({
      key: `s-${step.id}`,
      kind: "step",
      project,
      title: t(step.label),
      subtitle: project.name,
      date: step.dueDate,
      stepId: step.id,
    });
  }
  return items.sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
}
