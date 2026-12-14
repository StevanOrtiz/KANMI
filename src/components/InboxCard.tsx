import { t } from "@/lib/i18n";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle, EmptyState } from "@/components/ui/Card";
import { Select } from "@/components/ui/Field";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/dates";
import { useAsync } from "@/lib/useAsync";
import { useNavStore } from "@/stores/navStore";
import { useLocale, usePrefsStore } from "@/stores/prefsStore";
import { useProjectsStore } from "@/stores/projectsStore";
import { toast } from "@/stores/toastStore";
import { RULES } from "@/lib/constants";
import type { QuickCapture } from "@/lib/types";

export function InboxCard() {
  const projects = useProjectsStore((s) => s.projects);
  const version = useProjectsStore((s) => s.version);
  const locale = useLocale();
  const openProject = useNavStore((s) => s.openProject);
  const { data: captures = [], retry } = useAsync(() => api.quickCapture.list(), [version]);
  const open = projects.filter((p) => p.status !== "completed");

  /** The note is resolved only if the step or project was really created. */
  async function run(action: () => Promise<unknown>, message: string) {
    try {
      await action();
      toast.success(message);
      await useProjectsStore.getState().refresh();
    } catch {
      /* toast already shown; the note stays in the inbox */
    }
    retry();
  }

  function toProject(capture: QuickCapture) {
    void run(async () => {
      const project = await api.projects.create({
        name: capture.text.slice(0, 80),
        client: t("Sin cliente"),
        mapType: "",
        visualStyle: "",
        size: "medium",
        difficulty: "medium",
        status: "waiting_payment",
        priority: "medium",
        clientUpdateIntervalDays: 3,
        totalPrice: 0,
        upfrontPercent: RULES.defaultUpfrontPercent,
        currency: usePrefsStore.getState().prefs["general.currency"],
        exchangeRate: 1,
        estimatedDeliveryDate: null,
        shortDescription: capture.text,
        clientContact: null,
      });
      await api.quickCapture.classify(capture.id, project.id, false);
      openProject(project.id);
      useNavStore.getState().openEditor(project.id);
    }, t("Proyecto creado desde la nota"));
  }

  return (
    <Card>
      <CardTitle>
        {t("Bandeja")} {captures.length > 0 && `(${captures.length})`}
      </CardTitle>
      {captures.length === 0 ? (
        <EmptyState title={t("Sin notas. Anotá una con Ctrl+Shift+Espacio.")} />
      ) : (
        <ul className="flex flex-col gap-2">
          {captures.map((c) => (
            <li
              key={c.id}
              className="flex flex-wrap items-center gap-2 rounded-lg bg-bg-2 px-3 py-2"
            >
              <div className="min-w-48 flex-1">
                <p className="break-words text-sm">{c.text}</p>
                <p className="text-xs text-text-muted">{formatDate(c.createdAt, locale)}</p>
              </div>
              <Button onClick={() => toProject(c)}>{t("Convertir en proyecto")}</Button>
              <Select
                aria-label={t("Agregar a proyecto")}
                className="w-48"
                value=""
                onChange={(e) => {
                  const projectId = e.target.value;
                  void run(
                    () => api.quickCapture.classify(c.id, projectId, true),
                    t("Agregado como paso del proyecto"),
                  );
                }}
              >
                <option value="" disabled>
                  {t("Agregar a proyecto...")}
                </option>
                {open.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
              <Button
                variant="ghost"
                onClick={async () => {
                  await api.quickCapture.setDismissed(c.id, true);
                  retry();
                  toast.success(t("Nota descartada"), {
                    duration: 8000,
                    undo: () => void api.quickCapture.setDismissed(c.id, false).then(retry),
                  });
                }}
              >
                {t("Descartar")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
