import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Card } from "@/components/Card";
import { Button } from "@/components/Button";
import { TextInput } from "@/components/Field";
import { ConfettiBurst } from "@/components/ConfettiBurst";
import { cn } from "@/lib/cn";
import { api } from "@/lib/api";
import type { ChecklistItem } from "@/lib/types";

export function ChecklistTab({ projectId }: { projectId: string }) {
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [newLabel, setNewLabel] = useState("");
  const [celebrate, setCelebrate] = useState(false);

  useEffect(() => {
    api.checklist.list(projectId).then(setItems);
  }, [projectId]);

  const doneCount = items.filter((i) => i.done).length;
  const allDone = items.length > 0 && doneCount === items.length;

  async function toggle(item: ChecklistItem) {
    const wasAllDoneBefore = items.length > 0 && doneCount === items.length;
    const updated = await api.checklist.toggle(item.id);
    const nextItems = items.map((i) => (i.id === updated.id ? updated : i));
    setItems(nextItems);

    const nowAllDone = nextItems.length > 0 && nextItems.every((i) => i.done);
    if (nowAllDone && !wasAllDoneBefore) {
      setCelebrate(true);
      setTimeout(() => setCelebrate(false), 900);
    }
  }

  async function addItem(e: React.FormEvent) {
    e.preventDefault();
    if (!newLabel.trim()) return;
    const item = await api.checklist.add(projectId, newLabel.trim());
    setItems((prev) => [...prev, item]);
    setNewLabel("");
  }

  async function removeItem(id: string) {
    await api.checklist.remove(id);
    setItems((prev) => prev.filter((i) => i.id !== id));
  }

  return (
    <Card className="relative">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-text-primary">Checklist</h3>
        <span className={cn("text-xs", allDone ? "text-success" : "text-text-muted")}>
          {doneCount}/{items.length} completado{allDone && " 🎉"}
        </span>
      </div>

      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-bg-3">
        <motion.div
          className="h-full bg-accent"
          initial={false}
          animate={{ width: items.length ? `${(doneCount / items.length) * 100}%` : "0%" }}
          transition={{ type: "spring", stiffness: 200, damping: 30 }}
        />
      </div>

      <ul className="flex flex-col gap-1.5">
        <AnimatePresence initial={false}>
          {items.map((item) => (
            <motion.li
              key={item.id}
              layout
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: -8 }}
              className="group flex items-start gap-3 rounded-lg px-2 py-1.5 hover:bg-bg-2"
            >
              <motion.button
                type="button"
                onClick={() => toggle(item)}
                whileTap={{ scale: 0.85 }}
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors",
                  item.done ? "border-accent bg-accent" : "border-bg-4 bg-bg-2",
                )}
              >
                {item.done && (
                  <motion.svg
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ type: "spring", stiffness: 500, damping: 20 }}
                    viewBox="0 0 12 12"
                    className="h-3 w-3 text-white"
                  >
                    <path
                      d="M2 6l2.5 2.5L10 3"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      fill="none"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </motion.svg>
                )}
              </motion.button>
              <div className="flex-1">
                <span
                  className={cn(
                    "text-sm",
                    item.done ? "text-text-muted line-through" : "text-text-primary",
                  )}
                >
                  {item.label}
                </span>
                {item.description && (
                  <p className="mt-0.5 whitespace-pre-line text-xs text-text-muted">
                    {item.description}
                  </p>
                )}
                {(item.dueDate || item.estimateHours != null) && (
                  <p className="mt-0.5 text-xs text-text-muted">
                    {item.dueDate && `Entrega ${item.dueDate.slice(0, 10)}`}
                    {item.dueDate && item.estimateHours != null && " · "}
                    {item.estimateHours != null && `~${item.estimateHours}h`}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => removeItem(item.id)}
                className="cursor-pointer text-xs text-text-muted opacity-0 transition-opacity hover:text-danger group-hover:opacity-100"
              >
                Quitar
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>

      <form onSubmit={addItem} className="mt-3 flex gap-2">
        <TextInput
          placeholder="Agregar paso..."
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
        />
        <Button type="submit" variant="secondary">
          + Agregar
        </Button>
      </form>

      {celebrate && <ConfettiBurst />}
    </Card>
  );
}
