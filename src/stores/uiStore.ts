import { create } from "zustand";
import { api } from "@/lib/api";

export type TabId =
  | "resumen"
  | "proyectos"
  | "completados"
  | "enfoque"
  | "calendario"
  | "analiticas"
  | "settings";

export type AnimationIntensity = "full" | "reduced" | "off";

interface UIState {
  activeTab: TabId;
  setActiveTab: (tab: TabId) => void;
  animationIntensity: AnimationIntensity;
  setAnimationIntensity: (intensity: AnimationIntensity) => void;
  loadPersistedSettings: () => Promise<void>;
}

export const useUIStore = create<UIState>((set) => ({
  activeTab: "resumen",
  setActiveTab: (tab) => set({ activeTab: tab }),
  animationIntensity: "full",
  setAnimationIntensity: (intensity) => {
    set({ animationIntensity: intensity });
    api.settings.set("ui.animation_intensity", intensity);
  },
  loadPersistedSettings: async () => {
    const stored = await api.settings.get("ui.animation_intensity");
    if (stored === "full" || stored === "reduced" || stored === "off") {
      set({ animationIntensity: stored });
    }
  },
}));
