import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Card } from "@/components/Card";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Skeleton } from "@/components/Skeleton";
import { InboxCard } from "@/components/InboxCard";
import { DueIndicator } from "@/components/DueIndicator";
import { useProjectsStore } from "@/stores/projectsStore";
import { useNow } from "@/lib/useNow";
import { api } from "@/lib/api";
import {
  computeMoney,
  daysUntilDue,
  isOverdue,
  upcomingDeliveries,
  weeklyCheckInStreak,
} from "@/lib/dashboard";
import type { Project, ReminderLogEntry } from "@/lib/types";
import { STATUS_LABELS } from "@/lib/constants";

const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "USD" });
const dateFmt = new Intl.DateTimeFormat("es-MX", { day: "2-digit", month: "short" });

export function ResumenPage() {
  const { projects, loading, fetchAll, markClientUpdateSent } = useProjectsStore();
  const [reminders, setReminders] = useState<ReminderLogEntry[]>([]);
  const now = useNow(30_000);

  useEffect(() => {
    fetchAll();
    api.reminders.list(100).then(setReminders);
  }, [fetchAll]);

  const overdue = projects.filter((p) => isOverdue(p, now));
  const dueSoonList = projects
    .map((p) => ({ project: p, days: daysUntilDue(p, now) }))
    .filter((x): x is { project: Project; days: number } => x.days !== null)
    .sort((a, b) => a.days - b.days)
    .slice(0, 6);
  const deliveries = upcomingDeliveries(projects);
  const { collected, pending } = computeMoney(projects);
  const streak = weeklyCheckInStreak(reminders, now);

  async function handleMarkSeen(id: string) {
    await markClientUpdateSent(id);
    api.reminders.list(100).then(setReminders);
  }

  return (
    <div className="flex h-full flex-col gap-4 p-6">
      <h2 className="text-lg font-semibold text-text-primary">Resumen</h2>

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Card>
          <p className="text-xs text-text-muted">Updates vencidos</p>
          {loading ? (
            <Skeleton className="mt-2 h-8 w-12" />
          ) : (
            <p className="mt-2 text-2xl font-semibold text-text-primary">
              {overdue.length}
            </p>
          )}
          {overdue.length > 0 && (
            <Badge tone="danger" className="mt-3">
              Requiere atención
            </Badge>
          )}
        </Card>
        <Card>
          <p className="text-xs text-text-muted">Próxima entrega</p>
          {loading ? (
            <Skeleton className="mt-2 h-8 w-20" />
          ) : deliveries[0] ? (
            <p className="mt-2 text-lg font-semibold text-text-primary">
              {dateFmt.format(new Date(deliveries[0].estimatedDeliveryDate!))}
            </p>
          ) : (
            <p className="mt-2 text-2xl font-semibold text-text-primary">—</p>
          )}
        </Card>
        <Card>
          <p className="text-xs text-text-muted">Pendiente por cobrar</p>
          {loading ? (
            <Skeleton className="mt-2 h-8 w-24" />
          ) : (
            <p className="mt-2 text-2xl font-semibold text-text-primary">
              {money.format(pending)}
            </p>
          )}
          <p className="mt-1 text-xs text-text-muted">
            {money.format(collected)} cobrado
          </p>
        </Card>
        <Card>
          <p className="text-xs text-text-muted">Racha de check-ins</p>
          {loading ? (
            <Skeleton className="mt-2 h-8 w-12" />
          ) : (
            <p className="mt-2 text-2xl font-semibold text-text-primary">
              {streak}/7 días
            </p>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Card>
          <h3 className="mb-3 text-sm font-semibold text-text-primary">
            Updates vencidos o por vencer
          </h3>
          {dueSoonList.length === 0 ? (
            <p className="text-sm text-text-muted">Todo al día. 🎉</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {dueSoonList.map(({ project: p, days }) => (
                <motion.li
                  key={p.id}
                  layout
                  className="flex items-center justify-between gap-3 rounded-lg bg-bg-2 px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-text-primary">{p.name}</p>
                    <DueIndicator days={days} className="mt-0.5" />
                  </div>
                  <Button
                    variant="secondary"
                    className="shrink-0 whitespace-nowrap"
                    onClick={() => handleMarkSeen(p.id)}
                  >
                    Marcar visto
                  </Button>
                </motion.li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h3 className="mb-3 text-sm font-semibold text-text-primary">
            Próximas entregas
          </h3>
          {deliveries.length === 0 ? (
            <p className="text-sm text-text-muted">No hay entregas próximas.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {deliveries.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-3 rounded-lg bg-bg-2 px-3 py-2"
                >
                  <div>
                    <p className="text-sm font-medium text-text-primary">{p.name}</p>
                    <p className="text-xs text-text-muted">{STATUS_LABELS[p.status]}</p>
                  </div>
                  <span className="text-xs text-text-secondary">
                    {dateFmt.format(new Date(p.estimatedDeliveryDate!))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <InboxCard />
    </div>
  );
}
