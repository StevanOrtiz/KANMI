import { t, translate } from "@/lib/i18n";
import { AnimatePresence, motion } from "framer-motion";
import { Button } from "@/components/ui/Button";
import { soft } from "@/lib/motion";
import { useToastStore } from "@/stores/toastStore";

export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  return (
    // One glass panel for the whole stack keeps the blur layers few.
    <AnimatePresence>
      {toasts.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.96 }}
          transition={soft}
          aria-live="polite"
          className="glass-strong no-print fixed bottom-4 right-4 z-[120] flex w-80 flex-col p-1"
        >
          <AnimatePresence initial={false}>
            {toasts.map((item) => (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0 }}
                className="rounded-xl px-3 py-2.5"
              >
                <div className="flex items-start gap-2">
                  <span className={item.kind === "error" ? "text-danger" : "text-success"}>
                    {item.kind === "error" ? "⚠" : "✓"}
                  </span>
                  <p className="min-w-0 flex-1 text-sm">{translate(item.message)}</p>
                  <button
                    type="button"
                    aria-label={t("Cerrar aviso")}
                    onClick={() => dismiss(item.id)}
                    className="cursor-pointer text-text-muted hover:text-text-primary"
                  >
                    ✕
                  </button>
                </div>
                {(item.retry || item.undo || item.detail) && (
                  <div className="mt-2 flex justify-end gap-1">
                    {item.detail && (
                      <Button
                        variant="ghost"
                        className="px-2 py-1 text-xs"
                        onClick={() => void navigator.clipboard.writeText(item.detail!)}
                      >
                        {t("Copiar detalle")}
                      </Button>
                    )}
                    {item.retry && (
                      <Button
                        className="px-2 py-1 text-xs"
                        onClick={() => {
                          dismiss(item.id);
                          item.retry!();
                        }}
                      >
                        {t("Reintentar")}
                      </Button>
                    )}
                    {item.undo && (
                      <Button
                        className="px-2 py-1 text-xs"
                        onClick={() => {
                          dismiss(item.id);
                          item.undo!();
                        }}
                      >
                        {t("Deshacer")}
                      </Button>
                    )}
                  </div>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
