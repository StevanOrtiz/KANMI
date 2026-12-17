import { t } from "@/lib/i18n";
import { GamesCard } from "@/components/GamesCard";
import { InboxCard } from "@/components/InboxCard";
import { NowCard } from "@/components/NowCard";
import { KpiCard } from "@/components/ui/Card";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/useAsync";
import { useMoney } from "@/stores/prefsStore";
import { useProjectsStore } from "@/stores/projectsStore";

export function InicioPage() {
  const projects = useProjectsStore((s) => s.projects);
  const version = useProjectsStore((s) => s.version);
  const loaded = useProjectsStore((s) => s.loaded);
  const money = useMoney();

  const summary = useAsync(() => api.stats.money(), [version]);
  const streak = useAsync(() => api.stats.streak(), [version]);
  const steps = useAsync(
    () =>
      Promise.all(
        projects.filter((p) => p.status !== "completed").map((p) => api.checklist.list(p.id)),
      ).then((lists) => lists.flat()),
    [version],
  );

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">{t("Inicio")}</h2>
        <span className="text-xs text-text-muted">
          {t("Racha de updates:")} {streak.data ?? 0}
          {t("/7 días")}
        </span>
      </div>

      <NowCard projects={projects} steps={steps.data ?? []} loaded={loaded} />

      <div className="grid grid-cols-2 gap-4">
        <KpiCard
          label={t("Cobrado este mes")}
          value={
            <AnimatedNumber
              value={summary.data?.collectedThisMonth ?? 0}
              format={(n) => money(n)}
            />
          }
          tone="success"
        />
        <KpiCard
          label={t("Pendiente por cobrar")}
          value={<AnimatedNumber value={summary.data?.pending ?? 0} format={(n) => money(n)} />}
        />
      </div>

      <GamesCard />

      <InboxCard />
    </div>
  );
}
