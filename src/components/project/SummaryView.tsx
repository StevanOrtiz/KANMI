import { t } from "@/lib/i18n";
/** Read-only summary of one project, with quick actions. */
import { useEffect, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { ActivityFeed } from "@/components/project/ActivityFeed";
import { ChecklistCard } from "@/components/project/ChecklistCard";
import { PaymentsCard } from "@/components/project/PaymentsCard";
import { ReferencesGallery } from "@/components/project/ReferencesGallery";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle, EmptyState, KpiCard } from "@/components/ui/Card";
import { TextInput } from "@/components/ui/Field";
import { ConfirmDialog, Menu } from "@/components/ui/Overlay";
import { api } from "@/lib/api";
import { DIFFICULTY_LABELS, DIFFICULTY_TONES, STATUS_LABELS, STATUS_ORDER } from "@/lib/constants";
import { formatDate, relativeDays, toDateString } from "@/lib/dates";
import { isTauri } from "@/lib/platform";
import { projectSummary } from "@/lib/projectSummary";
import { useAsync } from "@/lib/useAsync";
import { useFocusStore } from "@/stores/focusStore";
import { useNavStore } from "@/stores/navStore";
import { useLocale, useMoney } from "@/stores/prefsStore";
import { useProjectsStore } from "@/stores/projectsStore";
import { toast } from "@/stores/toastStore";
import type { ChecklistItem, Project, ProjectInput } from "@/lib/types";

/** One-click edits, each with "Deshacer". */
async function quickEdit(project: Project, patch: Partial<ProjectInput>, message: string) {
  const store = useProjectsStore.getState();
  const { id, ...rest } = project;
  const input = rest as unknown as ProjectInput;
  try {
    await store.update(id, { ...input, ...patch });
  } catch {
    return;
  }
  toast.success(message, {
    duration: 8000,
    undo: () => void store.update(id, input),
  });
}

function TagEditor({ project }: { project: Project }) {
  const [text, setText] = useState("");
  const refresh = useProjectsStore((s) => s.refresh);
  const save = (tags: string[]) => api.projects.setTags(project.id, tags).then(refresh, () => {});
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {project.tags.map((tag) => (
        <Badge key={tag} tone="accent">
          {tag}
          <button
            type="button"
            aria-label={t("Quitar etiqueta {0}", tag)}
            onClick={() => void save(project.tags.filter((t) => t !== tag))}
            className="no-print cursor-pointer"
          >
            ✕
          </button>
        </Badge>
      ))}
      <form
        className="no-print"
        onSubmit={(e) => {
          e.preventDefault();
          const tag = text.trim();
          if (tag && !project.tags.includes(tag)) void save([...project.tags, tag]);
          setText("");
        }}
      >
        <TextInput
          aria-label={t("Agregar etiqueta")}
          placeholder={t("+ etiqueta")}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="w-28 py-0.5 text-xs"
        />
      </form>
    </span>
  );
}

