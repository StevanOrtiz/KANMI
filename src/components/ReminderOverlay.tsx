import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Button } from "@/components/Button";
import { api } from "@/lib/api";

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Mounted once at the app root. Listens for the "reminder:triggered" event
 * the Rust background scheduler emits and blocks the UI with a modal that
 * won't go away — matching the sonido-persistente/reconocimiento-explícito
 * requirement — until the user clicks "Ya lo vi", which also stops the
 * looping alarm sound on the backend. No-op outside the real Tauri app. */
export function ReminderOverlay() {
  const [visible, setVisible] = useState(false);
  const [sinceMs, setSinceMs] = useState(0);
  const startRef = useRef<number>(0);

  useEffect(() => {
    if (!isTauri) return;
    let unlisten: (() => void) | undefined;
    import("@tauri-apps/api/event").then(({ listen }) => {
      listen("reminder:triggered", () => {
        startRef.current = Date.now();
        setSinceMs(0);
        setVisible(true);
      }).then((fn) => {
        unlisten = fn;
      });
    });
    return () => unlisten?.();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const id = setInterval(() => setSinceMs(Date.now() - startRef.current), 1000);
    return () => clearInterval(id);
  }, [visible]);

  async function acknowledge() {
    await api.reminders.acknowledgeActive?.();
    setVisible(false);
  }

  const seconds = Math.floor(sinceMs / 1000);
  // The longer it's been ignored, the more insistent the shake gets.
  const intensity = Math.min(seconds / 20, 1);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            className="flex w-[380px] max-w-[90vw] flex-col items-center gap-4 rounded-2xl border border-danger/40 bg-bg-1 p-8 text-center shadow-2xl"
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{
              scale: 1,
              opacity: 1,
              x: intensity > 0.3 ? [0, -intensity * 6, intensity * 6, 0] : 0,
            }}
            transition={{
              scale: { type: "spring", stiffness: 300, damping: 22 },
              x: { duration: 0.4, repeat: intensity > 0.3 ? Infinity : 0 },
            }}
          >
            <motion.span
              className="text-4xl"
              animate={{ scale: [1, 1.15, 1] }}
              transition={{ duration: 1, repeat: Infinity }}
            >
              ⏰
            </motion.span>
            <h2 className="text-lg font-semibold text-text-primary">
              Tenés pendientes esperando
            </h2>
            <p className="text-sm text-text-secondary">
              Hay updates vencidos o checklist sin terminar. Revisá tus proyectos.
            </p>
            <p className="text-xs text-text-muted">Sonando hace {seconds}s</p>
            <Button variant="danger" onClick={acknowledge} className="w-full">
              Ya lo vi
            </Button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
