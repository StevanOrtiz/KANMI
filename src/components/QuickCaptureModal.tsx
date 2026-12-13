import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "@/lib/api";

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Mounted once at the app root. Opens on the global shortcut
 * (Ctrl+Shift+Space, registered in Rust) so an idea can get written down
 * without leaving whatever screen is currently open — classify it into a
 * project later from the Resumen inbox. In browser preview (no global
 * shortcut support) the same combo is bound locally so the flow stays
 * testable. */
export function QuickCaptureModal() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [saved, setSaved] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    if (isTauri) {
      import("@tauri-apps/api/event").then(({ listen }) => {
        listen("quickcapture:open", () => setOpen(true)).then((fn) => {
          unlisten = fn;
        });
      });
    } else {
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.ctrlKey && e.shiftKey && e.code === "Space") {
          e.preventDefault();
          setOpen(true);
        }
      };
      window.addEventListener("keydown", onKeyDown);
      unlisten = () => window.removeEventListener("keydown", onKeyDown);
    }
    return () => unlisten?.();
  }, []);

  useEffect(() => {
    if (open) {
      setText("");
      setSaved(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    await api.quickCapture.add(trimmed);
    setSaved(true);
    setTimeout(() => setOpen(false), 400);
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[90] flex items-start justify-center bg-black/50 pt-[20vh] backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setOpen(false)}
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        >
          <motion.form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 400, damping: 30 }}
            className="w-[440px] max-w-[90vw] rounded-2xl border border-accent/40 bg-bg-1 p-3 shadow-2xl"
          >
            <div className="flex items-center gap-2">
              <span className="text-accent">✎</span>
              <input
                ref={inputRef}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Anotá la idea y seguí con lo tuyo..."
                className="flex-1 bg-transparent text-sm text-text-primary outline-none placeholder:text-text-muted"
              />
            </div>
            <p className="mt-2 text-[10px] text-text-muted">
              {saved ? "Guardado ✓" : "Enter para guardar · Esc para cerrar"}
            </p>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