export function SummaryView({ project }: { project: Project }) {
  const version = useProjectsStore((s) => s.version);
  const { refresh, setStatus, remove, markClientUpdateSent } = useProjectsStore.getState();
  const nav = useNavStore();
  const money = useMoney();
  const locale = useLocale();
  const [steps, setSteps] = useState<ChecklistItem[]>([]);
  const [editingDate, setEditingDate] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loaded = useAsync(() => api.checklist.list(project.id), [project.id, version]);
  useEffect(() => {
    if (loaded.data) setSteps(loaded.data);
  }, [loaded.data]);
  const time = useAsync(() => api.time.list(project.id), [project.id, version]);

  const summary = projectSummary(project, steps);
  const hours = (time.data ?? []).reduce((s, t) => s + t.seconds, 0) / 3600;
  const reload = () => void refresh().catch(() => {});

  async function markNext() {
    if (!summary.nextStep) return;
    await api.checklist.toggle(summary.nextStep.id);
    reload();
  }

  async function exportPdf() {
    // The print stylesheet leaves only this view; "Guardar como PDF" does the rest.
    window.print();
  }

  async function exportCsvBackup() {
    if (!isTauri) return;
    const path = await save({
      defaultPath: `proyectos-${toDateString(new Date())}.csv`,
      filters: [{ name: "CSV", extensions: ["csv"] }],
    });
    if (path)
      await api.stats
        .exportCsv(path, null, null, false)
        .then(() => toast.success(t("CSV guardado")));
  }

  const upfrontLabel = t(
    "Anticipo {0} %: {1}",
    project.upfrontPercent,
    money(project.upfrontPrice, project.currency),
  );

  return (
    <div data-hero className="flex flex-col gap-4 p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => nav.go({ section: "proyectos" })}
            className="no-print mb-1 cursor-pointer text-xs text-text-muted hover:text-text-primary"
          >
            {t("← Proyectos")}
          </button>
          <h2 className="text-xl font-semibold">{project.name}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-text-secondary">
            <span>{project.client}</span>
            <Menu
              label={t("Cambiar estado")}
              trigger={<Badge tone="accent">{t(STATUS_LABELS[project.status])} ▾</Badge>}
              items={STATUS_ORDER.map((s) => ({
                label: t(STATUS_LABELS[s]),
                onSelect: () => {
                  const before = project.status;
                  void setStatus(project.id, s).then(() =>
                    toast.success(t("Estado: {0}", t(STATUS_LABELS[s])), {
                      duration: 8000,
                      undo: () => void setStatus(project.id, before),
                    }),
                  );
                },
              }))}
            />
            <span className="text-text-muted">
              {t("Inicio {0}", formatDate(project.createdAt, locale))}
            </span>
            <Badge tone={DIFFICULTY_TONES[project.difficulty]}>
              {t(DIFFICULTY_LABELS[project.difficulty])}
            </Badge>
            <TagEditor project={project} />
          </div>
        </div>
        <div className="no-print flex items-center gap-2">
          <Button variant="primary" onClick={() => nav.openEditor(project.id)}>
            {t("Editar")}
          </Button>
          <Menu
            label={t("Más acciones")}
            trigger={
              <span className="block rounded-lg border border-bg-3 bg-bg-2 px-3 py-2 text-sm">
                ⋯
              </span>
            }
            items={[
              {
                label: t("Duplicar"),
                onSelect: () =>
                  void api.projects.duplicate(project.id).then(async (copy) => {
                    await refresh();
                    nav.openProject(copy.id);
                    toast.success(t("Proyecto duplicado"));
                  }),
              },
              project.status === "completed"
                ? { label: t("Reabrir"), onSelect: () => void setStatus(project.id, "in_progress") }
                : {
                    label: t("Archivar (terminado)"),
                    onSelect: () => void setStatus(project.id, "completed"),
                  },
              { label: t("Exportar resumen (PDF)"), onSelect: () => void exportPdf() },
              { label: t("Exportar lista (CSV)"), onSelect: () => void exportCsvBackup() },
              { label: t("Borrar"), danger: true, onSelect: () => setDeleting(true) },
            ]}
          />
        </div>
      </header>

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Card>
          <p className="text-xs text-text-muted">{t("Entrega")}</p>
          {editingDate ? (
            <TextInput
              autoFocus
              type="date"
              aria-label={t("Fecha de entrega")}
              defaultValue={project.estimatedDeliveryDate ?? ""}
              className="mt-1.5"
              onKeyDown={(e) => e.key === "Escape" && setEditingDate(false)}
              onBlur={(e) => {
                setEditingDate(false);
                const value = e.target.value || null;
                if (value !== project.estimatedDeliveryDate) {
                  void quickEdit(project, { estimatedDeliveryDate: value }, t("Fecha actualizada"));
                }
              }}
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingDate(true)}
              className={`mt-1.5 block cursor-pointer text-2xl font-semibold ${
                summary.deliveryTone === "danger"
                  ? "text-danger"
                  : summary.deliveryTone === "warning"
                    ? "text-warning"
                    : ""
              }`}
            >
              {formatDate(project.estimatedDeliveryDate, locale, {
                day: "2-digit",
                month: "short",
              })}
            </button>
          )}
          <p className="mt-1 text-xs text-text-muted">
            {summary.daysLeft === null || project.status === "completed"
              ? t("Clic para cambiar")
              : relativeDays(summary.daysLeft)}
          </p>
        </Card>
        <KpiCard
          label={t("Precio")}
          value={money(project.totalPrice, project.currency)}
          hint={upfrontLabel}
        />
        <KpiCard
          label={t("Cobrado")}
          value={money(summary.paid, project.currency)}
          tone={summary.fullyPaid ? "success" : "neutral"}
          hint={
            summary.fullyPaid
              ? t("Pagado completo")
              : t("Falta {0}", money(summary.pending, project.currency))
          }
        />
        <KpiCard
          label={t("Progreso")}
          value={t("{0} de {1}", summary.stepsDone, summary.stepsTotal)}
          hint={t("pasos")}
        >
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-bg-3">
            <div
              className="h-full bg-accent transition-[width]"
              style={{ width: `${summary.progress * 100}%` }}
            />
          </div>
        </KpiCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <Card className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-text-muted">{t("Próximo paso")}</p>
              <p className="text-base font-medium">
                {(summary.nextStep && t(summary.nextStep.label)) ??
                  (summary.stepsTotal ? t("Todo hecho 🎉") : t("Sin pasos"))}
              </p>
              <p className="mt-0.5 text-xs text-text-muted">
                {hours > 0
                  ? t(
                      "{0} h trabajadas · {1} por hora",
                      hours.toFixed(1),
                      money(project.totalPrice / hours, project.currency),
                    )
                  : t("Sin horas registradas")}
              </p>
            </div>
            <div className="no-print flex gap-2">
              <Button
                onClick={() => {
                  const focus = useFocusStore.getState();
                  focus.select(project.id, summary.nextStep?.id);
                  focus.start();
                  nav.go({ section: "enfoque" });
                }}
              >
                {t("Empezar")}
              </Button>
              {summary.nextStep && (
                <Button variant="primary" onClick={() => void markNext()}>
                  {t("Marcar hecho")}
                </Button>
              )}
            </div>
          </Card>
          <ChecklistCard projectId={project.id} items={steps} setItems={setSteps} reload={reload} />
          <ReferencesGallery
            key={project.id}
            projectId={project.id}
            active={nav.section === "proyectos" && nav.editor === null}
          />
        </div>
        <div className="flex flex-col gap-4">
          <Card>
            <CardTitle
              action={
                project.status !== "completed" && (
                  <Button
                    variant="ghost"
                    className="no-print py-1 text-xs"
                    onClick={() =>
                      void markClientUpdateSent(project.id).then(() =>
                        toast.success(t("Update registrado")),
                      )
                    }
                  >
                    {t("Envié update")}
                  </Button>
                )
              }
            >
              {t("Cliente")}
            </CardTitle>
            {project.shortDescription || project.clientContact ? (
              <>
                <p className="whitespace-pre-line text-sm">{project.shortDescription}</p>
                {project.clientContact && (
                  <p className="mt-2 text-xs text-text-muted">
                    {t("Contacto:")} {project.clientContact}
                  </p>
                )}
              </>
            ) : (
              <EmptyState
                title={t("Sin notas del cliente.")}
                action={
                  <Button onClick={() => nav.openEditor(project.id)}>{t("Agregar notas")}</Button>
                }
              />
            )}
          </Card>
          <PaymentsCard project={project} />
          <ActivityFeed projectId={project.id} />
        </div>
      </div>

      <ConfirmDialog
        open={deleting}
        title={t("¿Borrar “{0}”?", project.name)}
        body={t("Va a la papelera durante 30 días. Podés recuperarlo desde Ajustes.")}
        confirmLabel={t("Borrar proyecto")}
        onConfirm={async () => {
          await remove(project.id);
          nav.go({ section: "proyectos" });
        }}
        onClose={() => setDeleting(false)}
      />
    </div>
  );
}
