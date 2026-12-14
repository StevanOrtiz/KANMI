import { t } from "@/lib/i18n";
import { useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { ClientRevenue, MonthlyRevenue } from "@/components/analytics/RevenueCharts";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle, EmptyState, KpiCard } from "@/components/ui/Card";
import { Segmented, TextInput } from "@/components/ui/Field";
import { api } from "@/lib/api";
import { DIFFICULTY_LABELS, SIZE_LABELS, STATUS_LABELS } from "@/lib/constants";
import { toDateString } from "@/lib/dates";
import { isTauri } from "@/lib/platform";
import { presetRange, type Preset } from "@/lib/ranges";
import { useAsync } from "@/lib/useAsync";
import { useMoney } from "@/stores/prefsStore";
import { useProjectsStore } from "@/stores/projectsStore";
import { toast } from "@/stores/toastStore";
import type { Analytics } from "@/lib/types";

const PRESETS: { value: Preset; label: string }[] = [
  { value: "month", label: "Este mes" },
  { value: "quarter", label: "Últimos 3 meses" },
  { value: "year", label: "Año" },
  { value: "custom", label: "Personalizado" },
];

function Distribution({
  title,
  buckets,
  labels,
}: {
  title: string;
  buckets: Analytics["byStatus"];
  labels: Record<string, string>;
}) {
  const max = Math.max(1, ...buckets.map((b) => b.count));
  return (
    <Card>
      <CardTitle>{title}</CardTitle>
      {buckets.length === 0 ? (
        <EmptyState title={t("Sin datos en este rango.")} />
      ) : (
        <ul className="flex flex-col gap-2">
          {buckets.map((b) => (
            <li key={b.key} className="text-xs">
              <div className="mb-1 flex justify-between">
                <span className="text-text-secondary">{t(labels[b.key] ?? b.key)}</span>
                <span className="font-medium">{b.count}</span>
              </div>
              <div className="h-1 rounded-full bg-bg-3">
                <div
                  className="h-full rounded-full bg-accent"
                  style={{ width: `${(b.count / max) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function AnaliticasPage() {
  const version = useProjectsStore((s) => s.version);
  const [preset, setPreset] = useState<Preset>("year");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const money = useMoney();
  const { from, to } =
    preset === "custom"
      ? { from: custom.from || null, to: custom.to || null }
      : presetRange(preset);
  const { data, error, loading, retry } = useAsync(
    () => api.stats.analytics(from, to),
    [from, to, version],
  );

  async function exportCsv() {
    const path = await save({
      defaultPath: `proyectos-${toDateString(new Date())}.csv`,
      filters: [{ name: "CSV", extensions: ["csv"] }],
    });
    if (!path) return;
    await api.stats.exportCsv(path, from, to, false);
    toast.success(t("CSV guardado"));
  }

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{t("Analíticas")}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented value={preset} options={PRESETS} onChange={setPreset} />
          {preset === "custom" && (
            <>
              <TextInput
                type="date"
                aria-label={t("Desde")}
                value={custom.from}
                onChange={(e) => setCustom({ ...custom, from: e.target.value })}
                className="w-36"
              />
              <TextInput
                type="date"
                aria-label={t("Hasta")}
                value={custom.to}
                onChange={(e) => setCustom({ ...custom, to: e.target.value })}
                className="w-36"
              />
            </>
          )}
          {isTauri && (
            <Button onClick={() => void exportCsv().catch(() => {})}>{t("Exportar CSV")}</Button>
          )}
        </div>
      </div>

      {error ? (
        <EmptyState title={error} action={<Button onClick={retry}>{t("Reintentar")}</Button>} />
      ) : !data ? (
        <p className="text-sm text-text-muted">{loading ? t("Cargando...") : ""}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <KpiCard label={t("Cobrado")} value={money(data.collected)} tone="success" />
            <KpiCard label={t("Facturado")} value={money(data.billed)} />
            <KpiCard label={t("Ticket promedio")} value={money(data.averageTicket)} />
            <KpiCard
              label={t("Tarifa por hora")}
              value={data.hourlyRate === null ? "—" : money(data.hourlyRate)}
              hint={data.hourlyRate === null ? t("Registrá tiempo en Enfoque") : undefined}
            />
          </div>

          <Card>
            <CardTitle>{t("Facturado y cobrado por mes")}</CardTitle>
            {data.revenueByMonth.length === 0 ? (
              <EmptyState title={t("Sin datos en este rango.")} />
            ) : (
              <MonthlyRevenue data={data.revenueByMonth} />
            )}
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardTitle>{t("Facturado por cliente (top 10)")}</CardTitle>
              {data.revenueByClient.length === 0 ? (
                <EmptyState title={t("Sin datos en este rango.")} />
              ) : (
                <ClientRevenue data={data.revenueByClient} />
              )}
            </Card>
            <Card>
              <CardTitle>{t("Tiempo de entrega")}</CardTitle>
              {data.deliverySample === 0 ? (
                <EmptyState title={t("Sin proyectos terminados con fecha en este rango.")} />
              ) : (
                <div className="flex gap-8 py-4">
                  <div>
                    <p className="text-xs text-text-muted">{t("Estimado promedio")}</p>
                    <p className="text-2xl font-semibold">{data.avgEstimatedDays?.toFixed(1)} d</p>
                  </div>
                  <div>
                    <p className="text-xs text-text-muted">{t("Real promedio")}</p>
                    <p className="text-2xl font-semibold">{data.avgActualDays?.toFixed(1)} d</p>
                  </div>
                </div>
              )}
            </Card>
            <Distribution title={t("Por estado")} buckets={data.byStatus} labels={STATUS_LABELS} />
            <Distribution
              title={t("Por dificultad")}
              buckets={data.byDifficulty}
              labels={DIFFICULTY_LABELS}
            />
            <Distribution title={t("Por tamaño")} buckets={data.bySize} labels={SIZE_LABELS} />
          </div>
        </>
      )}
    </div>
  );
}
