import { Card } from "@/components/Card";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { ProjectForm } from "@/components/ProjectForm";
import { isOverdue, overdueBy } from "@/lib/dashboard";
import { useNow } from "@/lib/useNow";
import type { Project, ProjectInput } from "@/lib/types";

const dateFmt = new Intl.DateTimeFormat("es-MX", { day: "2-digit", month: "short", year: "numeric" });

function fmt(date: string | null) {
  return date ? dateFmt.format(new Date(date)) : "—";
}

export function InfoTab({
  project,
  onSave,
  onMarkClientUpdateSent,
  onComplete,
  onReopen,
}: {
  project: Project;
  onSave: (input: ProjectInput) => Promise<void>;
  onMarkClientUpdateSent: () => Promise<void>;
  onComplete: () => Promise<void>;
  onReopen: () => Promise<void>;
}) {
  const now = useNow(30_000);
  const overdue = isOverdue(project, now);
  const isCompleted = project.status === "completed";

  return (
    <div className="flex flex-col gap-4">
      {isCompleted && (
        <Card className="flex items-center justify-between gap-4 border-success/40">
          <div>
            <p className="text-sm font-medium text-text-primary">Proyecto terminado</p>
            <p className="text-xs text-text-muted">
              Completado el {fmt(project.completedAt)}. Sigue disponible en Completados y Analíticas.
            </p>
          </div>
          <Button variant="secondary" onClick={onReopen}>
            Reabrir proyecto
          </Button>
        </Card>
      )}

      {!isCompleted && (
        <Card className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-6 text-sm">
            <div>
              <p className="text-xs text-text-muted">Creado</p>
              <p className="text-text-secondary">{fmt(project.createdAt)}</p>
            </div>
            <div>
              <p className="text-xs text-text-muted">Último update a cliente</p>
              <p className="text-text-secondary">{fmt(project.lastClientUpdateAt)}</p>
            </div>
            <div>
              <p className="text-xs text-text-muted">Próximo update</p>
              {overdue ? (
                <Badge tone="danger">{overdueBy(project, now)}</Badge>
              ) : (
                <p className="text-text-secondary">{fmt(project.nextClientUpdateDueAt)}</p>
              )}
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onComplete}>
              Marcar como terminado
            </Button>
            <Button variant="primary" onClick={onMarkClientUpdateSent}>
              Marcar update enviado
            </Button>
          </div>
        </Card>
      )}

      <Card>
        <ProjectForm project={project} onSubmit={onSave} onCancel={() => {}} embedded />
      </Card>
    </div>
  );
}
