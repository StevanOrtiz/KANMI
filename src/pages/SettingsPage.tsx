import { useState } from "react";
import { open as pickFile, save } from "@tauri-apps/plugin-dialog";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle, EmptyState } from "@/components/ui/Card";
import { Field, Segmented, Select, TextArea, TextInput, Toggle } from "@/components/ui/Field";
import { ConfirmDialog } from "@/components/ui/Overlay";
import { api } from "@/lib/api";
import { CURRENCIES, LOCALES } from "@/lib/constants";
import { formatDate, toDateString } from "@/lib/dates";
import { isTauri } from "@/lib/platform";
import { useAsync } from "@/lib/useAsync";
import { useLocale, usePrefsStore, type Prefs } from "@/stores/prefsStore";
import { useProjectsStore } from "@/stores/projectsStore";
import { toast } from "@/stores/toastStore";
import type { BackupPreview, ChecklistTemplate, Project } from "@/lib/types";

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="flex max-w-2xl flex-col gap-4">
      <CardTitle>{title}</CardTitle>
      {children}
    </Card>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-sm">{label}</p>
        {hint && <p className="text-xs text-text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function General() {
  const { prefs, set } = usePrefsStore();
  const info = useAsync(() => api.app.info(), []);
  return (
    <Group title="General">
      <Row label="Idioma y formato" hint="Cómo se muestran fechas y números">
        <Select
          aria-label="Idioma y formato"
          className="w-64"
          value={prefs["general.locale"]}
          onChange={(e) => set("general.locale", e.target.value)}
        >
          {LOCALES.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </Select>
      </Row>
      <Row label="Moneda base" hint="Los totales se convierten con la tasa de cada proyecto">
        <Select
          aria-label="Moneda base"
          className="w-32"
          value={prefs["general.currency"]}
          onChange={(e) => set("general.currency", e.target.value)}
        >
          {CURRENCIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
      </Row>
      <Row label="Abrir al arrancar Windows">
        <Toggle
          label="Abrir al arrancar Windows"
          checked={info.data?.autostart ?? false}
          onChange={(v) => void api.app.setAutostart(v).then(info.retry, () => {})}
        />
      </Row>
      <Row label="Tema">
        <Segmented<Prefs["ui.theme"]>
          value={prefs["ui.theme"]}
          options={[
            { value: "system", label: "Sistema" },
            { value: "light", label: "Claro" },
            { value: "dark", label: "Oscuro" },
          ]}
          onChange={(v) => set("ui.theme", v)}
        />
      </Row>
      <Row label="Efectos de vidrio" hint="Desactivalos si la app se siente lenta">
        <Toggle
          label="Efectos de vidrio"
          checked={prefs["ui.glass"] === "true"}
          onChange={(v) => set("ui.glass", v ? "true" : "false")}
        />
      </Row>
      <Row label="Animaciones">
        <Segmented<Prefs["ui.animation_intensity"]>
          value={prefs["ui.animation_intensity"]}
          options={[
            { value: "full", label: "Completas" },
            { value: "reduced", label: "Reducidas" },
            { value: "off", label: "Apagadas" },
          ]}
          onChange={(v) => set("ui.animation_intensity", v)}
        />
      </Row>
    </Group>
  );
}

const REMINDER_DEFAULTS: Record<string, string> = {
  "reminders.enabled": "true",
  "reminders.interval_minutes": "60",
  "reminders.days_before": "3",
  "reminders.stale_hours": "24",
  "reminders.sound_enabled": "true",
  "reminders.volume": "0.8",
  "reminders.dnd_start": "",
  "reminders.dnd_end": "",
};

function Reminders() {
  const [changes, setChanges] = useState<Record<string, string>>({});
  const stored = useAsync(() => api.settings.getAll(), []);
  const value = (key: string) => changes[key] ?? stored.data?.[key] ?? REMINDER_DEFAULTS[key];
  function set(key: string, next: string) {
    setChanges((c) => ({ ...c, [key]: next }));
    void api.settings.set(key, next).catch(() => {});
  }
  const number = (key: string, label: string, min: number) => (
    <Field label={label} className="w-44">
      <TextInput
        type="number"
        min={min}
        value={value(key)}
        onChange={(e) => set(key, e.target.value)}
      />
    </Field>
  );
  return (
    <Group title="Recordatorios">
      <Row
        label="Recordatorios activados"
        hint="Solo avisan si hay una entrega cerca o algo parado"
      >
        <Toggle
          label="Recordatorios activados"
          checked={value("reminders.enabled") === "true"}
          onChange={(v) => set("reminders.enabled", String(v))}
        />
      </Row>
      <div className="flex flex-wrap gap-3">
        {number("reminders.days_before", "Entrega en menos de (días)", 0)}
        {number("reminders.stale_hours", "Sin cambios hace (horas)", 1)}
        {number("reminders.interval_minutes", "Frecuencia (minutos)", 1)}
      </div>
      <Row label="Sonido">
        <Toggle
          label="Sonido"
          checked={value("reminders.sound_enabled") === "true"}
          onChange={(v) => set("reminders.sound_enabled", String(v))}
        />
      </Row>
      <Field label="Volumen">
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={value("reminders.volume")}
          onChange={(e) => set("reminders.volume", e.target.value)}
          className="w-full accent-accent"
        />
      </Field>
      <div className="flex flex-wrap gap-3">
        <Field label="No molestar desde" className="w-40">
          <TextInput
            type="time"
            value={value("reminders.dnd_start")}
            onChange={(e) => set("reminders.dnd_start", e.target.value)}
          />
        </Field>
        <Field label="hasta" className="w-40">
          <TextInput
            type="time"
            value={value("reminders.dnd_end")}
            onChange={(e) => set("reminders.dnd_end", e.target.value)}
          />
        </Field>
      </div>
    </Group>
  );
}

/** Turns a key press into the format Tauri expects, e.g. "Ctrl+Shift+Space". */
function accelerator(e: React.KeyboardEvent): string | null {
  const key = /^Key|^Digit/.test(e.code)
    ? e.code.replace(/^Key|^Digit/, "")
    : e.code === "Space" || /^F\d+$/.test(e.code)
      ? e.code
      : null;
  const modifiers = [
    e.ctrlKey && "Ctrl",
    e.altKey && "Alt",
    e.shiftKey && "Shift",
    e.metaKey && "Super",
  ].filter(Boolean);
  return key && modifiers.length > 0 ? [...modifiers, key].join("+") : null;
}

function Shortcuts() {
  const info = useAsync(() => api.app.info(), []);
  const [recording, setRecording] = useState(false);
  return (
    <Group title="Atajos">
      {info.data?.shortcutError && (
        <p role="alert" className="text-sm text-danger">
          {info.data.shortcutError}. Elegí otra combinación.
        </p>
      )}
      <Row label="Captura rápida" hint="Funciona aunque la app esté minimizada">
        <Button
          aria-label="Cambiar atajo de captura rápida"
          onClick={() => setRecording(true)}
          onBlur={() => setRecording(false)}
          onKeyDown={(e) => {
            if (!recording) return;
            e.preventDefault();
            if (e.key === "Escape") return setRecording(false);
            const shortcut = accelerator(e);
            if (!shortcut) return;
            setRecording(false);
            void api.app.setShortcut(shortcut).then(() => {
              toast.success(`Atajo cambiado a ${shortcut}`);
              info.retry();
            }, info.retry);
          }}
        >
          {recording ? "Presioná la combinación..." : (info.data?.shortcut ?? "...")}
        </Button>
      </Row>
      <p className="text-xs text-text-muted">
        Dentro de la app, presioná ? para ver todos los atajos.
      </p>
    </Group>
  );
}

function Templates() {
  const { data: templates = [], retry } = useAsync(() => api.templates.list(), []);
  const [draft, setDraft] = useState<{ id: string; name: string; items: string } | null>(null);

  const edit = (t?: ChecklistTemplate) =>
    setDraft({ id: t?.id ?? "", name: t?.name ?? "", items: t?.items.join("\n") ?? "" });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    try {
      await api.templates.save({
        ...draft,
        items: draft.items
          .split("\n")
          .map((i) => i.trim())
          .filter(Boolean),
      });
    } catch {
      return;
    }
    setDraft(null);
    retry();
    toast.success("Plantilla guardada");
  }

  return (
    <Group title="Plantillas de checklist">
      {templates.map((t) => (
        <Row key={t.id} label={t.name} hint={t.items.join(" · ")}>
          <span className="flex gap-1">
            <Button variant="ghost" onClick={() => edit(t)}>
              Editar
            </Button>
            <Button variant="ghost" onClick={() => void api.templates.remove(t.id).then(retry)}>
              Quitar
            </Button>
          </span>
        </Row>
      ))}
      {draft ? (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <Field label="Nombre">
            <TextInput
              autoFocus
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </Field>
          <Field label="Pasos (uno por línea)">
            <TextArea
              rows={6}
              value={draft.items}
              onChange={(e) => setDraft({ ...draft, items: e.target.value })}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDraft(null)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary">
              Guardar plantilla
            </Button>
          </div>
        </form>
      ) : (
        <Button className="self-start" onClick={() => edit()}>
          Nueva plantilla
        </Button>
      )}
    </Group>
  );
}

function Trash() {
  const version = useProjectsStore((s) => s.version);
  const refresh = useProjectsStore((s) => s.refresh);
  const { data: trashed = [], retry } = useAsync(() => api.projects.trash(), [version]);
  const [purging, setPurging] = useState<Project | null>(null);
  const locale = useLocale();
  return (
    <Group title="Papelera">
      {trashed.length === 0 && <EmptyState title="La papelera está vacía." />}
      {trashed.map((p) => (
        <Row
          key={p.id}
          label={p.name}
          hint={`Borrado el ${formatDate(p.deletedAt, locale)}. Se elimina a los 30 días.`}
        >
          <span className="flex gap-1">
            <Button onClick={() => void api.projects.restore(p.id).then(refresh).then(retry)}>
              Restaurar
            </Button>
            <Button variant="ghost" onClick={() => setPurging(p)}>
              Eliminar
            </Button>
          </span>
        </Row>
      ))}
      <ConfirmDialog
        open={!!purging}
        title={`¿Eliminar “${purging?.name}” para siempre?`}
        body="Se borran el proyecto, sus pagos, pasos y referencias. No se puede deshacer."
        confirmLabel="Eliminar para siempre"
        onConfirm={async () => {
          await api.projects.purge(purging!.id);
          await refresh();
          retry();
        }}
        onClose={() => setPurging(null)}
      />
    </Group>
  );
}

function Data() {
  const locale = useLocale();
  const [restore, setRestore] = useState<{ path: string; preview: BackupPreview } | null>(null);

  async function exportBackup() {
    const path = await save({
      defaultPath: `commission-suite-backup-${toDateString(new Date())}.zip`,
      filters: [{ name: "Backup", extensions: ["zip"] }],
    });
    if (!path) return;
    await api.backup.export(path);
    toast.success("Backup guardado");
  }

  async function pickBackup() {
    const path = await pickFile({ filters: [{ name: "Backup", extensions: ["zip"] }] });
    if (typeof path !== "string") return;
    setRestore({ path, preview: await api.backup.preview(path) });
  }

  return (
    <Group title="Datos">
      <p className="text-xs text-text-muted">
        Se guarda un backup automático por día (se conservan los últimos 14). Antes de restaurar
        también se guarda una copia del estado actual.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={!isTauri} onClick={() => void exportBackup().catch(() => {})}>
          Descargar backup
        </Button>
        <Button disabled={!isTauri} onClick={() => void pickBackup().catch(() => {})}>
          Restaurar backup
        </Button>
        <Button disabled={!isTauri} onClick={() => void api.app.openLogs().catch(() => {})}>
          Abrir carpeta de logs
        </Button>
      </div>
      <ConfirmDialog
        open={!!restore}
        title="¿Restaurar este backup?"
        body={
          restore
            ? `Backup del ${formatDate(restore.preview.exportedAt, locale)} con ${restore.preview.projects} proyectos. Reemplaza tus datos actuales.`
            : ""
        }
        confirmLabel="Sí, restaurar"
        onConfirm={async () => {
          await api.backup.import(restore!.path);
          toast.success("Backup restaurado. Recargando...");
          setTimeout(() => window.location.reload(), 1200);
        }}
        onClose={() => setRestore(null)}
      />
    </Group>
  );
}

function About() {
  const info = useAsync(() => api.app.info(), []);
  const [checking, setChecking] = useState(false);

  async function check() {
    setChecking(true);
    try {
      const version = await api.app.checkUpdate();
      if (!version) toast.success("Ya tenés la última versión");
      else {
        toast.success(`Hay una versión nueva: ${version}`, { duration: 15_000 });
        setAvailable(version);
      }
    } catch {
      /* toast already shown */
    } finally {
      setChecking(false);
    }
  }
  const [available, setAvailable] = useState<string | null>(null);

  return (
    <Group title="Acerca de">
      <Row label="Commission Suite" hint={`Versión ${info.data?.version ?? "..."}`}>
        {available ? (
          <Button variant="primary" onClick={() => void api.app.installUpdate().catch(() => {})}>
            Instalar {available}
          </Button>
        ) : (
          <Button disabled={checking} onClick={() => void check()}>
            {checking ? "Buscando..." : "Buscar actualizaciones"}
          </Button>
        )}
      </Row>
    </Group>
  );
}

export function SettingsPage() {
  return (
    <div className="flex flex-col gap-4 p-6">
      <h2 className="text-lg font-semibold">Ajustes</h2>
      <General />
      <Reminders />
      <Shortcuts />
      <Templates />
      <Data />
      <Trash />
      <About />
    </div>
  );
}
