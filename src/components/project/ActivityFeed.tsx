import { Card, CardTitle, EmptyState } from "@/components/ui/Card";
import { api } from "@/lib/api";
import { STATUS_LABELS } from "@/lib/constants";
import { formatDate } from "@/lib/dates";
import { useAsync } from "@/lib/useAsync";
import { useLocale, useMoney } from "@/stores/prefsStore";
import { useProjectsStore } from "@/stores/projectsStore";
import type { Activity, ProjectStatus } from "@/lib/types";

const REMINDERS: Record<string, string> = {
  client_update_sent: "Update enviado al cliente",
  client_update_due: "Update pendiente",
  client_update_overdue: "Update vencido",
  focus_session_complete: "Sesión de enfoque terminada",
  hourly_focus: "Recordatorio",
};

export function ActivityFeed({ projectId }: { projectId: string }) {
  const version = useProjectsStore((s) => s.version);
  const { data = [] } = useAsync(() => api.projects.activity(projectId), [projectId, version]);
  const money = useMoney();
  const locale = useLocale();

  function describe(a: Activity) {
    switch (a.kind) {
      case "status":
        return `Estado: ${STATUS_LABELS[a.detail as ProjectStatus] ?? a.detail}`;
      case "step":
        return `Paso hecho: ${a.detail}`;
      case "payment":
        return `Pago: ${money(a.amount ?? 0, a.detail)}`;
      case "reminder":
        return REMINDERS[a.detail] ?? a.detail;
      default:
        return "Proyecto creado";
    }
  }

  return (
    <Card>
      <CardTitle>Actividad</CardTitle>
      {data.length === 0 ? (
        <EmptyState title="Sin actividad todavía." />
      ) : (
        <ol className="flex max-h-72 flex-col gap-2 overflow-y-auto border-l border-bg-3 pl-3">
          {data.map((a) => (
            <li key={`${a.kind}-${a.id}`}>
              <p className="text-sm">{describe(a)}</p>
              <p className="text-xs text-text-muted">{formatDate(a.at, locale)}</p>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
