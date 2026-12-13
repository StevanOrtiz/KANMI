import { useEffect } from "react";
import { AnimatePresence, MotionConfig } from "framer-motion";
import { Sidebar } from "@/components/Sidebar";
import { PageTransition } from "@/components/PageTransition";
import { ReminderOverlay } from "@/components/ReminderOverlay";
import { QuickCaptureModal } from "@/components/QuickCaptureModal";
import { BootSplash } from "@/components/BootSplash";
import { useUIStore } from "@/stores/uiStore";
import { useProjectsStore } from "@/stores/projectsStore";
import { ResumenPage } from "@/pages/ResumenPage";
import { ProyectosPage } from "@/pages/ProyectosPage";
import { CompletadosPage } from "@/pages/CompletadosPage";
import { FocusPage } from "@/pages/FocusPage";
import { CalendarioPage } from "@/pages/CalendarioPage";
import { AnaliticasPage } from "@/pages/AnaliticasPage";
import { SettingsPage } from "@/pages/SettingsPage";

const PAGES = {
  resumen: ResumenPage,
  proyectos: ProyectosPage,
  completados: CompletadosPage,
  enfoque: FocusPage,
  calendario: CalendarioPage,
  analiticas: AnaliticasPage,
  settings: SettingsPage,
};

function App() {
  const activeTab = useUIStore((s) => s.activeTab);
  const animationIntensity = useUIStore((s) => s.animationIntensity);
  const loadPersistedSettings = useUIStore((s) => s.loadPersistedSettings);
  const ActivePage = PAGES[activeTab];

  useEffect(() => {
    loadPersistedSettings();
  }, [loadPersistedSettings]);

  const refreshSilently = useProjectsStore((s) => s.refreshSilently);
  useEffect(() => {
    const id = window.setInterval(refreshSilently, 3000);
    window.addEventListener("focus", refreshSilently);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", refreshSilently);
    };
  }, [refreshSilently]);

  return (
    <MotionConfig reducedMotion={animationIntensity === "full" ? "never" : "always"}>
      <div
        className="flex h-screen w-screen overflow-hidden bg-bg-0"
        data-animation={animationIntensity}
      >
        <Sidebar />
        <main className="relative flex-1 overflow-y-auto">
          <AnimatePresence mode="wait">
            <PageTransition key={activeTab}>
              <ActivePage />
            </PageTransition>
          </AnimatePresence>
        </main>
        <ReminderOverlay />
        <QuickCaptureModal />
        <BootSplash />
      </div>
    </MotionConfig>
  );
}

export default App;
