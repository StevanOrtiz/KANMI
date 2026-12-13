import { create } from "zustand";

export interface Toast {
  id: number;
  kind: "success" | "error";
  message: string;
  detail?: string;
  retry?: () => void;
  undo?: () => void;
}

type Options = Pick<Toast, "detail" | "retry" | "undo"> & { duration?: number };

interface ToastState {
  toasts: Toast[];
  dismiss: (id: number) => void;
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

let nextId = 1;

function push(kind: Toast["kind"], message: string, { duration, ...options }: Options = {}) {
  const id = nextId++;
  // At most three on screen; the oldest gives way.
  useToastStore.setState((s) => ({
    toasts: [...s.toasts, { id, kind, message, ...options }].slice(-3),
  }));
  // Errors stay until dismissed; success goes away on its own.
  const ms = duration ?? (kind === "success" ? 3000 : undefined);
  if (ms) setTimeout(() => useToastStore.getState().dismiss(id), ms);
}

export const toast = {
  success: (message: string, options?: Options) => push("success", message, options),
  error: (message: string, options?: Options) => push("error", message, options),
};
