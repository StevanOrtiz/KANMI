import { t } from "@/lib/i18n";
/** App-wide layers: splash, reminder alarm, quick capture and update banner. */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Overlay";
import { api } from "@/lib/api";
import { isTauri, onBackend } from "@/lib/platform";

const SPLASH_KEY = "kanmi-splash-shown";
const SPLASH_MS = 1500;

/** Only on the first open of the session, and never for longer than 1.5 s. */
export function BootSplash() {
  const [visible, setVisible] = useState(() => !sessionStorage.getItem(SPLASH_KEY));
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (!visible) return;
    sessionStorage.setItem(SPLASH_KEY, "1");
    void audio.current?.play().catch(() => {});
    const timer = setTimeout(() => setVisible(false), SPLASH_MS);
    return () => clearTimeout(timer);
  }, [visible]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          className="fixed inset-0 z-[200] flex flex-col items-center justify-center gap-6 bg-bg-0"
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
        >
          <audio ref={audio} src="/audio/boot.mp3" />
          <motion.img
            src="/logo.png"
            alt=""
            className="h-28 w-28"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: [0.97, 1.03, 0.97] }}
            transition={{ scale: { duration: 2.4, repeat: Infinity, ease: "easeInOut" } }}
          />
          <p className="text-sm font-semibold uppercase tracking-[0.35em]">KANMI</p>
          <Button variant="ghost" onClick={() => setVisible(false)} autoFocus>
            {t("Saltar")}
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Stays until acknowledged, which also stops the alarm in the backend. */
export function ReminderOverlay() {
  const [visible, setVisible] = useState(false);
  useEffect(() => onBackend("reminder:triggered", () => setVisible(true)), []);

  function acknowledge() {
    setVisible(false);
    void api.reminders.acknowledgeActive().catch(() => {});
  }

  return (
    <Modal open={visible} onClose={acknowledge} label={t("Recordatorio")}>
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="text-4xl">⏰</span>
        <h2 className="text-lg font-semibold">{t("Tenés pendientes esperando")}</h2>
        <p className="text-sm text-text-secondary">
          {t("Revisá las entregas cercanas y los proyectos sin movimiento.")}
        </p>
        <Button variant="danger" onClick={acknowledge} className="w-full">
          {t("Ya lo vi")}
        </Button>
      </div>
    </Modal>
  );
}

/** Text only: the note is classified later from Inicio. */
export function QuickCaptureModal({ onSaved }: { onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const show = () => {
      setText("");
      setSaved(false);
      setOpen(true);
    };
    if (isTauri) return onBackend("quickcapture:open", show);
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.code === "Space") {
        e.preventDefault();
        show();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    try {
      await api.quickCapture.add(text);
    } catch {
      return; // keep the text so it isn't lost
    }
    setSaved(true);
    onSaved();
    setTimeout(() => setOpen(false), 1400);
  }

  return (
    <Modal open={open} onClose={() => setOpen(false)} label={t("Captura rápida")}>
      {saved ? (
        <div role="status">
          <p className="text-sm font-medium text-success">{t("Guardado en la bandeja ✓")}</p>
          <p className="mt-1 text-xs text-text-muted">
            {t("Clasificalo después desde Inicio (tecla 1).")}
          </p>
        </div>
      ) : (
        <form onSubmit={submit}>
          <input
            autoFocus
            aria-label={t("Nota rápida")}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("Anotá la idea y seguí con lo tuyo...")}
            className="w-full bg-transparent text-sm outline-none placeholder:text-text-muted"
          />
          <p className="mt-2 text-xs text-text-muted">
            {t("Enter para guardar · Esc para cerrar")}
          </p>
        </form>
      )}
    </Modal>
  );
}

/** Nothing is installed until the user says so. */
export function UpdateBanner() {
  const [version, setVersion] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  useEffect(() => onBackend<string>("update:available", setVersion), []);

  if (!version) return null;
  return (
    <div
      role="status"
      className="no-print flex items-center justify-between gap-3 border-b border-bg-3 bg-accent-muted px-6 py-2 text-sm"
    >
      <span>
        {t("Hay una versión nueva (")}
        {version}).
      </span>
      <span className="flex gap-2">
        <Button
          variant="primary"
          disabled={installing}
          onClick={() => {
            setInstalling(true);
            api.app.installUpdate().catch(() => setInstalling(false));
          }}
        >
          {installing ? t("Instalando...") : t("Instalar ahora")}
        </Button>
        <Button variant="ghost" onClick={() => setVersion(null)}>
          {t("Más tarde")}
        </Button>
      </span>
    </div>
  );
}
