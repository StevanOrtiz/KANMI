import { useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/Button";
import { Badge } from "@/components/Badge";
import { InfoTab } from "./InfoTab";
import { ReferencesTab } from "./ReferencesTab";
import { ChecklistTab } from "./ChecklistTab";
import { HistoryTab } from "./HistoryTab";
import { STATUS_LABELS } from "@/lib/constants";
import type { Project, ProjectInput } from "@/lib/types";

type DetailTab = "info" | "references" | "checklist" | "history";

const TABS: { id: DetailTab; label: string }[] = [
  { id: "info", label: "Info" },
  { id: "references", label: "Referencias" },
  { id: "checklist", label: "Checklist" },
  { id: "history", label: "Historial" },
];

export function ProjectDetail({
  project,
  onBack,
  onSave,
  onMarkClientUpdateSent,
  onComplete,
  onReopen,
}: {
  project: Project;
  onBack: () => void;
  onSave: (input: ProjectInput) => Promise<void>;
  onMarkClientUpdateSent: () => Promise<void>;
  onComplete: () => Promise<void>;
  onReopen: () => Promise<void>;
}) {
  const [tab, setTab] = useState<DetailTab>("info");

  return (
    <div className="flex h-full flex-col gap-4 p-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" onClick={onBack}>
          ← Volver
        </Button>
        <h2 className="text-lg font-semibold text-text-primary">{project.name}</h2>
        <Badge tone="neutral">{STATUS_LABELS[project.status]}</Badge>
      </div>

      <div className="flex gap-1 rounded-lg border border-bg-3 bg-bg-2 p-0.5 self-start">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className="relative rounded-md px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors data-[active=true]:text-text-primary"
            data-active={tab === t.id}
          >
            {tab === t.id && (
              <motion.div
                layoutId="detail-tab"
                className="absolute inset-0 rounded-md bg-bg-3"
                transition={{ type: "spring", stiffness: 400, damping: 32 }}
              />
            )}
            <span className="relative z-10">{t.label}</span>
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === "info" && (
          <InfoTab
            project={project}
            onSave={onSave}
            onMarkClientUpdateSent={onMarkClientUpdateSent}
            onComplete={onComplete}
            onReopen={onReopen}
          />
        )}
        {tab === "references" && <ReferencesTab projectId={project.id} />}
        {tab === "checklist" && <ChecklistTab projectId={project.id} />}
        {tab === "history" && <HistoryTab projectId={project.id} />}
      </div>
    </div>
  );
}
