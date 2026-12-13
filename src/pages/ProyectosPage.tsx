import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Badge } from "@/components/Badge";
import { Modal } from "@/components/Modal";
import { Select, TextInput } from "@/components/Field";
import { ProjectForm } from "@/components/ProjectForm";
import { KanbanBoard } from "@/components/KanbanBoard";
import { ProjectDetail } from "@/components/ProjectDetail";
import { DueIndicator } from "@/components/DueIndicator";
import { useProjectsStore } from "@/stores/projectsStore";
import { ACTIVE_STATUS_ORDER, PRIORITY_LABELS, STATUS_LABELS } from "@/lib/constants";
import { daysUntilDue } from "@/lib/dashboard";
import { useNow } from "@/lib/useNow";
import type { ProjectInput, ProjectStatus } from "@/lib/types";

const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "USD" });

type ViewMode = "list" | "kanban";

export function ProyectosPage() {
  const {
    projects,
    loading,
    fetchAll,
    createProject,
    updateProject,
    setStatus,
    removeProject,
    markClientUpdateSent,
  } = useProjectsStore();
  const [view, setView] = useState<ViewMode>("kanban");
  const [formOpen, setFormOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const now = useNow(60_000);

  const [clientFilter, setClientFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const filtered = useMemo(() => {
    // Completed projects live in the Completados archive, never here.
    return projects.filter((p) => {
      if (p.status === "completed") return false;
      if (clientFilter && !p.client.toLowerCase().includes(clientFilter.toLowerCase())) {
        return false;
      }
      if (priorityFilter !== "all" && p.priority !== priorityFilter) return false;
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      return true;
    });
  }, [projects, clientFilter, priorityFilter, statusFilter]);

  const selectedProject = selectedId ? projects.find((p) => p.id === selectedId) ?? null : null;

  async function handleCreate(input: ProjectInput) {
    await createProject(input);
    setFormOpen(false);
  }

  if (selectedProject) {
    return (
      <ProjectDetail
        project={selectedProject}
        onBack={() => setSelectedId(null)}
        onSave={(input) => updateProject(selectedProject.id, input).then(() => {})}
        onMarkClientUpdateSent={() => markClientUpdateSent(selectedProject.id)}
        onComplete={() => setStatus(selectedProject.id, "completed")}
        onReopen={() => setStatus(selectedProject.id, "in_progress")}
      />
    );
  }

  return (
    <div className="flex h-full flex-col gap-4 p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-text-primary">Proyectos</h2>
        <Button variant="primary" onClick={() => setFormOpen(true)}>
          + Nuevo proyecto
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-lg border border-bg-3 bg-bg-2 p-0.5">
          {(["kanban", "list"] as ViewMode[]).map((mode) => (
            <button
              key={mode}
              onClick={() => setView(mode)}
              className={`relative rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                view === mode ? "text-text-primary" : "text-text-muted hover:text-text-secondary"
              }`}
            >
              {view === mode && (
                <motion.div
                  layoutId="view-toggle"
                  className="absolute inset-0 rounded-md bg-bg-3"
                  transition={{ type: "spring", stiffness: 400, damping: 32 }}
                />
              )}
              <span className="relative z-10">{mode === "kanban" ? "Kanban" : "Lista"}</span>
            </button>
          ))}
        </div>

        <TextInput
          placeholder="Filtrar por cliente..."
          value={clientFilter}
          onChange={(e) => setClientFilter(e.target.value)}
          className="w-48"
        />
        <Select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="w-36">
          <option value="all">Toda prioridad</option>
          {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-48">
          <option value="all">Todo estado</option>
          {ACTIVE_STATUS_ORDER.map((value) => (
            <option key={value} value={value}>
              {STATUS_LABELS[value]}
            </option>
          ))}
        </Select>
      </div>

      {loading && projects.length === 0 ? (
        <p className="text-sm text-text-muted">Cargando proyectos...</p>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-text-muted">No hay proyectos que coincidan con los filtros.</p>
      ) : view === "kanban" ? (
        <KanbanBoard
          projects={filtered}
          onStatusChange={(id, status) => setStatus(id, status as ProjectStatus)}
          onOpen={(p) => setSelectedId(p.id)}
        />
      ) : (
        <div className="flex flex-col gap-2">
          {filtered.map((p) => (
            <motion.div key={p.id} layout>
              <Card
                className="flex cursor-pointer items-center justify-between"
                onClick={() => setSelectedId(p.id)}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-medium text-text-primary">{p.name}</p>
                    {p.priority === "high" && <Badge tone="warning">Alta prioridad</Badge>}
                  </div>
                  <p className="text-xs text-text-muted">
                    {p.client} · {STATUS_LABELS[p.status]}
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  {(() => {
                    const days = daysUntilDue(p, now);
                    return days !== null ? <DueIndicator days={days} /> : null;
                  })()}
                  <span className="text-sm text-text-secondary">{money.format(p.totalPrice)}</span>
                  <Button
                    variant="ghost"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeProject(p.id);
                    }}
                  >
                    Borrar
                  </Button>
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)}>
        <ProjectForm onSubmit={handleCreate} onCancel={() => setFormOpen(false)} />
      </Modal>
    </div>
  );
}
