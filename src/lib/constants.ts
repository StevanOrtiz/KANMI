import rules from "../../shared/rules.json";
import type { Difficulty, ProjectPriority, ProjectSize, ProjectStatus } from "@/lib/types";

export const RULES = rules;
export const STATUS_ORDER = rules.statuses as ProjectStatus[];
/** Kanban columns. Completed projects live in "Entregados". */
export const ACTIVE_STATUS_ORDER = STATUS_ORDER.filter((s) => s !== "completed");

export const STATUS_LABELS: Record<ProjectStatus, string> = {
  waiting_payment: "Esperando anticipo",
  in_progress: "En progreso",
  in_revision: "En correcciones",
  delivered: "Entregado",
  post_delivery_support: "Soporte post entrega",
  completed: "Terminado",
};

export const SIZE_LABELS: Record<ProjectSize, string> = {
  small: "Chico",
  medium: "Mediano",
  large: "Grande",
  xo: "XO",
};

export const PRIORITY_LABELS: Record<ProjectPriority, string> = {
  low: "Baja",
  medium: "Media",
  high: "Alta",
};

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: "Fácil",
  medium: "Media",
  hard: "Difícil",
};

export const DIFFICULTY_TONES: Record<Difficulty, "success" | "warning" | "danger"> = {
  easy: "success",
  medium: "warning",
  hard: "danger",
};

export const CURRENCIES = ["USD", "COP", "EUR", "MXN", "ARS", "CLP", "PEN", "BRL", "GBP"];

export const LOCALES = [
  { value: "es-CO", label: "Español (Colombia)" },
  { value: "es-AR", label: "Español (Argentina)" },
  { value: "es-MX", label: "Español (México)" },
  { value: "es-ES", label: "Español (España)" },
  { value: "en-US", label: "Inglés (formatos de EE. UU.)" },
];
