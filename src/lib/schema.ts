import { t } from "@/lib/i18n";
import { z } from "zod";
import { RULES } from "@/lib/constants";
import { daysUntil } from "@/lib/dates";
import type { ProjectInput } from "@/lib/types";

/** Shared by create and edit. `previousDate` lets an old, already-past
 * delivery date stay untouched while editing other fields. */
export function projectSchema(previousDate: string | null = null) {
  return z.object({
    name: z.string().trim().min(1, t("Poné un nombre")),
    client: z.string().trim().min(1, t("Poné un cliente")),
    totalPrice: z.number().positive(t("Poné un precio mayor que 0")),
    upfrontPercent: z.number().min(0, t("Mínimo 0 %")).max(100, t("Máximo 100 %")),
    exchangeRate: z.number().positive(t("La tasa debe ser mayor que 0")),
    difficulty: z.enum(RULES.difficulties as [string, ...string[]], t("Elegí una dificultad")),
    estimatedDeliveryDate: z
      .string()
      .nullable()
      .refine(
        (v) => v === null || v === previousDate || daysUntil(v) > 0,
        t("Poné una fecha de entrega posterior a hoy"),
      ),
  });
}

export type FieldErrors = Partial<Record<keyof ProjectInput, string>>;

export function validateProject(input: ProjectInput, previousDate?: string | null): FieldErrors {
  const result = projectSchema(previousDate ?? null).safeParse(input);
  if (result.success) return {};
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    errors[issue.path[0] as keyof ProjectInput] ??= issue.message;
  }
  return errors;
}
