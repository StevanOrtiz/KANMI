import { create } from "zustand";
import type { Project } from "@/lib/types";

export type SortKey = "due" | "name" | "price" | "updated";

export interface Filters {
  text: string;
  status: string;
  client: string;
  difficulty: string;
  tag: string;
  from: string;
  to: string;
  sort: SortKey;
}

const EMPTY: Filters = {
  text: "",
  status: "",
  client: "",
  difficulty: "",
  tag: "",
  from: "",
  to: "",
  sort: "due",
};

interface FiltersState extends Filters {
  set: (patch: Partial<Filters>) => void;
  clear: () => void;
}

export const useFiltersStore = create<FiltersState>((set) => ({
  ...EMPTY,
  set: (patch) => set(patch),
  clear: () => set(EMPTY),
}));

/** Shared by every Proyectos view. The date range applies to delivery dates. */
export function applyFilters(projects: Project[], f: Filters): Project[] {
  const text = f.text.trim().toLowerCase();
  const compare: Record<SortKey, (a: Project, b: Project) => number> = {
    due: (a, b) =>
      (a.estimatedDeliveryDate ?? "9999").localeCompare(b.estimatedDeliveryDate ?? "9999"),
    name: (a, b) => a.name.localeCompare(b.name),
    price: (a, b) => b.totalPrice * b.exchangeRate - a.totalPrice * a.exchangeRate,
    updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
  };
  return projects
    .filter(
      (p) =>
        (!text || `${p.name} ${p.client}`.toLowerCase().includes(text)) &&
        (!f.status || p.status === f.status) &&
        (!f.client || p.client === f.client) &&
        (!f.difficulty || p.difficulty === f.difficulty) &&
        (!f.tag || p.tags.includes(f.tag)) &&
        (!f.from || (p.estimatedDeliveryDate ?? "") >= f.from) &&
        (!f.to || (!!p.estimatedDeliveryDate && p.estimatedDeliveryDate <= f.to)),
    )
    .sort(compare[f.sort]);
}
