import { useEffect, useState } from "react";
import { Card } from "@/components/Card";
import { Label, TextInput } from "@/components/Field";
import { Toggle } from "@/components/Toggle";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { api } from "@/lib/api";
import { useUIStore, type AnimationIntensity } from "@/stores/uiStore";

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const DEFAULTS = {
  "reminders.enabled": "true",
  "reminders.interval_minutes": "60",
  "reminders.sound_enabled": "true",
  "reminders.volume": "0.8",
  "reminders.dnd_start": "",
  "reminders.dnd_end": "",
};

type SettingsKey = keyof typeof DEFAULTS;

const ANIMATION_OPTIONS: { value: AnimationIntensity; label: string; hint: string }[] = [
  { value: "full", label: "Completa", hint: "Todas las animaciones activas" },
  { value: "reduced", label: "Reducida", hint: "Menos movimiento, misma info" },
  { value: "off", label: "Apagada", hint: "Transiciones instantáneas" },
];

function BackupSection() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmPath, setConfirmPath] = useState<string | null>(null);

  async function handleExport() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const { save } = await import("@tauri-apps/plugin-dialog");
      const defaultName = `commission-suite-backup-${new Date().toISOString().slice(0, 10)}.zip`;
      const destination = await save({
        defaultPath: defaultName,
        filters: [{ name: "Backup", extensions: ["zip"] }],
      });
      if (!destination) return; // user cancelled
      const path = await api.backup.export(destination);
      setMessage(`Backup guardado en ${path}`);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handlePickRestoreFile() {
    setError(null);
    setMessage(null);
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const path = await open({
        multiple: false,
        filters: [{ name: "Backup", extensions: ["zip"] }],
      });
      if (!path || Array.isArray(path)) return;
      setConfirmPath(path);
    } catch (e) {
      setError(String(e));
    }
  }

  async function confirmRestore() {
    if (!confirmPath) return;
    setBusy(true);
    setError(null);
    try {
      await api.backup.import(confirmPath);
      setConfirmPath(null);
      setMessage("Backup restaurado. Recargando...");
      setTimeout(() => window.location.reload(), 1200);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex max-w-xl flex-col gap-4">
      <h3 className="text-sm font-semibold text-text-primary">Backup</h3>
      <p className="text-xs text-text-muted">
        El backup incluye todos tus proyectos, referencias, checklist e historial. Antes de
        restaurar, se guarda automáticamente una copia de seguridad del estado actual.
      </p>

      {!isTauri && (
        <p className="text-xs text-warning">
          Disponible solo en la app de escritorio, no en esta vista previa.
        </p>
      )}

      <div className="flex gap-2">
        <Button variant="secondary" onClick={handleExport} disabled={busy || !isTauri}>
          Descargar backup
        </Button>
        <Button variant="secondary" onClick={handlePickRestoreFile} disabled={busy || !isTauri}>
          Restaurar backup
        </Button>
      </div>

      {message && <p className="text-xs text-success">{message}</p>}
      {error && <p className="text-xs text-danger">{error}</p>}

      <Modal open={confirmPath !== null} onClose={() => setConfirmPath(null)}>
        <div className="flex w-[380px] max-w-full flex-col gap-3">
          <h3 className="text-base font-semibold text-text-primary">¿Restaurar este backup?</h3>
          <p className="text-sm text-text-secondary">
            Esto reemplaza todos tus datos actuales con los del backup elegido. Se guarda una
            copia de seguridad de lo que tenés ahora antes de sobrescribir, por si necesitás
            deshacerlo.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setConfirmPath(null)}>
              Cancelar
            </Button>
            <Button variant="danger" onClick={confirmRestore} disabled={busy}>
              Sí, restaurar
            </Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}

export function SettingsPage() {
  const [values, setValues] = useState<Record<SettingsKey, string>>(DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  const animationIntensity = useUIStore((s) => s.animationIntensity);
  const setAnimationIntensity = useUIStore((s) => s.setAnimationIntensity);

  useEffect(() => {
    api.settings.getAll().then((stored) => {
      setValues({ ...DEFAULTS, ...stored });
      setLoaded(true);
    });
  }, []);

  function set(key: SettingsKey, value: string) {
    setValues((v) => ({ ...v, [key]: value }));
    api.settings.set(key, value);
  }

  if (!loaded) {
    return (
      <div className="flex h-full flex-col gap-4 p-6">
        <h2 className="text-lg font-semibold text-text-primary">Settings</h2>
        <p className="text-sm text-text-muted">Cargando...</p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-4 p-6">
      <h2 className="text-lg font-semibold text-text-primary">Settings</h2>

      <Card className="flex max-w-xl flex-col gap-5">
        <h3 className="text-sm font-semibold text-text-primary">Recordatorios</h3>

        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-text-primary">Recordatorio horario activado</p>
            <p className="text-xs text-text-muted">
              Avisa (con sonido) cuando haya updates vencidos o checklist pendiente.
            </p>
          </div>
          <Toggle
            checked={values["reminders.enabled"] === "true"}
            onChange={(v) => set("reminders.enabled", String(v))}
          />
        </div>

        <div>
          <Label>Intervalo (minutos)</Label>
          <TextInput
            type="number"
            min={1}
            className="w-32"
            value={values["reminders.interval_minutes"]}
            onChange={(e) => set("reminders.interval_minutes", e.target.value)}
          />
        </div>

        <div className="flex items-center justify-between">
          <p className="text-sm text-text-primary">Sonido</p>
          <Toggle
            checked={values["reminders.sound_enabled"] === "true"}
            onChange={(v) => set("reminders.sound_enabled", String(v))}
          />
        </div>

        <div>
          <Label>Volumen</Label>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={values["reminders.volume"]}
            onChange={(e) => set("reminders.volume", e.target.value)}
            className="w-full accent-accent"
          />
        </div>

        <div>
          <Label>Horario "no molestar" (opcional)</Label>
          <div className="flex items-center gap-3">
            <TextInput
              type="time"
              value={values["reminders.dnd_start"]}
              onChange={(e) => set("reminders.dnd_start", e.target.value)}
              className="w-32"
            />
            <span className="text-xs text-text-muted">hasta</span>
            <TextInput
              type="time"
              value={values["reminders.dnd_end"]}
              onChange={(e) => set("reminders.dnd_end", e.target.value)}
              className="w-32"
            />
          </div>
          <p className="mt-1.5 text-xs text-text-muted">
            Deja ambos vacíos para desactivarlo. Soporta rangos que cruzan medianoche.
          </p>
        </div>
      </Card>

      <Card className="flex max-w-xl flex-col gap-3">
        <h3 className="text-sm font-semibold text-text-primary">Interfaz</h3>
        <div>
          <Label>Intensidad de animaciones</Label>
          <div className="flex gap-2">
            {ANIMATION_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => setAnimationIntensity(opt.value)}
                className={`flex-1 rounded-lg border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                  animationIntensity === opt.value
                    ? "border-accent bg-accent-muted text-text-primary"
                    : "border-bg-3 bg-bg-2 text-text-secondary hover:border-bg-4"
                }`}
              >
                <p className="font-medium">{opt.label}</p>
                <p className="text-[10px] text-text-muted">{opt.hint}</p>
              </button>
            ))}
          </div>
        </div>
      </Card>

      <BackupSection />
    </div>
  );
}
