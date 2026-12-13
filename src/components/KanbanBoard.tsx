import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { ProjectCard } from "@/components/ProjectCard";
import { cn } from "@/lib/cn";
import { ACTIVE_STATUS_ORDER, STATUS_LABELS } from "@/lib/constants";
import type { Project, ProjectStatus } from "@/lib/types";

/** Space picks a card up and arrows move it; Enter opens the project. */
function KanbanCard({ project, onOpen }: { project: Project; onOpen: (id: string) => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: project.id });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      aria-label={`${project.name}, ${STATUS_LABELS[project.status]}`}
      className={cn("cursor-grab rounded-card", isDragging && "opacity-40")}
      onClick={() => !isDragging && onOpen(project.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !isDragging) onOpen(project.id);
        else listeners?.onKeyDown?.(e);
      }}
    >
      <ProjectCard project={project} />
    </div>
  );
}

function Column({
  status,
  projects,
  onOpen,
}: {
  status: ProjectStatus;
  projects: Project[];
  onOpen: (id: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section
      ref={setNodeRef}
      aria-label={STATUS_LABELS[status]}
      className={cn(
        "flex w-64 shrink-0 flex-col gap-2 rounded-card border border-bg-3 bg-bg-2 p-2.5",
        isOver && "border-accent",
      )}
    >
      <h4 className="flex justify-between px-1 text-xs font-semibold text-text-secondary">
        {STATUS_LABELS[status]}
        <span className="text-text-muted">{projects.length}</span>
      </h4>
      {projects.map((p) => (
        <KanbanCard key={p.id} project={p} onOpen={onOpen} />
      ))}
    </section>
  );
}

export function KanbanBoard({
  projects,
  onStatusChange,
  onOpen,
}: {
  projects: Project[];
  onStatusChange: (id: string, status: ProjectStatus) => void;
  onOpen: (id: string) => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
      // One arrow press moves a whole column.
      coordinateGetter: (event, { currentCoordinates }) => {
        const step = {
          ArrowRight: [268, 0],
          ArrowLeft: [-268, 0],
          ArrowDown: [0, 40],
          ArrowUp: [0, -40],
        }[event.code];
        return step
          ? { x: currentCoordinates.x + step[0], y: currentCoordinates.y + step[1] }
          : undefined;
      },
    }),
  );
  const active = projects.find((p) => p.id === activeId);

  function end(e: DragEndEvent) {
    setActiveId(null);
    if (e.over) onStatusChange(String(e.active.id), e.over.id as ProjectStatus);
  }

  return (
    <DndContext
      sensors={sensors}
      onDragStart={(e) => setActiveId(String(e.active.id))}
      onDragCancel={() => setActiveId(null)}
      onDragEnd={end}
    >
      <div className="flex gap-3 overflow-x-auto pb-2">
        {ACTIVE_STATUS_ORDER.map((status) => (
          <Column
            key={status}
            status={status}
            projects={projects.filter((p) => p.status === status)}
            onOpen={onOpen}
          />
        ))}
      </div>
      <DragOverlay>{active && <ProjectCard project={active} className="shadow-xl" />}</DragOverlay>
    </DndContext>
  );
}
