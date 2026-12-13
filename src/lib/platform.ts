import { convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** False when the UI is previewed in a plain browser (mock data). */
export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Subscribes to a backend event; returns the cleanup for `useEffect`. */
export function onBackend<T = unknown>(event: string, handler: (payload: T) => void): () => void {
  if (!isTauri) return () => {};
  const unlisten = listen<T>(event, (e) => handler(e.payload));
  return () => {
    void unlisten.then((fn) => fn());
  };
}

export function toDisplayUrl(filePath: string): string {
  return isTauri ? convertFileSrc(filePath) : filePath;
}
