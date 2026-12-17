import { t } from "@/lib/i18n";
/** Right-hand drawer used to create and to edit a project. */
import { useEffect, useState } from "react";
import { PackPicker } from "@/components/PackPicker";
import { Button } from "@/components/ui/Button";
import { Field, Select, TextArea, TextInput } from "@/components/ui/Field";
import { ConfirmDialog, Drawer } from "@/components/ui/Overlay";
import { api } from "@/lib/api";
import {
  ACTIVE_STATUS_ORDER,
  CURRENCIES,
  DIFFICULTY_LABELS,
  PRIORITY_LABELS,
  RULES,
  SIZE_LABELS,
  STATUS_LABELS,
  STATUS_ORDER,
} from "@/lib/constants";
import { parseQuickProject } from "@/lib/quickAdd";
import { PACKS, PACK_PREFIX } from "@/lib/packs";
import { validateProject, type FieldErrors } from "@/lib/schema";
import { useNavStore } from "@/stores/navStore";
import { useMoney, usePrefsStore } from "@/stores/prefsStore";
import { useProjectsStore } from "@/stores/projectsStore";
import { toast } from "@/stores/toastStore";
import type { ChecklistTemplate, Project, ProjectInput } from "@/lib/types";

function toInput(project: Project | undefined, currency: string): ProjectInput {
  if (project) {
    return {
      name: project.name,
      client: project.client,
      mapType: project.mapType,
      visualStyle: project.visualStyle,
      size: project.size,
      difficulty: project.difficulty,
      status: project.status,
      priority: project.priority,
      clientUpdateIntervalDays: project.clientUpdateIntervalDays,
      totalPrice: project.totalPrice,
      upfrontPercent: project.upfrontPercent,
      currency: project.currency,
      exchangeRate: project.exchangeRate,
      estimatedDeliveryDate: project.estimatedDeliveryDate,
      shortDescription: project.shortDescription,
      clientContact: project.clientContact,
    };
  }
  return {
    name: "",
    client: "",
    mapType: "",
    visualStyle: "",
    size: "medium",
    difficulty: "medium",
    status: "waiting_payment",
    priority: "medium",
    clientUpdateIntervalDays: 3,
    totalPrice: 0,
    upfrontPercent: RULES.defaultUpfrontPercent,
    currency,
    exchangeRate: 1,
    estimatedDeliveryDate: null,
    shortDescription: null,
    clientContact: null,
  };
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

export function ProjectEditor() {
  const target = useNavStore((s) => s.editor);
  const openEditor = useNavStore((s) => s.openEditor);
  const openProject = useNavStore((s) => s.openProject);
  const project = useProjectsStore((s) => s.projects.find((p) => p.id === target));
  const clients = useProjectsStore((s) => s.projects);
  const { create, update } = useProjectsStore.getState();
  const baseCurrency = usePrefsStore((s) => s.prefs["general.currency"]);
  const money = useMoney();

  const [form, setForm] = useState<ProjectInput>(() => toInput(undefined, baseCurrency));
  const [initial, setInitial] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [templates, setTemplates] = useState<ChecklistTemplate[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [quick, setQuick] = useState("");
  const [saving, setSaving] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const open = target !== null;
  const creating = target === "new";

  // Reset only when the drawer opens, not on every background refresh.
  useEffect(() => {
    if (!target) return;
    const next = toInput(
      useProjectsStore.getState().projects.find((p) => p.id === target),
      usePrefsStore.getState().prefs["general.currency"],
    );
    setForm(next);
    setInitial(JSON.stringify(next));
    setErrors({});
    setTemplateId("");
    setQuick("");
    if (target === "new") void api.templates.list().then(setTemplates, () => {});
  }, [target]);

  function set<K extends keyof ProjectInput>(key: K, value: ProjectInput[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  const understood = quick.trim() ? parseQuickProject(quick) : null;

  /** Fills the form from the quick line; only what was recognised is touched. */
  function applyQuick() {
    if (!understood) return;
    setForm((f) => ({
      ...f,
      name: understood.name || f.name,
      client: understood.client || f.client,
      totalPrice: understood.totalPrice ?? f.totalPrice,
      estimatedDeliveryDate: understood.date ?? f.estimatedDeliveryDate,
      priority: understood.priority ?? f.priority,
    }));
    if (understood.packId) setTemplateId(PACK_PREFIX + understood.packId);
    setErrors({});
    setQuick("");
  }

  function close() {
    if (JSON.stringify(form) !== initial) setDiscarding(true);
    else openEditor(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = validateProject(form, project?.estimatedDeliveryDate);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      if (creating) {
        const created = await create(form, templateId || null);
        openEditor(null);
        openProject(created.id);
        toast.success(t("Proyecto creado"));
      } else if (target) {
        await update(target, form);
        openEditor(null);
        toast.success(t("Cambios guardados"));
      }
    } catch {
      /* the toast explains; the drawer keeps what was typed */
    } finally {
      setSaving(false);
    }
  }

  const clientNames = [...new Set(clients.map((p) => p.client))];
  const statuses = form.status === "completed" ? STATUS_ORDER : ACTIVE_STATUS_ORDER;

  return (
    <>
      <Drawer
        open={open}
        onClose={close}
        label={creating ? t("Nuevo proyecto") : t("Editar proyecto")}
      >
        <h2 className="px-5 pt-5 text-base font-semibold">
          {creating ? t("Nuevo proyecto") : t("Editar proyecto")}
        </h2>
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-5">
            <Section title={t("Básico")}>
              {creating && (
                <Field label={t("Línea rápida")}>
                  <TextInput
                    value={quick}
                    onChange={(e) => setQuick(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      applyQuick();
                    }}
                    placeholder={t("Mapa Volcán · Nova · 850 · viernes")}
                  />
                  <p className="mt-1 min-h-4 text-xs text-text-muted">
                    {understood
                      ? t(
                          "Entendí: {0}",
                          [
                            understood.packId &&
                              t(PACKS.find((p) => p.id === understood.packId)?.es ?? ""),
                            understood.name,
                            understood.client,
                            understood.totalPrice != null && String(understood.totalPrice),
                            understood.date,
                            understood.priority,
                          ]
                            .filter(Boolean)
                            .join(" · "),
                        ) +
                        " — " +
                        t("Enter para rellenar los campos")
                      : ""}
                  </p>
                </Field>
              )}
              <Field label={t("Nombre")} error={errors.name}>
                <TextInput
                  autoFocus
                  value={form.name}
                  onChange={(e) => set("name", e.target.value)}
                  placeholder={t("Isla Volcánica")}
                />
              </Field>
              <Field label={t("Cliente")} error={errors.client}>
                <TextInput
                  list="client-names"
                  value={form.client}
                  onChange={(e) => set("client", e.target.value)}
                  placeholder={t("@usuario")}
                />
              </Field>
              <datalist id="client-names">
                {clientNames.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("Estado")}>
                  <Select
                    value={form.status}
                    onChange={(e) => set("status", e.target.value as ProjectInput["status"])}
                  >
                    {statuses.map((s) => (
                      <option key={s} value={s}>
                        {t(STATUS_LABELS[s])}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t("Prioridad")}>
                  <Select
                    value={form.priority}
                    onChange={(e) => set("priority", e.target.value as ProjectInput["priority"])}
                  >
                    {Object.entries(PRIORITY_LABELS).map(([v, l]) => (
                      <option key={v} value={v}>
                        {t(l)}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              {creating && (
                <Field label={t("Tipo de encargo")}>
                  <PackPicker value={templateId} onChange={setTemplateId} />
                </Field>
              )}
              {creating && templates.length > 0 && (
                <Field label={t("Plantilla de pasos")}>
                  <Select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                    <option value="">{t("Por defecto")}</option>
                    {templates
                      .filter((tpl) => !tpl.id.startsWith(PACK_PREFIX))
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                  </Select>
                </Field>
              )}
            </Section>

            <Section title={t("Fechas")}>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("Entrega estimada")} error={errors.estimatedDeliveryDate}>
                  <TextInput
                    type="date"
                    value={form.estimatedDeliveryDate ?? ""}
                    onChange={(e) => set("estimatedDeliveryDate", e.target.value || null)}
                  />
                </Field>
                <Field label={t("Update al cliente cada")}>
                  <Select
                    value={form.clientUpdateIntervalDays}
                    onChange={(e) => set("clientUpdateIntervalDays", Number(e.target.value))}
                  >
                    {RULES.updateIntervals.map((d) => (
                      <option key={d} value={d}>
                        {d} {t("días")}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            </Section>

            <Section title={t("Dinero")}>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("Precio total")} error={errors.totalPrice}>
                  <TextInput
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.totalPrice || ""}
                    onChange={(e) => set("totalPrice", Number(e.target.value))}
                  />
                </Field>
                <Field label={t("Moneda")}>
                  <Select value={form.currency} onChange={(e) => set("currency", e.target.value)}>
                    {CURRENCIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </Select>
                </Field>
                <Field label={t("Anticipo (%)")} error={errors.upfrontPercent}>
                  <TextInput
                    type="number"
                    min={0}
                    max={100}
                    value={form.upfrontPercent}
                    onChange={(e) => set("upfrontPercent", Number(e.target.value))}
                  />
                </Field>
                {form.currency !== baseCurrency && (
                  <Field
                    label={t("1 {0} en {1}", form.currency, baseCurrency)}
                    error={errors.exchangeRate}
                  >
                    <TextInput
                      type="number"
                      min={0}
                      step="any"
                      value={form.exchangeRate || ""}
                      onChange={(e) => set("exchangeRate", Number(e.target.value))}
                    />
                  </Field>
                )}
              </div>
              <p className="text-xs text-text-muted">
                {t("Anticipo:")}{" "}
                {money((form.totalPrice * form.upfrontPercent) / 100, form.currency)}
              </p>
            </Section>

            <Section title={t("Detalles")}>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("Dificultad")} error={errors.difficulty}>
                  <Select
                    value={form.difficulty}
                    onChange={(e) =>
                      set("difficulty", e.target.value as ProjectInput["difficulty"])
                    }
                  >
                    {Object.entries(DIFFICULTY_LABELS).map(([v, l]) => (
                      <option key={v} value={v}>
                        {t(l)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t("Tamaño")}>
                  <Select
                    value={form.size}
                    onChange={(e) => set("size", e.target.value as ProjectInput["size"])}
                  >
                    {Object.entries(SIZE_LABELS).map(([v, l]) => (
                      <option key={v} value={v}>
                        {t(l)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t("Tipo de trabajo")}>
                  <TextInput
                    value={form.mapType}
                    onChange={(e) => set("mapType", e.target.value)}
                  />
                </Field>
                <Field label={t("Estilo visual")}>
                  <TextInput
                    value={form.visualStyle}
                    onChange={(e) => set("visualStyle", e.target.value)}
                  />
                </Field>
              </div>
              <Field label={t("Contacto / forma de pago")}>
                <TextInput
                  value={form.clientContact ?? ""}
                  onChange={(e) => set("clientContact", e.target.value || null)}
                  placeholder={t("Discord, PayPal, etc.")}
                />
              </Field>
              <Field label={t("Notas")}>
                <TextArea
                  rows={4}
                  value={form.shortDescription ?? ""}
                  onChange={(e) => set("shortDescription", e.target.value || null)}
                />
              </Field>
            </Section>
          </div>
          <div className="flex justify-end gap-2 border-t border-bg-3 p-4">
            <Button variant="ghost" onClick={close}>
              {t("Cancelar")}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {creating ? t("Crear proyecto") : t("Guardar")}
            </Button>
          </div>
        </form>
      </Drawer>
      <ConfirmDialog
        open={discarding}
        title={t("¿Descartar cambios?")}
        body={t("Lo que escribiste en este formulario se va a perder.")}
        confirmLabel={t("Descartar")}
        onConfirm={() => openEditor(null)}
        onClose={() => setDiscarding(false)}
      />
    </>
  );
}
