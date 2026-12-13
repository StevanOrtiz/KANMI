import { lazy, Suspense } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { KanbanBoard } from "@/components/KanbanBoard";
import { ProjectCard } from "@/components/ProjectCard";
import { SummaryView } from "@/components/project/SummaryView";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Card";
import { Segmented, Select, TextInput } from "@/components/ui/Field";
import { api } from "@/lib/api";
import { DIFFICULTY_LABELS, STATUS_LABELS, STATUS_ORDER } from "@/lib/constants";
import { toDateString } from "@/lib/dates";
import { isTauri } from "@/lib/platform";
import ClientesView from "@/pages/proyectos/ClientesView";
import { applyFilters, useFiltersStore, type SortKey } from "@/stores/filtersStore";
import { useNavStore, type ProjectsView } from "@/stores/navStore";
import { useProjectsStore } from "@/stores/projectsStore";
import { toast } from "@/stores/toastStore";

const CalendarioView = lazy(() => import("@/pages/proyectos/CalendarioView"));

const VIEWS: { value: ProjectsView; label: string }[] = [
  { value: "kanban", label: "Kanban" },
  { value: "lista", label: "Lista" },
  { value: "calendario", label: "Calendario" },
  { value: "entregados", label: "Entregados" },
  { value: "clientes", label: "Clientes" },
];

async function exportCsv() {
  const path = await save({
    defaultPath: `entregados-${toDateString(new Date())}.csv`,
    filters: [{ name: "CSV", extensions: ["csv"] }],
  });
  if (!path) return;
  await api.stats.exportCsv(path, null, null, true);
  toast.success("CSV guardado");
}

export function ProyectosPage() {
  const projects = useProjectsStore((s) => s.projects);
  const loaded = useProjectsStore((s) => s.loaded);
  const setStatus = useProjectsStore((s) => s.setStatus);
  const { view, projectId, go, openProject, openEditor } = useNavStore();
  const filters = useFiltersStore();

  const selected = projects.find((p) => p.id === projectId);
  if (selected) return <SummaryView key={selected.id} project={selected} />;

  const delivered = view === "entregados";
  const filtered = applyFilters(projects, filters).filter((p) =>
    delivered ? p.status === "completed" : p.status !== "completed",
  );
  const clients = [...new Set(projects.map((p) => p.client))].sort();
  const tags = [...new Set(projects.flatMap((p) => p.tags))].sort();
  const dirty = !!(
    filters.text ||
    filters.status ||
    filters.client ||
    filters.difficulty ||
    filters.tag ||
    filters.from ||
    filters.to
  );

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Proyectos</h2>
        <Segmented value={view} options={VIEWS} onChange={(v) => go({ view: v })} />
      </div>

      {view !== "clientes" && (
        <div className="flex flex-wrap items-center gap-2">
          <TextInput
            aria-label="Filtrar por texto"
            placeholder="Filtrar..."
            value={filters.text}
            onChange={(e) => filters.set({ text: e.target.value })}
            className="w-40"
          />
          {!delivered && (
            <Select
              aria-label="Estado"
              value={filters.status}
              onChange={(e) => filters.set({ status: e.target.value })}
              className="w-44"
            >
              <option value="">Todo estado</option>
              {STATUS_ORDER.filter((s) => s !== "completed").map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          )}
          <Select
            aria-label="Cliente"
            value={filters.client}
            onChange={(e) => filters.set({ client: e.target.value })}
            className="w-40"
          >
            <option value="">Todo cliente</option>
            {clients.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
          <Select
            aria-label="Dificultad"
            value={filters.difficulty}
            onChange={(e) => filters.set({ difficulty: e.target.value })}
            className="w-40"
          >
            <option value="">Toda dificultad</option>
            {Object.entries(DIFFICULTY_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
          {tags.length > 0 && (
            <Select
              aria-label="Etiqueta"
              value={filters.tag}
              onChange={(e) => filters.set({ tag: e.target.value })}
              className="w-36"
            >
              <option value="">Toda etiqueta</option>
              {tags.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          )}
          <TextInput
            type="date"
            aria-label="Entrega desde"
            title="Entrega desde"
            value={filters.from}
            onChange={(e) => filters.set({ from: e.target.value })}
            className="w-36"
          />
          <TextInput
            type="date"
            aria-label="Entrega hasta"
            title="Entrega hasta"
            value={filters.to}
            onChange={(e) => filters.set({ to: e.target.value })}
            className="w-36"
          />
          <Select
            aria-label="Ordenar"
            value={filters.sort}
            onChange={(e) => filters.set({ sort: e.target.value as SortKey })}
            className="w-44"
          >
            <option value="due">Ordenar: entrega</option>
            <option value="updated">Ordenar: recientes</option>
            <option value="name">Ordenar: nombre</option>
            <option value="price">Ordenar: precio</option>
          </Select>
          {dirty && (
            <Button variant="ghost" onClick={filters.clear}>
              Limpiar
            </Button>
          )}
          {delivered && isTauri && (
            <Button onClick={() => void exportCsv().catch(() => {})}>Exportar CSV</Button>
          )}
        </div>
      )}

      {view === "clientes" ? (
        <ClientesView projects={projects} onOpen={openProject} />
      ) : !loaded ? (
        <p className="text-sm text-text-muted">Cargando proyectos...</p>
      ) : filtered.length === 0 && (view !== "kanban" || dirty) ? (
        <EmptyState
          title={
            dirty
              ? "Ningún proyecto coincide con los filtros."
              : delivered
                ? "Todavía no hay entregados."
                : "Todavía no hay proyectos."
          }
          action={
            dirty ? (
              <Button onClick={filters.clear}>Limpiar filtros</Button>
            ) : (
              <Button variant="primary" onClick={() => openEditor("new")}>
                Nuevo proyecto
              </Button>
            )
          }
        />
      ) : view === "kanban" ? (
        <KanbanBoard
          projects={filtered}
          onStatusChange={(id, s) => void setStatus(id, s)}
          onOpen={openProject}
        />
      ) : view === "calendario" ? (
        <Suspense fallback={<p className="text-sm text-text-muted">Cargando...</p>}>
          <CalendarioView projects={filtered} onOpen={openProject} />
        </Suspense>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => openProject(p.id)}
              className="cursor-pointer"
            >
              <ProjectCard project={p} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
