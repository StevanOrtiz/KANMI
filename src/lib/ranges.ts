import { toDateString } from "@/lib/dates";

export type Preset = "month" | "quarter" | "year" | "custom";

export function presetRange(preset: Exclude<Preset, "custom">, now = new Date()) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const start =
    preset === "month"
      ? new Date(year, month, 1)
      : preset === "quarter"
        ? new Date(year, month - 2, 1)
        : new Date(year, 0, 1);
  return { from: toDateString(start), to: toDateString(now) };
}
