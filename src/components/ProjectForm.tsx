import { useState } from "react";
import { cn } from "@/lib/cn";
import { Label, Select, TextArea, TextInput } from "@/components/Field";
import { Button } from "@/components/Button";
import { computeUpfrontPrice } from "@/lib/calc";
import {
  PRIORITY_LABELS,
  STATUS_LABELS,
  ACTIVE_STATUS_ORDER,
  SIZE_LABELS,
  UPDATE_INTERVAL_OPTIONS,
} from "@/lib/constants";
import type { Project, ProjectInput, ProjectPriority, ProjectSize, ProjectStatus } from "@/lib/types";

const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "USD" });

function toDefaults(project?: Project): ProjectInput {
  if (project) {
    return {
      name: project.name,
      client: project.client,
      mapType: project.mapType,
      visualStyle: project.visualStyle,
      size: project.size,
      difficulty: project.difficulty,
      status: project.status,
      priority: project.priority,
      clientUpdateIntervalDays: project.clientUpdateIntervalDays,
      totalPrice: project.totalPrice,
      estimatedDeliveryDate: project.estimatedDeliveryDate,
      shortDescription: project.shortDescription,
      clientContact: project.clientContact,
    };
  }
  return {
    name: "",
    client: "",
    mapType: "",
    visualStyle: "",
    size: "medium",
    difficulty: "",
    status: "waiting_payment",
    priority: "medium",
    clientUpdateIntervalDays: 3,
    totalPrice: 0,
    estimatedDeliveryDate: null,
    shortDescription: null,
    clientContact: null,
  };
}

export function ProjectForm({
  project,
  onSubmit,
  onCancel,
  embedded = false,
}: {
  project?: Project;
  onSubmit: (input: ProjectInput) => Promise<void>;
  onCancel: () => void;
  /** Renders without the heading/cancel chrome, for use inline in a page
   * (e.g. the project detail Info tab) instead of inside a Modal. */
  embedded?: boolean;
}) {
  const [form, setForm] = useState<ProjectInput>(() => toDefaults(project));
  const [submitting, setSubmitting] = useState(false);

  function set<K extends keyof ProjectInput>(key: K, value: ProjectInput[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmit(form);
    } finally {
      setSubmitting(false);
    }
  }

  const upfront = computeUpfrontPrice(form.totalPrice);

  return (
    <form
      onSubmit={handleSubmit}
      className={cn("flex flex-col gap-4", !embedded && "w-[560px] max-w-full")}
    >
      {!embedded && (
        <h3 className="text-base font-semibold text-text-primary">
          {project ? "Editar proyecto" : "Nuevo proyecto"}
        </h3>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Nombre</Label>
          <TextInput
            required
            value={form.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder="Isla Volcánica"
          />
        </div>
        <div>
          <Label>Cliente</Label>
          <TextInput
            required
            value={form.client}
            onChange={(e) => set("client", e.target.value)}
            placeholder="@usuario"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Tipo de mapa</Label>
          <TextInput
            value={form.mapType}
            onChange={(e) => set("mapType", e.target.value)}
            placeholder="Roblox map"
          />
        </div>
        <div>
          <Label>Estilo visual</Label>
          <TextInput
            value={form.visualStyle}
            onChange={(e) => set("visualStyle", e.target.value)}
            placeholder="low-poly"
          />
        </div>
      </div>

      <div className="grid grid-cols-4 gap-3">
        <div>
          <Label>Tamaño</Label>
          <Select value={form.size} onChange={(e) => set("size", e.target.value as ProjectSize)}>
            {Object.entries(SIZE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label>Dificultad</Label>
          <TextInput
            value={form.difficulty}
            onChange={(e) => set("difficulty", e.target.value)}
            placeholder="media"
          />
        </div>
        <div>
          <Label>Prioridad</Label>
          <Select
            value={form.priority}
            onChange={(e) => set("priority", e.target.value as ProjectPriority)}
          >
            {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label>Estado</Label>
          <Select
            value={form.status}
            onChange={(e) => set("status", e.target.value as ProjectStatus)}
          >
            {ACTIVE_STATUS_ORDER.map((value) => (
              <option key={value} value={value}>
                {STATUS_LABELS[value]}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div>
          <Label>Precio total (USD)</Label>
          <TextInput
            type="number"
            min={0}
            step="0.01"
            required
            value={form.totalPrice}
            onChange={(e) => set("totalPrice", Number(e.target.value))}
          />
        </div>
        <div>
          <Label>Anticipo (50%, auto)</Label>
          <TextInput readOnly value={money.format(upfront)} className="text-text-secondary" />
        </div>
        <div>
          <Label>Update cada</Label>
          <Select
            value={form.clientUpdateIntervalDays}
            onChange={(e) =>
              set(
                "clientUpdateIntervalDays",
                Number(e.target.value) as ProjectInput["clientUpdateIntervalDays"],
              )
            }
          >
            {UPDATE_INTERVAL_OPTIONS.map((d) => (
              <option key={d} value={d}>
                {d} días
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Fecha estimada de entrega</Label>
          <TextInput
            type="date"
            value={form.estimatedDeliveryDate?.slice(0, 10) ?? ""}
            onChange={(e) =>
              set(
                "estimatedDeliveryDate",
                e.target.value ? new Date(e.target.value).toISOString() : null,
              )
            }
          />
        </div>
        <div>
          <Label>Contacto / pago del cliente</Label>
          <TextInput
            value={form.clientContact ?? ""}
            onChange={(e) => set("clientContact", e.target.value || null)}
            placeholder="Discord, PayPal, etc."
          />
        </div>
      </div>

      <div>
        <Label>Descripción corta</Label>
        <TextArea
          rows={3}
          value={form.shortDescription ?? ""}
          onChange={(e) => set("shortDescription", e.target.value || null)}
        />
      </div>

      <div className="flex justify-end gap-2 pt-2">
        {!embedded && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancelar
          </Button>
        )}
        <Button type="submit" variant="primary" disabled={submitting}>
          {project ? "Guardar cambios" : "Crear proyecto"}
        </Button>
      </div>
    </form>
  );
}
