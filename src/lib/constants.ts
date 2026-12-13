import type {
  ClientUpdateIntervalDays,
  ProjectPriority,
  ProjectSize,
  ProjectStatus,
} from "@/lib/types";

export const STATUS_ORDER: ProjectStatus[] = [
  "waiting_payment",
  "in_progress",
  "in_revision",
  "delivered",
  "post_delivery_support",
  "completed",
];

/** Kanban columns / the edit form's Estado dropdown — deliberately excludes
 * "completed". Marking a project done is a dedicated action (see
 * ProjectDetail's InfoTab), not just another dropdown option, and once
 * completed a project leaves the active Proyectos view entirely for the
 * Completados archive. */
export const ACTIVE_STATUS_ORDER: ProjectStatus[] = STATUS_ORDER.filter(
  (s) => s !== "completed",
);

export const STATUS_LABELS: Record<ProjectStatus, string> = {
  waiting_payment: "Esperando pago inicial",
  in_progress: "En progreso",
  in_revision: "En correcciones",
  delivered: "Entregado",
  post_delivery_support: "Soporte post entrega",
  completed: "Terminado",
};

export const SIZE_LABELS: Record<ProjectSize, string> = {
  small: "Small",
  medium: "Medium",
  large: "Large",
  xo: "XO",
};

export const PRIORITY_LABELS: Record<ProjectPriority, string> = {
  low: "Baja",
  medium: "Media",
  high: "Alta",
};

export const UPDATE_INTERVAL_OPTIONS: ClientUpdateIntervalDays[] = [2, 3, 4, 5];
