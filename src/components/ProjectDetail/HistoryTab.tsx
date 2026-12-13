import { useEffect, useState } from "react";
import { Card } from "@/components/Card";
import { Badge } from "@/components/Badge";
import { api } from "@/lib/api";
import { STATUS_LABELS } from "@/lib/constants";
import type { ProjectStatusHistoryEntry, ReminderLogEntry } from "@/lib/types";

const dateTimeFmt = new Intl.DateTimeFormat("es-MX", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

type TimelineEntry =
  | { kind: "status"; at: string; entry: ProjectStatusHistoryEntry }
  | { kind: "update"; at: string; entry: ReminderLogEntry };

export function HistoryTab({ projectId }: { projectId: string }) {
  const [entries, setEntries] = useState<TimelineEntry[]>([]);

  useEffect(() => {
    Promise.all([api.history.list(projectId), api.reminders.list(500)]).then(
      ([history, reminders]) => {
        const statusEntries: TimelineEntry[] = history.map((entry) => ({
          kind: "status",
          at: entry.changedAt,
          entry,
        }));
        const updateEntries: TimelineEntry[] = reminders
          .filter((r) => r.projectId === projectId && r.type === "client_update_sent")
          .map((entry) => ({ kind: "update", at: entry.triggeredAt, entry }));

        setEntries(
          [...statusEntries, ...updateEntries].sort(
            (a, b) => new Date(b.at).getTime() - new Date(a.at).getTime(),
          ),
        );
      },
    );
  }, [projectId]);

  return (
    <Card>
      <h3 className="mb-4 text-sm font-semibold text-text-primary">Historial</h3>
      {entries.length === 0 ? (
        <p className="text-sm text-text-muted">Todavía no hay eventos registrados.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {entries.map((item) => (
            <li key={`${item.kind}-${item.entry.id}`} className="flex items-start gap-3">
              <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-accent" />
              <div className="flex-1">
                {item.kind === "status" ? (
                  <p className="text-sm text-text-primary">
                    Estado cambiado a{" "}
                    <Badge tone="accent">{STATUS_LABELS[item.entry.status]}</Badge>
                  </p>
                ) : (
                  <p className="text-sm text-text-primary">Update enviado al cliente</p>
                )}
                <p className="text-xs text-text-muted">{dateTimeFmt.format(new Date(item.at))}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
