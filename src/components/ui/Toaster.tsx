import { AnimatePresence, motion } from "framer-motion";
import { Button } from "@/components/ui/Button";
import { useToastStore } from "@/stores/toastStore";

export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  if (toasts.length === 0) return null;

  return (
    // One glass panel for the whole stack keeps the blur layers few.
    <div
      aria-live="polite"
      className="glass-strong no-print fixed bottom-4 right-4 z-[120] flex w-80 flex-col rounded-2xl p-1 shadow-xl"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
            className="rounded-xl px-3 py-2.5"
          >
            <div className="flex items-start gap-2">
              <span className={t.kind === "error" ? "text-danger" : "text-success"}>
                {t.kind === "error" ? "⚠" : "✓"}
              </span>
              <p className="min-w-0 flex-1 text-sm">{t.message}</p>
              <button
                type="button"
                aria-label="Cerrar aviso"
                onClick={() => dismiss(t.id)}
                className="cursor-pointer text-text-muted hover:text-text-primary"
              >
                ✕
              </button>
            </div>
            {(t.retry || t.undo || t.detail) && (
              <div className="mt-2 flex justify-end gap-1">
                {t.detail && (
                  <Button
                    variant="ghost"
                    className="px-2 py-1 text-xs"
                    onClick={() => void navigator.clipboard.writeText(t.detail!)}
                  >
                    Copiar detalle
                  </Button>
                )}
                {t.retry && (
                  <Button
                    className="px-2 py-1 text-xs"
                    onClick={() => {
                      dismiss(t.id);
                      t.retry!();
                    }}
                  >
                    Reintentar
                  </Button>
                )}
                {t.undo && (
                  <Button
                    className="px-2 py-1 text-xs"
                    onClick={() => {
                      dismiss(t.id);
                      t.undo!();
                    }}
                  >
                    Deshacer
                  </Button>
                )}
              </div>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
