import { t } from "@/lib/i18n";
import { Badge } from "@/components/ui/Badge";
import { Card, EmptyState } from "@/components/ui/Card";
import { daysUntil, formatDate, toDateString } from "@/lib/dates";
import { useLocale } from "@/stores/prefsStore";
import type { Project } from "@/lib/types";

const BUCKETS: [string, (days: number) => boolean][] = [
  ["Atrasado", (d) => d < 0],
  ["Hoy", (d) => d === 0],
  ["Mañana", (d) => d === 1],
  ["Esta semana", (d) => d > 1 && d <= 7],
  ["Próximas 2 semanas", (d) => d > 7 && d <= 14],
  ["Más adelante", (d) => d > 14],
];

export default function CalendarioView({
  projects,
  onOpen,
}: {
  projects: Project[];
  onOpen: (id: string) => void;
}) {
  const locale = useLocale();
  const entries = projects
    .filter((p) => p.status !== "completed")
    .flatMap((p) => [
      ...(p.estimatedDeliveryDate
        ? [{ project: p, date: p.estimatedDeliveryDate, kind: "Entrega" as const }]
        : []),
      ...(p.nextClientUpdateDueAt
        ? [
            {
              project: p,
              date: toDateString(new Date(p.nextClientUpdateDueAt)),
              kind: "Update" as const,
            },
          ]
        : []),
    ])
    .sort((a, b) => a.date.localeCompare(b.date));

  if (entries.length === 0) return <EmptyState title={t("No hay fechas próximas.")} />;

  return (
    <div className="flex flex-col gap-5">
      {BUCKETS.map(([title, matches]) => {
        const group = entries.filter((e) => matches(daysUntil(e.date)));
        if (group.length === 0) return null;
        return (
          <section key={title}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
              {t(title)}
            </h3>
            <div className="flex flex-col gap-2">
              {group.map((e) => (
                <button
                  key={`${e.project.id}-${e.kind}`}
                  type="button"
                  onClick={() => onOpen(e.project.id)}
                  className="cursor-pointer text-left"
                >
                  <Card className="flex items-center justify-between gap-3 py-2.5">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{e.project.name}</span>
                      <span className="block text-xs text-text-muted">{e.project.client}</span>
                    </span>
                    <span className="flex items-center gap-2 text-xs text-text-secondary">
                      <Badge tone={e.kind === "Entrega" ? "success" : "accent"}>{t(e.kind)}</Badge>
                      {formatDate(e.date, locale, {
                        weekday: "short",
                        day: "2-digit",
                        month: "short",
                      })}
                    </span>
                  </Card>
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
