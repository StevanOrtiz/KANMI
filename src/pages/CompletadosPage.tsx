import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Card } from "@/components/Card";
import { TextInput } from "@/components/Field";
import { ProjectDetail } from "@/components/ProjectDetail";
import { useProjectsStore } from "@/stores/projectsStore";

const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "USD" });
const dateFmt = new Intl.DateTimeFormat("es-MX", { day: "2-digit", month: "short", year: "numeric" });

export function CompletadosPage() {
  const { projects, loading, fetchAll, updateProject, markClientUpdateSent, setStatus } =
    useProjectsStore();
  const [clientFilter, setClientFilter] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const completed = useMemo(() => {
    return projects
      .filter((p) => p.status === "completed")
      .filter((p) => !clientFilter || p.client.toLowerCase().includes(clientFilter.toLowerCase()))
      .sort((a, b) => new Date(b.completedAt ?? b.updatedAt).getTime() - new Date(a.completedAt ?? a.updatedAt).getTime());
  }, [projects, clientFilter]);

  const selectedProject = selectedId ? projects.find((p) => p.id === selectedId) ?? null : null;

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
      <h2 className="text-lg font-semibold text-text-primary">Completados</h2>
      <p className="text-sm text-text-muted">
        Archivo de proyectos terminados — conservan toda su data para Analíticas.
      </p>

      <TextInput
        placeholder="Filtrar por cliente..."
        value={clientFilter}
        onChange={(e) => setClientFilter(e.target.value)}
        className="w-64"
      />

      {loading && projects.length === 0 ? (
        <p className="text-sm text-text-muted">Cargando...</p>
      ) : completed.length === 0 ? (
        <p className="text-sm text-text-muted">Todavía no hay proyectos terminados.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {completed.map((p) => (
            <motion.div key={p.id} layout>
              <Card
                className="flex cursor-pointer items-center justify-between"
                onClick={() => setSelectedId(p.id)}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-text-primary">{p.name}</p>
                  <p className="text-xs text-text-muted">
                    {p.client} · Completado el{" "}
                    {p.completedAt ? dateFmt.format(new Date(p.completedAt)) : "—"}
                  </p>
                </div>
                <span className="text-sm text-text-secondary">{money.format(p.totalPrice)}</span>
              </Card>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
