import { useEffect, useMemo } from "react";
import { motion } from "framer-motion";
import { Card } from "@/components/Card";
import { Badge } from "@/components/Badge";
import { DueIndicator } from "@/components/DueIndicator";
import { useProjectsStore } from "@/stores/projectsStore";
import { STATUS_LABELS } from "@/lib/constants";
import { daysUntilDue } from "@/lib/dashboard";
import { useNow } from "@/lib/useNow";
import type { Project } from "@/lib/types";

const dateFmt = new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "2-digit", month: "short" });

type TimelineKind = "delivery" | "update";

interface TimelineEntry {
  project: Project;
  date: Date;
  kind: TimelineKind;
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Buckets by calendar day, not by a raw 24h/48h/etc. time delta — otherwise
 * "tomorrow at this exact time minus a few seconds" (very likely, given
 * rendering happens a moment after "now" is captured) falls just short of
 * 24h and reads as "Hoy" instead of "Mañana". */
function bucketFor(date: Date, now: Date): string {
  const diffDays = Math.round((startOfDay(date) - startOfDay(now)) / 86_400_000);
  if (diffDays < 0) return "Atrasado";
  if (diffDays === 0) return "Hoy";
  if (diffDays === 1) return "Mañana";
  if (diffDays <= 7) return "Esta semana";
  if (diffDays <= 14) return "Próximas 2 semanas";
  return "Más adelante";
}

const BUCKET_ORDER = ["Atrasado", "Hoy", "Mañana", "Esta semana", "Próximas 2 semanas", "Más adelante"];

export function CalendarioPage() {
  const { projects, fetchAll } = useProjectsStore();
  const now = useNow(60_000);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const grouped = useMemo(() => {
    const entries: TimelineEntry[] = [];
    for (const p of projects) {
      if (p.status === "completed") continue;
      if (p.estimatedDeliveryDate) {
        entries.push({ project: p, date: new Date(p.estimatedDeliveryDate), kind: "delivery" });
      }
      if (p.nextClientUpdateDueAt) {
        entries.push({ project: p, date: new Date(p.nextClientUpdateDueAt), kind: "update" });
      }
    }
    entries.sort((a, b) => a.date.getTime() - b.date.getTime());

    const buckets = new Map<string, TimelineEntry[]>();
    for (const entry of entries) {
      const bucket = bucketFor(entry.date, now);
      if (!buckets.has(bucket)) buckets.set(bucket, []);
      buckets.get(bucket)!.push(entry);
    }
    return BUCKET_ORDER.filter((b) => buckets.has(b)).map((b) => ({ bucket: b, entries: buckets.get(b)! }));
  }, [projects, now]);

  return (
    <div className="flex h-full flex-col gap-4 p-6">
      <h2 className="text-lg font-semibold text-text-primary">Calendario</h2>
      <p className="text-sm text-text-muted">Entregas y updates a cliente, en orden.</p>

      {grouped.length === 0 ? (
        <p className="text-sm text-text-muted">No hay fechas próximas.</p>
      ) : (
        <div className="flex flex-col gap-6">
          {grouped.map(({ bucket, entries }) => (
            <div key={bucket}>
              <h3
                className={`mb-2 text-xs font-semibold uppercase tracking-wide ${
                  bucket === "Atrasado" ? "text-danger" : "text-text-muted"
                }`}
              >
                {bucket}
              </h3>
              <div className="relative flex flex-col gap-2 border-l border-bg-3 pl-4">
                {entries.map((entry, i) => (
                  <motion.div
                    key={`${entry.project.id}-${entry.kind}`}
                    layout
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.02 }}
                    className="relative"
                  >
                    <span
                      className={`absolute -left-[21px] top-2 h-2.5 w-2.5 rounded-full ${
                        entry.kind === "delivery" ? "bg-success" : "bg-accent"
                      }`}
                    />
                    <Card className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-text-primary">
                          {entry.project.name}
                        </p>
                        <p className="text-xs text-text-muted">
                          {entry.project.client} · {STATUS_LABELS[entry.project.status]}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge tone={entry.kind === "delivery" ? "success" : "accent"}>
                          {entry.kind === "delivery" ? "Entrega" : "Update"}
                        </Badge>
                        <span className="text-xs text-text-secondary">{dateFmt.format(entry.date)}</span>
                        {entry.kind === "update" &&
                          (() => {
                            const days = daysUntilDue(entry.project, now);
                            return days !== null ? <DueIndicator days={days} /> : null;
                          })()}
                      </div>
                    </Card>
                  </motion.div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
