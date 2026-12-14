import { t } from "@/lib/i18n";
import { create } from "zustand";
import { api } from "@/lib/api";
import { toast } from "@/stores/toastStore";

interface FocusState {
  projectId: string;
  stepId: string;
  durationMin: number;
  /** Epoch ms when the current run started; null while paused. */
  startedAt: number | null;
  /** Seconds accumulated by previous runs of this session. */
  banked: number;
  finished: boolean;
  select: (projectId: string, stepId?: string) => void;
  setDuration: (minutes: number) => void;
  start: () => void;
  pause: () => void;
  reset: () => void;
  /** Called on a timer; ends the session once the time is up. */
  tick: () => void;
}

/** Time is derived from the clock, so it stays right whatever screen is open
 * or however much the webview throttles timers. */
export function elapsedSeconds(s: Pick<FocusState, "startedAt" | "banked">, now = Date.now()) {
  return s.banked + (s.startedAt === null ? 0 : Math.floor((now - s.startedAt) / 1000));
}

/** Writes the current run's time to the project. */
function record(s: FocusState, seconds: number) {
  if (!s.projectId || s.startedAt === null || seconds < 1) return;
  void api.time
    .add(s.projectId, s.stepId || null, seconds, new Date(s.startedAt).toISOString())
    .then(() => toast.success(t("Tiempo guardado en el proyecto")))
    .catch(() => {});
}

export const useFocusStore = create<FocusState>((set, get) => ({
  projectId: "",
  stepId: "",
  durationMin: 25,
  startedAt: null,
  banked: 0,
  finished: false,

  select: (projectId, stepId = "") => {
    get().pause();
    set({ projectId, stepId, banked: 0, finished: false });
  },
  setDuration: (durationMin) => set({ durationMin, banked: 0, startedAt: null, finished: false }),
  start: () =>
    set((s) => ({
      startedAt: Date.now(),
      banked: s.finished ? 0 : s.banked,
      finished: false,
    })),
  pause: () => {
    const s = get();
    if (s.startedAt === null) return;
    const total = elapsedSeconds(s);
    record(s, total - s.banked);
    set({ startedAt: null, banked: total });
  },
  reset: () => {
    get().pause();
    set({ banked: 0, finished: false });
  },
  tick: () => {
    const s = get();
    const limit = s.durationMin * 60;
    if (s.startedAt === null || elapsedSeconds(s) < limit) return;
    record(s, limit - s.banked);
    set({ startedAt: null, banked: limit, finished: true });
    void api.reminders.completeFocusSession().catch(() => {});
  },
}));
