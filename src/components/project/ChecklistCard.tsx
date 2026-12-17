import { t } from "@/lib/i18n";
import { useState } from "react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ConfettiBurst } from "@/components/ConfettiBurst";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle, EmptyState } from "@/components/ui/Card";
import { TextInput } from "@/components/ui/Field";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { childrenOf, leaves, toggled } from "@/lib/checklist";
import { formatDate } from "@/lib/dates";
import { useLocale } from "@/stores/prefsStore";
import type { ChecklistItem } from "@/lib/types";

interface RowProps {
  item: ChecklistItem;
  editing: boolean;
  child?: boolean;
  onToggle: () => void;
  onRename: (label: string) => void;
  onRemove: () => void;
  onAddChild?: () => void;
  /** Present on a parent: progress of its children and fold control. */
  group?: { done: number; total: number; closed: boolean; onFold: () => void };
}

function Row({ item, editing, child, onToggle, onRename, onRemove, onAddChild, group }: RowProps) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: item.id,
    disabled: !editing,
  });
  const locale = useLocale();
  const [renaming, setRenaming] = useState<string | null>(null);

  function commit() {
    if (renaming?.trim() && renaming.trim() !== item.label) onRename(renaming.trim());
    setRenaming(null);
  }

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "flex items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-bg-2",
        child && "ml-7",
      )}
    >
      {editing && (
        <button
          type="button"
          aria-label={t("Mover {0}", item.label)}
          className="cursor-grab text-text-muted"
          {...attributes}
          {...listeners}
        >
          ⠿
        </button>
      )}
      {group && (
        <button
          type="button"
          onClick={group.onFold}
          aria-label={group.closed ? t("Mostrar subtareas") : t("Ocultar subtareas")}
          aria-expanded={!group.closed}
          className="mt-0.5 w-4 cursor-pointer text-xs text-text-muted transition-transform hover:text-text-primary"
          style={{ transform: group.closed ? "rotate(-90deg)" : undefined }}
        >
          ▾
        </button>
      )}
      <input
        type="checkbox"
        checked={item.done}
        onChange={onToggle}
        aria-label={t(item.label)}
        className="mt-0.5 h-4 w-4 cursor-pointer accent-accent"
      />
      <div className="min-w-0 flex-1">
        {renaming === null ? (
          <p
            title={t("Doble clic para renombrar")}
            onDoubleClick={() => setRenaming(item.label)}
            className={cn("text-sm", item.done && "text-text-muted line-through")}
          >
            {t(item.label)}
          </p>
        ) : (
          <TextInput
            autoFocus
            aria-label={t("Nombre del paso")}
            value={renaming}
            onChange={(e) => setRenaming(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
              if (e.key === "Escape") setRenaming(null);
            }}
            className="py-1"
          />
        )}
        {item.description && (
          <p className="whitespace-pre-line text-xs text-text-muted">{item.description}</p>
        )}
        {(item.dueDate || item.estimateHours != null) && (
          <p className="text-xs text-text-muted">
            {item.dueDate && t("Para el {0}", formatDate(item.dueDate, locale))}
            {item.dueDate && item.estimateHours != null && " · "}
            {item.estimateHours != null && `~${item.estimateHours} h`}
            {group && ` · ${t("{0}/{1} hechas", group.done, group.total)}`}
          </p>
        )}
      </div>
      {editing && (
        <>
          {onAddChild && (
            <button
              type="button"
              onClick={onAddChild}
              className="cursor-pointer text-xs text-text-muted hover:text-text-primary"
            >
              {t("+ Subtarea")}
            </button>
          )}
          <button
            type="button"
            onClick={onRemove}
            className="cursor-pointer text-xs text-text-muted hover:text-danger"
          >
            {t("Quitar")}
          </button>
        </>
      )}
    </li>
  );
}

