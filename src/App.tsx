import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { MotionConfig, useReducedMotion } from "framer-motion";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ProjectEditor } from "@/components/ProjectEditor";
import {
  BootSplash,
  QuickCaptureModal,
  ReminderOverlay,
  UpdateBanner,
} from "@/components/ShellOverlays";
import { Sidebar } from "@/components/Sidebar";
import { Modal } from "@/components/ui/Overlay";
import { Toaster } from "@/components/ui/Toaster";
import { api } from "@/lib/api";
import { HOTKEYS, useHotkeys } from "@/lib/hotkeys";
import { onBackend } from "@/lib/platform";
import { FocusPage } from "@/pages/FocusPage";
import { InicioPage } from "@/pages/InicioPage";
import { ProyectosPage } from "@/pages/proyectos/ProyectosPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { useFocusStore } from "@/stores/focusStore";
import { useNavStore, type Section } from "@/stores/navStore";
import { usePrefsStore } from "@/stores/prefsStore";
import { useProjectsStore } from "@/stores/projectsStore";
import { toast } from "@/stores/toastStore";

const AnaliticasPage = lazy(() => import("@/pages/AnaliticasPage"));

const PAGES: Record<Section, { name: string; Page: React.ComponentType }> = {
  inicio: { name: "Inicio", Page: InicioPage },
  proyectos: { name: "Proyectos", Page: ProyectosPage },
  enfoque: { name: "Enfoque", Page: FocusPage },
  analiticas: { name: "Analíticas", Page: AnaliticasPage },
  ajustes: { name: "Ajustes", Page: SettingsPage },
};

function useTheme() {
  const theme = usePrefsStore((s) => s.prefs["ui.theme"]);
  const glass = usePrefsStore((s) => s.prefs["ui.glass"]);
  useEffect(() => {
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme =
        theme === "system" ? (dark.matches ? "dark" : "light") : theme;
      document.documentElement.dataset.glass = glass;
    };
    apply();
    dark.addEventListener("change", apply);
    return () => dark.removeEventListener("change", apply);
  }, [theme, glass]);
}

export default function App() {
  const section = useNavStore((s) => s.section);
  const visited = useNavStore((s) => s.visited);
  const animation = usePrefsStore((s) => s.prefs["ui.animation_intensity"]);
  const refresh = useProjectsStore((s) => s.refresh);
  const reducedByOs = useReducedMotion();
  const [help, setHelp] = useState(false);
  useTheme();
  useHotkeys(useCallback(() => setHelp(true), []));

  useEffect(() => {
    void usePrefsStore
      .getState()
      .load()
      .catch(() => {});
    void refresh().catch(() => {});
    // The backend watches the database, including writes from the MCP server.
    return onBackend("projects:changed", () => void refresh().catch(() => {}));
  }, [refresh]);

  // Problems nobody awaits: tell the user about the shortcut, log the rest.
  useEffect(() => {
    void api.app.info().then(
      ({ shortcutError }) => {
        if (shortcutError) toast.error(`${shortcutError}. Cambialo en Ajustes.`);
      },
      () => {},
    );
    const log = (message: string) => void api.app.logError(message).catch(() => {});
    const onError = (e: ErrorEvent) => log(e.message);
    const onRejection = (e: PromiseRejectionEvent) => log(String(e.reason));
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => useFocusStore.getState().tick(), 500);
    return () => clearInterval(timer);
  }, []);

  const shown = visited.includes(section) ? visited : [...visited, section];

  return (
    <MotionConfig reducedMotion={animation !== "full" || reducedByOs ? "always" : "never"}>
      <div className="backdrop" aria-hidden>
        <span />
        <span />
        <span />
      </div>
      <div className="app-shell relative flex h-screen w-screen overflow-hidden">
        <Sidebar />
        <div className="app-main flex min-w-0 flex-1 flex-col">
          <UpdateBanner />
          {shown.map((id) => {
            const { name, Page } = PAGES[id];
            return (
              <main key={id} hidden={id !== section} className="app-main flex-1 overflow-y-auto">
                <ErrorBoundary name={name}>
                  <Suspense fallback={<p className="p-6 text-sm text-text-muted">Cargando...</p>}>
                    <Page />
                  </Suspense>
                </ErrorBoundary>
              </main>
            );
          })}
        </div>
      </div>
      <ProjectEditor />
      <QuickCaptureModal onSaved={() => void refresh().catch(() => {})} />
      <ReminderOverlay />
      <Modal open={help} onClose={() => setHelp(false)} label="Atajos de teclado">
        <h3 className="mb-3 text-base font-semibold">Atajos de teclado</h3>
        <dl className="grid grid-cols-[4rem_1fr] gap-y-2 text-sm">
          {HOTKEYS.map(([key, what]) => (
            <div key={key} className="contents">
              <dt className="font-mono text-text-muted">{key}</dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
      </Modal>
      <Toaster />
      <BootSplash />
    </MotionConfig>
  );
}
