import { motion } from "framer-motion";
import { useUIStore, type TabId } from "@/stores/uiStore";
import { cn } from "@/lib/cn";

const NAV_ITEMS: { id: TabId; label: string; icon: string }[] = [
  { id: "resumen", label: "Resumen", icon: "◧" },
  { id: "proyectos", label: "Proyectos", icon: "▤" },
  { id: "completados", label: "Completados", icon: "✓" },
  { id: "enfoque", label: "Enfoque", icon: "◎" },
  { id: "calendario", label: "Calendario", icon: "▦" },
  { id: "analiticas", label: "Analíticas", icon: "▲" },
  { id: "settings", label: "Settings", icon: "⚙" },
];

export function Sidebar() {
  const activeTab = useUIStore((s) => s.activeTab);
  const setActiveTab = useUIStore((s) => s.setActiveTab);

  return (
    <aside className="flex h-full w-56 shrink-0 flex-col gap-1 border-r border-bg-2 bg-bg-1 p-3">
      <div className="mb-4 px-2 pt-2">
        <h1 className="text-sm font-semibold tracking-tight text-text-primary">
          Commission Suite
        </h1>
      </div>

      <nav className="flex flex-col gap-1">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={cn(
                "relative flex items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors cursor-pointer",
                isActive
                  ? "text-text-primary"
                  : "text-text-secondary hover:text-text-primary",
              )}
            >
              {isActive && (
                <motion.div
                  layoutId="sidebar-active"
                  className="absolute inset-0 rounded-lg bg-bg-3"
                  transition={{ type: "spring", stiffness: 400, damping: 32 }}
                />
              )}
              <span className="relative z-10 w-4 text-center text-text-muted">
                {item.icon}
              </span>
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