export function ChecklistCard({
  projectId,
  items,
  setItems,
  reload,
}: {
  projectId: string;
  items: ChecklistItem[];
  setItems: (items: ChecklistItem[]) => void;
  reload: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState("");
  const [parentId, setParentId] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const [closed, setClosed] = useState<Set<string>>(() => {
    // Only the group being worked on starts open; finished and future ones are folded.
    const kids = childrenOf(items);
    const current = items
      .filter((i) => !i.parentId && !i.done)
      .sort((a, b) => a.position - b.position)[0];
    return new Set([...kids.keys()].filter((id) => id !== current?.id));
  });
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const ordered = [...items].sort((a, b) => a.position - b.position);
  // Subtasks are shown right under their parent.
  const kids = childrenOf(ordered);
  const rows = ordered
    .filter((i) => !i.parentId || !ordered.some((p) => p.id === i.parentId))
    .flatMap((p) => [p, ...(closed.has(p.id) && !editing ? [] : (kids.get(p.id) ?? []))]);

  async function change(next: ChecklistItem[], save: () => Promise<unknown>) {
    const before = items;
    setItems(next);
    try {
      await save();
      reload();
    } catch {
      setItems(before);
    }
  }

  function toggle(item: ChecklistItem) {
    const next = toggled(items, item.id);
    if (!item.done && leaves(next).every((i) => i.done)) {
      setCelebrate(true);
      setTimeout(() => setCelebrate(false), 900);
    }
    void change(next, () => api.checklist.toggle(item.id));
  }

  function reorder({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const ids = rows.map((r) => r.id);
    const next = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    void change(
      items.map((i) => ({ ...i, position: next.indexOf(i.id) })),
      () => api.checklist.reorder(projectId, next),
    );
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim()) return;
    try {
      await api.checklist.add(projectId, label, parentId);
    } catch {
      return;
    }
    setLabel("");
    setParentId(null);
    reload();
  }

  return (
    <Card className="relative">
      <CardTitle
        action={
          <Button variant="ghost" className="py-1 text-xs" onClick={() => setEditing((e) => !e)}>
            {editing ? t("Listo") : t("Editar pasos")}
          </Button>
        }
      >
        {t("Checklist")}
      </CardTitle>
      {rows.length === 0 && <EmptyState title={t("Todavía no hay pasos. Agregá el primero.")} />}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={reorder}>
        <SortableContext items={rows.map((r) => r.id)} strategy={verticalListSortingStrategy}>
          <ul>
            {rows.map((item) => (
              <Row
                key={item.id}
                item={item}
                editing={editing}
                child={!!item.parentId}
                onToggle={() => toggle(item)}
                onRename={(name) =>
                  void change(
                    items.map((i) => (i.id === item.id ? { ...i, label: name } : i)),
                    () => api.checklist.rename(item.id, name),
                  )
                }
                onRemove={() =>
                  void change(
                    items.filter((i) => i.id !== item.id && i.parentId !== item.id),
                    () => api.checklist.remove(item.id),
                  )
                }
                onAddChild={item.parentId ? undefined : () => setParentId(item.id)}
                group={
                  kids.has(item.id)
                    ? {
                        done: kids.get(item.id)!.filter((i) => i.done).length,
                        total: kids.get(item.id)!.length,
                        closed: closed.has(item.id),
                        onFold: () =>
                          setClosed((set) => {
                            const next = new Set(set);
                            if (!next.delete(item.id)) next.add(item.id);
                            return next;
                          }),
                      }
                    : undefined
                }
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      {(editing || rows.length === 0) && (
        <form onSubmit={add} className="mt-3 flex gap-2">
          <TextInput
            aria-label={t("Nuevo paso")}
            placeholder={
              parentId
                ? t("Subtarea de “{0}”...", items.find((i) => i.id === parentId)?.label)
                : t("Agregar paso...")
            }
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          <Button type="submit">{t("Agregar")}</Button>
          {parentId && (
            <Button variant="ghost" onClick={() => setParentId(null)}>
              {t("Cancelar")}
            </Button>
          )}
        </form>
      )}
      {celebrate && <ConfettiBurst />}
    </Card>
  );
}
