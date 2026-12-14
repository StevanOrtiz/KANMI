import { t } from "@/lib/i18n";
import { formatClock } from "@/components/Sidebar";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Segmented, Select } from "@/components/ui/Field";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/useAsync";
import { useNow } from "@/lib/useNow";
import { elapsedSeconds, useFocusStore } from "@/stores/focusStore";
import { useProjectsStore } from "@/stores/projectsStore";

const RADIUS = 90;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function FocusPage() {
  const projects = useProjectsStore((s) => s.projects);
  const version = useProjectsStore((s) => s.version);
  const focus = useFocusStore();
  const now = useNow(500);
  const steps = useAsync(
    () => (focus.projectId ? api.checklist.list(focus.projectId) : Promise.resolve([])),
    [focus.projectId, version],
  );

  const running = focus.startedAt !== null;
  const total = focus.durationMin * 60;
  const elapsed = Math.min(elapsedSeconds(focus, now.getTime()), total);

  return (
    <div className="flex flex-col items-center gap-4 p-6">
      <h2 className="self-start text-lg font-semibold">{t("Enfoque")}</h2>
      <Card className="flex w-full max-w-md flex-col items-center gap-5 p-6">
        <div className="flex w-full flex-col gap-3">
          <Field label={t("Proyecto")}>
            <Select value={focus.projectId} onChange={(e) => focus.select(e.target.value)}>
              <option value="">{t("Sin proyecto")}</option>
              {projects
                .filter((p) => p.status !== "completed")
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </Select>
          </Field>
          {focus.projectId && (
            <Field label={t("Paso")}>
              <Select
                value={focus.stepId}
                onChange={(e) => focus.select(focus.projectId, e.target.value)}
              >
                <option value="">{t("General")}</option>
                {(steps.data ?? [])
                  .filter((s) => !s.done)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {t(s.label)}
                    </option>
                  ))}
              </Select>
            </Field>
          )}
          {!running && (
            <Segmented
              value={String(focus.durationMin)}
              options={["15", "25", "45", "60"].map((m) => ({ value: m, label: `${m} min` }))}
              onChange={(m) => focus.setDuration(Number(m))}
            />
          )}
        </div>

        <div className="relative flex h-56 w-56 items-center justify-center">
          <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90" aria-hidden>
            <circle
              cx="100"
              cy="100"
              r={RADIUS}
              fill="none"
              stroke="var(--line)"
              strokeWidth="10"
            />
            <circle
              cx="100"
              cy="100"
              r={RADIUS}
              fill="none"
              stroke={focus.finished ? "var(--success)" : "var(--accent)"}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={CIRCUMFERENCE * (1 - elapsed / total)}
            />
          </svg>
          <div role="timer" className="absolute flex flex-col items-center">
            <span className="text-4xl font-semibold tabular-nums">
              {formatClock(total - elapsed)}
            </span>
            {focus.finished && (
              <span className="mt-1 text-xs text-success">{t("¡Sesión terminada!")}</span>
            )}
          </div>
        </div>

        <div className="flex gap-2">
          {running ? (
            <Button onClick={focus.pause}>{t("Pausar")}</Button>
          ) : (
            <Button variant="primary" onClick={focus.start}>
              {focus.banked > 0 && !focus.finished ? t("Continuar") : t("Empezar")}
            </Button>
          )}
          <Button variant="ghost" onClick={focus.reset}>
            {t("Reiniciar")}
          </Button>
        </div>
      </Card>
      <p className="max-w-md text-center text-xs text-text-muted">
        {t(
          "El tiempo se guarda en el proyecto al pausar o terminar. Podés cambiar de pantalla: el temporizador sigue en el menú.",
        )}
      </p>
    </div>
  );
}
