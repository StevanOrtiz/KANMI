import { t } from "@/lib/i18n";
import { create } from "zustand";
import { api } from "@/lib/api";
import { toast } from "@/stores/toastStore";
import type { Project, ProjectInput, ProjectStatus } from "@/lib/types";

interface ProjectsState {
  projects: Project[];
  loaded: boolean;
  /** Bumped on every change so views that hold their own data reload. */
  version: number;
  refresh: () => Promise<void>;
  create: (input: ProjectInput, templateId: string | null) => Promise<Project>;
  update: (id: string, input: ProjectInput) => Promise<void>;
  setStatus: (id: string, status: ProjectStatus) => Promise<void>;
  remove: (id: string) => Promise<void>;
  markClientUpdateSent: (id: string) => Promise<void>;
}

export const useProjectsStore = create<ProjectsState>((set, get) => {
  const replace = (updated: Project) =>
    set((s) => ({
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
      version: s.version + 1,
    }));

  return {
    projects: [],
    loaded: false,
    version: 0,

    refresh: async () => {
      const projects = await api.projects.list();
      set((s) => ({ projects, loaded: true, version: s.version + 1 }));
    },

    create: async (input, templateId) => {
      const project = await api.projects.create(input, templateId);
      await get().refresh();
      return project;
    },

    update: async (id, input) => replace(await api.projects.update(id, input)),

    // Optimistic: the card moves at once and snaps back if saving fails.
    setStatus: async (id, status) => {
      const before = get().projects.find((p) => p.id === id);
      if (!before || before.status === status) return;
      replace({ ...before, status });
      try {
        replace(await api.projects.setStatus(id, status));
      } catch {
        replace(before);
      }
    },

    remove: async (id) => {
      const name = get().projects.find((p) => p.id === id)?.name;
      await api.projects.remove(id);
      await get().refresh();
      toast.success(t("Proyecto “{0}” borrado", name), {
        duration: 10_000,
        undo: () => void api.projects.restore(id).then(get().refresh),
      });
    },

    markClientUpdateSent: async (id) => replace(await api.projects.markClientUpdateSent(id)),
  };
});
