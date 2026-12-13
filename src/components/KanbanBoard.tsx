import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { motion, AnimatePresence } from "framer-motion";
import { Badge } from "@/components/Badge";
import { DueIndicator } from "@/components/DueIndicator";
import { ACTIVE_STATUS_ORDER, STATUS_LABELS } from "@/lib/constants";
import { cn } from "@/lib/cn";
import { daysUntilDue } from "@/lib/dashboard";
import { useNow } from "@/lib/useNow";
import type { Project, ProjectStatus } from "@/lib/types";

const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

function KanbanCardVisual({
  project,
  overlay,
  className,
}: {
  project: Project;
  overlay?: boolean;
  className?: string;
}) {
  const now = useNow(60_000);
  const days = daysUntilDue(project, now);

  return (
    <div
      className={cn(
        "cursor-grab select-none rounded-lg border border-bg-3 bg-bg-2 p-3 active:cursor-grabbing",
        overlay && "shadow-xl ring-1 ring-accent/50",
        className,
      )}
    >
      <p className="text-sm font-medium text-text-primary">{project.name}</p>
      <p className="text-xs text-text-muted">{project.client}</p>
      <div className="mt-2 flex items-center justify-between">
        <span className="text-xs text-text-secondary">{money.format(project.totalPrice)}</span>
        {project.priority === "high" && <Badge tone="warning">Alta</Badge>}
      </div>
      {days !== null && <DueIndicator days={days} className="mt-1.5" />}
    </div>
  );
}

function KanbanCard({ project, onOpen }: { project: Project; onOpen: (p: Project) => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: project.id,
  });

  return (
    <motion.div
      layout
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onClick={() => !isDragging && onOpen(project)}
    >
      <KanbanCardVisual project={project} className={isDragging ? "opacity-40" : undefined} />
    </motion.div>
  );
}

function KanbanColumn({
  status,
  projects,
  onOpen,
}: {
  status: ProjectStatus;
  projects: Project[];
  onOpen: (p: Project) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex w-64 shrink-0 flex-col gap-2 rounded-xl border border-bg-2 bg-bg-1 p-3 transition-colors",
        isOver && "border-accent/60 bg-bg-2",
      )}
    >
      <div className="mb-1 flex items-center justify-between">
        <h4 className="text-xs font-semibold text-text-secondary">{STATUS_LABELS[status]}</h4>
        <span className="text-xs text-text-muted">{projects.length}</span>
      </div>
      <AnimatePresence initial={false}>
        {projects.map((p) => (
          <KanbanCard key={p.id} project={p} onOpen={onOpen} />
        ))}
      </AnimatePresence>
    </div>
  );
}

export function KanbanBoard({
  projects,
  onStatusChange,
  onOpen,
}: {
  projects: Project[];
  onStatusChange: (id: string, status: ProjectStatus) => void;
  onOpen: (p: Project) => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  const byStatus = ACTIVE_STATUS_ORDER.map((status) => ({
    status,
    projects: projects.filter((p) => p.status === status),
  }));

  function handleDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id));
  }

  function handleDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const { active, over } = e;
    if (!over) return;
    const newStatus = over.id as ProjectStatus;
    const project = projects.find((p) => p.id === active.id);
    if (project && project.status !== newStatus) {
      onStatusChange(project.id, newStatus);
    }
  }

  const activeProject = projects.find((p) => p.id === activeId) ?? null;

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="flex gap-3 overflow-x-auto pb-2">
        {byStatus.map(({ status, projects: columnProjects }) => (
          <KanbanColumn key={status} status={status} projects={columnProjects} onOpen={onOpen} />
        ))}
      </div>
      <DragOverlay>
        {activeProject && <KanbanCardVisual project={activeProject} overlay />}
      </DragOverlay>
    </DndContext>
  );
}
