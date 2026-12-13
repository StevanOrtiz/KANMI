import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Card } from "@/components/Card";
import { Button } from "@/components/Button";
import { Select } from "@/components/Field";
import { api } from "@/lib/api";
import { useProjectsStore } from "@/stores/projectsStore";
import type { QuickCapture } from "@/lib/types";

const dateTimeFmt = new Intl.DateTimeFormat("es-MX", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

export function InboxCard() {
  const { projects, fetchAll } = useProjectsStore();
  const [captures, setCaptures] = useState<QuickCapture[]>([]);

  useEffect(() => {
    fetchAll();
    refresh();
  }, [fetchAll]);

  function refresh() {
    api.quickCapture.list(false).then(setCaptures);
  }

  async function classify(id: string, projectId: string) {
    if (!projectId) return;
    await api.quickCapture.classify(id, projectId);
    refresh();
  }

  async function dismiss(id: string) {
    await api.quickCapture.dismiss(id);
    refresh();
  }

  if (captures.length === 0) return null;

  const activeProjects = projects.filter((p) => p.status !== "completed");

  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-text-primary">
          Inbox <span className="text-text-muted">({captures.length})</span>
        </h3>
        <p className="text-[10px] text-text-muted">Ctrl+Shift+Espacio para anotar</p>
      </div>
      <ul className="flex flex-col gap-2">
        <AnimatePresence initial={false}>
          {captures.map((c) => (
            <motion.li
              key={c.id}
              layout
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 8 }}
              className="flex items-center justify-between gap-3 rounded-lg bg-bg-2 px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-text-primary">{c.text}</p>
                <p className="text-[10px] text-text-muted">{dateTimeFmt.format(new Date(c.createdAt))}</p>
              </div>
              <Select
                className="w-40 shrink-0"
                defaultValue=""
                onChange={(e) => classify(c.id, e.target.value)}
              >
                <option value="" disabled>
                  Asignar a...
                </option>
                {activeProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
              <Button variant="ghost" className="shrink-0" onClick={() => dismiss(c.id)}>
                Descartar
              </Button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </Card>
  );
}
