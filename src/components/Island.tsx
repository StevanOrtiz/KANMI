import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { t } from "@/lib/i18n";
import { soft } from "@/lib/motion";
import { useNow } from "@/lib/useNow";
import { elapsedSeconds, useFocusStore } from "@/stores/focusStore";
import { useNavStore } from "@/stores/navStore";
import { useProjectsStore } from "@/stores/projectsStore";

const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * A small pill at the top that follows the focus timer through every section
 * and grows on hover to show the controls.
 */
export function Island() {
  const focus = useFocusStore();
  const section = useNavStore((s) => s.section);
  const name = useProjectsStore((s) => s.projects.find((p) => p.id === focus.projectId)?.name);
  const now = useNow(1000);
  const [open, setOpen] = useState(false);

  const running = focus.startedAt !== null;
  const active = running || (focus.banked > 0 && !focus.finished);
  const left = Math.max(focus.durationMin * 60 - elapsedSeconds(focus, now.getTime()), 0);

  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[150] flex justify-center">
      <AnimatePresence>
        {active && section !== "enfoque" && (
          <motion.div
            layout
            initial={{ opacity: 0, y: -28, scale: 0.7 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -28, scale: 0.7 }}
            transition={soft}
            onHoverStart={() => setOpen(true)}
            onHoverEnd={() => setOpen(false)}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            style={{ borderRadius: 999 }}
            className="pointer-events-auto flex items-center gap-3 border border-white/10 bg-black/75 py-2 pl-4 pr-2 text-white shadow-lg backdrop-blur-xl"
          >
            <motion.span
              layout
              aria-hidden
              className="h-2 w-2 rounded-full bg-success"
              animate={running ? { opacity: [1, 0.35, 1] } : { opacity: 0.4 }}
              transition={{ duration: 1.6, repeat: running ? Infinity : 0 }}
            />
            <motion.span layout="position" className="font-mono text-sm tabular-nums">
              {clock(left)}
            </motion.span>
            <AnimatePresence initial={false}>
              {open && (
                <motion.span
                  key="controls"
                  layout
                  initial={{ opacity: 0, width: 0 }}
                  animate={{ opacity: 1, width: "auto" }}
                  exit={{ opacity: 0, width: 0 }}
                  className="flex items-center gap-1 overflow-hidden whitespace-nowrap"
                >
                  {name && <span className="max-w-40 truncate text-xs text-white/60">{name}</span>}
                  <button
                    type="button"
                    onClick={() => (running ? focus.pause() : focus.start())}
                    className="cursor-pointer rounded-full bg-white/15 px-3 py-1 text-xs hover:bg-white/25"
                  >
                    {running ? t("Pausar") : t("Continuar")}
                  </button>
                  <button
                    type="button"
                    onClick={() => useNavStore.getState().go({ section: "enfoque" })}
                    className="cursor-pointer rounded-full px-3 py-1 text-xs text-white/70 hover:text-white"
                  >
                    {t("Enfoque")}
                  </button>
                </motion.span>
              )}
            </AnimatePresence>
            {!open && <span className="w-1" />}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
