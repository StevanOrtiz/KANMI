import { create } from "zustand";
import { persist } from "zustand/middleware";
import { morph } from "@/lib/motion";

export type Section =
  "inicio" | "proyectos" | "juegos" | "enfoque" | "analiticas" | "herramientas" | "ajustes";
export type ProjectsView = "kanban" | "lista" | "calendario" | "entregados" | "clientes";

interface Place {
  section: Section;
  view: ProjectsView;
  projectId: string | null;
}

interface NavState extends Place {
  history: Place[];
  /** Sections stay mounted once visited, so their state survives switching. */
  visited: Section[];
  /** "new" or a project id while the editor drawer is open. */
  editor: string | null;
  /** Game to show when the Juegos section opens. */
  gameId: string | null;
  go: (place: Partial<Place>) => void;
  openProject: (id: string) => void;
  openGame: (id: string) => void;
  back: () => void;
  openEditor: (target: string | null) => void;
}

const visit = (visited: Section[], section: Section) =>
  visited.includes(section) ? visited : [...visited, section];

export const useNavStore = create<NavState>()(
  persist(
    (set, get) => ({
      section: "inicio",
      view: "kanban",
      projectId: null,
      history: [],
      visited: [],
      editor: null,
      gameId: null,
      // Entering or leaving a project morphs its card into the page and back.
      go: (place) =>
        morph(get().projectId, place.projectId ?? null, () =>
          set((s) => {
            const current: Place = { section: s.section, view: s.view, projectId: s.projectId };
            const next: Place = { ...current, projectId: null, ...place };
            return {
              ...next,
              visited: visit(s.visited, next.section),
              history: [...s.history, current].slice(-30),
            };
          }),
        ),
      openProject: (id) => get().go({ section: "proyectos", projectId: id }),
      openGame: (id) => {
        set({ gameId: id });
        get().go({ section: "juegos" });
      },
      back: () =>
        set((s) => {
          const previous = s.history.at(-1);
          if (!previous) return { projectId: null };
          return {
            ...previous,
            visited: visit(s.visited, previous.section),
            history: s.history.slice(0, -1),
          };
        }),
      openEditor: (editor) => set({ editor }),
    }),
    {
      name: "kanmi-nav",
      partialize: ({ section, view, projectId }) => ({ section, view, projectId }),
    },
  ),
);
