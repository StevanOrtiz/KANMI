import { create } from "zustand";
import { api } from "@/lib/api";
import type { Project, ProjectInput, ProjectStatus } from "@/lib/types";

interface ProjectsState {
  projects: Project[];
  loading: boolean;
  error: string | null;
  fetchAll: () => Promise<void>;
  refreshSilently: () => Promise<void>;
  createProject: (input: ProjectInput) => Promise<Project>;
  updateProject: (id: string, input: ProjectInput) => Promise<Project>;
  removeProject: (id: string) => Promise<void>;
  setStatus: (id: string, status: ProjectStatus) => Promise<void>;
  markClientUpdateSent: (id: string) => Promise<void>;
}

export const useProjectsStore = create<ProjectsState>((set, get) => ({
  projects: [],
  loading: false,
  error: null,

  fetchAll: async () => {
    set({ loading: true, error: null });
    try {
      const projects = await api.projects.list();
      set({ projects, loading: false });
    } catch (e) {
      set({ error: String(e), loading: false });
    }
  },

  // Picks up external writes (e.g. the MCP server) without a loading flash.
  refreshSilently: async () => {
    try {
      const projects = await api.projects.list();
      if (JSON.stringify(projects) !== JSON.stringify(get().projects)) {
        set({ projects });
      }
    } catch {
      /* keep current state */
    }
  },

  createProject: async (input) => {
    const project = await api.projects.create(input);
    set({ projects: [project, ...get().projects] });
    return project;
  },

  updateProject: async (id, input) => {
    const updated = await api.projects.update(id, input);
    set({
      projects: get().projects.map((p) => (p.id === id ? updated : p)),
    });
    return updated;
  },

  removeProject: async (id) => {
    await api.projects.remove(id);
    set({ projects: get().projects.filter((p) => p.id !== id) });
  },

  setStatus: async (id, status) => {
    const updated = await api.projects.setStatus(id, status);
    set({
      projects: get().projects.map((p) => (p.id === id ? updated : p)),
    });
  },

  markClientUpdateSent: async (id) => {
    const updated = await api.projects.markClientUpdateSent(id);
    set({
      projects: get().projects.map((p) => (p.id === id ? updated : p)),
    });
  },
}));
