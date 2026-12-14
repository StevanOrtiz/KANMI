import { t } from "@/lib/i18n";
import { InboxCard } from "@/components/InboxCard";
import { DueIndicator } from "@/components/DueIndicator";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle, EmptyState, KpiCard } from "@/components/ui/Card";
import { api } from "@/lib/api";
import { daysUntil, formatDate } from "@/lib/dates";
import { todayItems } from "@/lib/today";
import { useAsync } from "@/lib/useAsync";
import { useNavStore } from "@/stores/navStore";
import { useLocale, useMoney } from "@/stores/prefsStore";
import { useProjectsStore } from "@/stores/projectsStore";

export function InicioPage() {
  const projects = useProjectsStore((s) => s.projects);
  const version = useProjectsStore((s) => s.version);
  const loaded = useProjectsStore((s) => s.loaded);
  const { markClientUpdateSent, refresh } = useProjectsStore.getState();
  const { openProject, openEditor } = useNavStore.getState();
  const money = useMoney();
  const locale = useLocale();

  const summary = useAsync(() => api.stats.money(), [version]);
  const streak = useAsync(() => api.stats.streak(), [version]);
  const steps = useAsync(
    () =>
      Promise.all(
        projects.filter((p) => p.status !== "completed").map((p) => api.checklist.list(p.id)),
      ).then((lists) => lists.flat()),
    [version],
  );
  const items = todayItems(projects, steps.data ?? []);

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">{t("Inicio")}</h2>
        <span className="text-xs text-text-muted">
          {t("Racha de updates:")} {streak.data ?? 0}
          {t("/7 días")}
        </span>
      </div>

      <Card>
        <CardTitle>{t("Para hoy")}</CardTitle>
        {items.length === 0 ? (
          <EmptyState
            title={loaded ? t("Nada urgente. Todo al día.") : t("Cargando...")}
            action={
              loaded && projects.length === 0 ? (
                <Button variant="primary" onClick={() => openEditor("new")}>
                  {t("Crear el primer proyecto")}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {items.map((item) => (
              <li
                key={item.key}
                className="flex flex-wrap items-center gap-3 rounded-lg bg-bg-2 px-3 py-2"
              >
                <button
                  type="button"
                  onClick={() => openProject(item.project.id)}
                  className="min-w-0 flex-1 cursor-pointer text-left"
                >
                  <span className="block truncate text-sm font-medium">{item.title}</span>
                  <span className="block truncate text-xs text-text-muted">{item.subtitle}</span>
                </button>
                {item.date && (
                  <span className="flex items-center gap-2 text-xs text-text-secondary">
                    {formatDate(item.date, locale, { day: "2-digit", month: "short" })}
                    <DueIndicator days={daysUntil(item.date)} />
                  </span>
                )}
                {item.kind === "step" && (
                  <Button onClick={() => void api.checklist.toggle(item.stepId!).then(refresh)}>
                    {t("Marcar hecho")}
                  </Button>
                )}
                {item.kind === "update" && (
                  <Button onClick={() => void markClientUpdateSent(item.project.id)}>
                    {t("Envié update")}
                  </Button>
                )}
                {item.kind === "delivery" && (
                  <Button onClick={() => openProject(item.project.id)}>{t("Abrir")}</Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-4">
        <KpiCard
          label={t("Cobrado este mes")}
          value={money(summary.data?.collectedThisMonth ?? 0)}
          tone="success"
        />
        <KpiCard label={t("Pendiente por cobrar")} value={money(summary.data?.pending ?? 0)} />
      </div>

      <InboxCard />
    </div>
  );
}
