import { t } from "@/lib/i18n";
import { useState } from "react";
import { ProjectCard } from "@/components/ProjectCard";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle, EmptyState } from "@/components/ui/Card";
import { Field, TextArea, TextInput } from "@/components/ui/Field";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/useAsync";
import { useMoney } from "@/stores/prefsStore";
import { useProjectsStore } from "@/stores/projectsStore";
import { toast } from "@/stores/toastStore";
import type { Client, Project } from "@/lib/types";

function ClientPage({
  client,
  projects,
  onBack,
  onOpen,
  onSaved,
}: {
  client: Client;
  projects: Project[];
  onBack: () => void;
  onOpen: (id: string) => void;
  onSaved: () => void;
}) {
  const money = useMoney();
  const [contact, setContact] = useState(client.contact);
  const [notes, setNotes] = useState(client.notes);
  const own = projects.filter((p) => p.client.toLowerCase() === client.name.toLowerCase());

  async function save(e: React.FormEvent) {
    e.preventDefault();
    await api.clients.update(client.id, contact, notes);
    toast.success(t("Cliente guardado"));
    onSaved();
  }

  return (
    <div className="flex flex-col gap-4">
      <button
        type="button"
        onClick={onBack}
        className="self-start cursor-pointer text-xs text-text-muted"
      >
        {t("← Clientes")}
      </button>
      <Card>
        <CardTitle>{client.name}</CardTitle>
        <p className="mb-3 text-sm text-text-secondary">
          {client.projectCount} {t("proyectos ·")} {money(client.billed)} {t("facturado")}
        </p>
        <form onSubmit={save} className="flex flex-col gap-3">
          <Field label={t("Contacto")}>
            <TextInput value={contact} onChange={(e) => setContact(e.target.value)} />
          </Field>
          <Field label={t("Notas")}>
            <TextArea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <Button type="submit" variant="primary" className="self-end">
            {t("Guardar")}
          </Button>
        </form>
      </Card>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
        {own.map((p) => (
          <button key={p.id} type="button" onClick={() => onOpen(p.id)} className="cursor-pointer">
            <ProjectCard project={p} />
          </button>
        ))}
      </div>
    </div>
  );
}

export default function ClientesView({
  projects,
  onOpen,
}: {
  projects: Project[];
  onOpen: (id: string) => void;
}) {
  const version = useProjectsStore((s) => s.version);
  const { data: clients = [], retry } = useAsync(() => api.clients.list(), [version]);
  const [selected, setSelected] = useState<string | null>(null);
  const money = useMoney();
  const client = clients.find((c) => c.id === selected);

  if (client) {
    return (
      <ClientPage
        key={client.id}
        client={client}
        projects={projects}
        onBack={() => setSelected(null)}
        onOpen={onOpen}
        onSaved={retry}
      />
    );
  }
  if (clients.length === 0)
    return <EmptyState title={t("Los clientes aparecen al crear proyectos.")} />;
  return (
    <div className="flex flex-col gap-2">
      {clients.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => setSelected(c.id)}
          className="cursor-pointer text-left"
        >
          <Card className="flex items-center justify-between gap-3 py-3">
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{c.name}</span>
              <span className="block truncate text-xs text-text-muted">
                {c.contact || t("Sin contacto")}
              </span>
            </span>
            <span className="text-right text-xs text-text-secondary">
              {c.projectCount} {t("proyectos ·")} {money(c.billed)}
            </span>
          </Card>
        </button>
      ))}
    </div>
  );
}
