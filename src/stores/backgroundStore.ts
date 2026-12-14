import { create } from "zustand";
import { api } from "@/lib/api";
import type { Background } from "@/lib/types";

interface BackgroundState {
  items: Background[];
  load: () => Promise<void>;
}

export const useBackgroundStore = create<BackgroundState>((set) => ({
  items: [],
  load: async () => set({ items: await api.backgrounds.list() }),
}));
