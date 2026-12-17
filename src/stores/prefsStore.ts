import { create } from "zustand";
import { api } from "@/lib/api";
import { RULES } from "@/lib/constants";

export interface Prefs {
  "ui.theme": "system" | "light" | "dark";
  "ui.glass": "true" | "false";
  /** File name inside the wallpaper folder, or "" for none. */
  "ui.background": string;
  "ui.animation_intensity": "full" | "reduced" | "off";
  "ui.sidebar_collapsed": "true" | "false";
  /** The first-run welcome was seen. */
  "ui.welcomed": "true" | "false";
  "general.currency": string;
  "general.locale": string;
}

const DEFAULTS: Prefs = {
  "ui.theme": "dark",
  "ui.glass": "true",
  "ui.background": "",
  "ui.animation_intensity": "full",
  "ui.sidebar_collapsed": "false",
  "ui.welcomed": "false",
  "general.currency": RULES.defaultCurrency,
  "general.locale": "es-CO",
};

interface PrefsState {
  prefs: Prefs;
  set: <K extends keyof Prefs>(key: K, value: Prefs[K]) => void;
  load: () => Promise<void>;
}

export const usePrefsStore = create<PrefsState>((set) => ({
  prefs: DEFAULTS,
  set: (key, value) => {
    set((s) => ({ prefs: { ...s.prefs, [key]: value } }));
    void api.settings.set(key, value).catch(() => {});
  },
  load: async () => {
    const stored = await api.settings.getAll();
    set({ prefs: { ...DEFAULTS, ...(stored as Partial<Prefs>) } });
  },
}));

/** Amount in `currency` (default: the base currency), in the chosen locale. */
export function useMoney() {
  const locale = usePrefsStore((s) => s.prefs["general.locale"]);
  const base = usePrefsStore((s) => s.prefs["general.currency"]);
  return (amount: number, currency: string = base) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
      minimumFractionDigits: 0,
    }).format(amount);
}

export function useLocale() {
  return usePrefsStore((s) => s.prefs["general.locale"]);
}
