import { t } from "@/lib/i18n";
import { Badge } from "@/components/ui/Badge";
import { DueIndicator } from "@/components/DueIndicator";
import { cn } from "@/lib/cn";
import { DIFFICULTY_LABELS, DIFFICULTY_TONES } from "@/lib/constants";
import { daysUntil } from "@/lib/dates";
import { useMoney } from "@/stores/prefsStore";
import type { Project } from "@/lib/types";

export function ProjectCard({ project, className }: { project: Project; className?: string }) {
  const money = useMoney();
  const progress = project.stepsTotal ? project.stepsDone / project.stepsTotal : 0;
  const unpaid = project.paidAmount < project.totalPrice;
  return (
    <div data-project={project.id} className={cn("surface p-3 text-left", className)}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{project.name}</p>
          <p className="truncate text-xs text-text-muted">{project.client}</p>
        </div>
        {unpaid && (
          <span
            role="img"
            aria-label={t("Pago pendiente")}
            title={t("Pago pendiente")}
            className="text-warning"
          >
            $
          </span>
        )}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-xs text-text-secondary">
          {money(project.totalPrice, project.currency)}
        </span>
        <Badge tone={DIFFICULTY_TONES[project.difficulty]}>
          {t(DIFFICULTY_LABELS[project.difficulty])}
        </Badge>
      </div>
      <div
        role="progressbar"
        aria-label={t("Progreso")}
        aria-valuenow={project.stepsDone}
        aria-valuemax={project.stepsTotal}
        className="mt-2 h-1 overflow-hidden rounded-full bg-bg-3"
      >
        <div className="h-full bg-accent" style={{ width: `${progress * 100}%` }} />
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        {project.estimatedDeliveryDate && project.status !== "completed" ? (
          <DueIndicator days={daysUntil(project.estimatedDeliveryDate)} />
        ) : (
          <span className="text-xs text-text-muted">{t("Sin fecha")}</span>
        )}
        <span className="truncate text-xs text-text-muted">{project.tags.join(" · ")}</span>
      </div>
    </div>
  );
}
