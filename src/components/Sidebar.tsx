import { t } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/Button";
import { TextInput } from "@/components/ui/Field";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/useNow";
import { elapsedSeconds, useFocusStore } from "@/stores/focusStore";
import { useNavStore, type Section } from "@/stores/navStore";
import { usePrefsStore } from "@/stores/prefsStore";
import { useProjectsStore } from "@/stores/projectsStore";
import type { SearchResult } from "@/lib/types";

const NAV: { id: Section; label: string; icon: string }[] = [
  { id: "inicio", label: "Inicio", icon: "◧" },
  { id: "proyectos", label: "Proyectos", icon: "▤" },
  { id: "juegos", label: "Juegos", icon: "◆" },
  { id: "enfoque", label: "Enfoque", icon: "◎" },
  { id: "analiticas", label: "Analíticas", icon: "▲" },
  { id: "herramientas", label: "Herramientas", icon: "⇄" },
  { id: "ajustes", label: "Ajustes", icon: "⚙" },
];

export function formatClock(seconds: number) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
}

function Search() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const openProject = useNavStore((s) => s.openProject);

  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      if (!query.trim()) return setResults([]);
      api.projects.search(query).then(
        (r) => current && setResults(r),
        () => {},
      );
    }, 150);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query]);

  function open(id: string) {
    setQuery("");
    (document.activeElement as HTMLElement | null)?.blur();
    openProject(id);
  }

  return (
    <div className="relative">
      <TextInput
        id="global-search"
        aria-label={t("Buscar proyectos, clientes y notas")}
        placeholder={t("Buscar  /")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setQuery("");
            e.currentTarget.blur();
          }
          if (e.key === "Enter" && results[0]) open(results[0].projectId);
        }}
      />
      {query.trim() && (
        <div className="glass-strong absolute left-0 top-full z-30 mt-1 w-72 rounded-xl p-1 shadow-xl">
          {results.length === 0 && (
            <p className="px-3 py-2 text-xs text-text-muted">{t("Sin resultados")}</p>
          )}
          {results.map((r) => (
            <button
              key={r.projectId}
              type="button"
              onClick={() => open(r.projectId)}
              className="block w-full cursor-pointer rounded-lg px-3 py-2 text-left hover:bg-bg-3"
            >
              <span className="block truncate text-sm">{r.title}</span>
              <span className="block truncate text-xs text-text-muted">
                {r.subtitle} · {r.matched}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function MiniTimer({ collapsed }: { collapsed: boolean }) {
  const focus = useFocusStore();
  const now = useNow(1000);
  const go = useNavStore((s) => s.go);
  const name = useProjectsStore((s) => s.projects.find((p) => p.id === focus.projectId)?.name);
  if (focus.startedAt === null && focus.banked === 0) return null;
  const left = Math.max(focus.durationMin * 60 - elapsedSeconds(focus, now.getTime()), 0);
  return (
    <button
      type="button"
      onClick={() => go({ section: "enfoque" })}
      aria-label={t("Ver temporizador")}
      className="mt-auto cursor-pointer rounded-lg bg-accent-muted px-2 py-2 text-left"
    >
      <span className="block text-sm font-semibold tabular-nums">
        {focus.finished ? "✓" : formatClock(left)}
      </span>
      {!collapsed && (
        <span className="block truncate text-xs text-text-muted">{name ?? t("Enfoque")}</span>
      )}
    </button>
  );
}

export function Sidebar() {
  const section = useNavStore((s) => s.section);
  const go = useNavStore((s) => s.go);
  const openEditor = useNavStore((s) => s.openEditor);
  const collapsed = usePrefsStore((s) => s.prefs["ui.sidebar_collapsed"] === "true");
  const setPref = usePrefsStore((s) => s.set);

  return (
    <aside
      className={cn(
        "glass relative z-20 my-3 ml-3 flex shrink-0 flex-col gap-2 p-3",
        collapsed ? "w-16" : "w-56",
      )}
    >
      <div className="flex items-center justify-between gap-2 px-1">
        {!collapsed && (
          <h1 className="flex items-center gap-2 truncate text-sm font-semibold">
            <img src="/logo.png" alt="" className="h-7 w-7" />
            KANMI
          </h1>
        )}
        <button
          type="button"
          aria-label={collapsed ? t("Expandir menú") : t("Contraer menú")}
          onClick={() => setPref("ui.sidebar_collapsed", collapsed ? "false" : "true")}
          className="cursor-pointer rounded-md px-2 py-1 text-text-muted hover:text-text-primary"
        >
          {collapsed ? "»" : "«"}
        </button>
      </div>

      {!collapsed && <Search />}
      <Button
        variant="primary"
        aria-label={t("Nuevo proyecto")}
        onClick={() => openEditor("new")}
        className="px-2"
      >
        {collapsed ? "+" : t("+ Nuevo proyecto")}
      </Button>

      <nav className="mt-2 flex flex-col gap-1">
        {NAV.map((item) => {
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-label={t(item.label)}
              aria-current={active ? "page" : undefined}
              onClick={() => go({ section: item.id })}
              className={cn(
                "relative flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium",
                active ? "text-text-primary" : "text-text-secondary hover:text-text-primary",
              )}
            >
              {active && (
                <motion.span
                  layoutId="sidebar-active"
                  className="glass-pill absolute inset-0 rounded-lg"
                />
              )}
              <span aria-hidden className="relative w-4 text-center">
                {item.icon}
              </span>
              {!collapsed && <span className="relative">{t(item.label)}</span>}
            </button>
          );
        })}
      </nav>

      <MiniTimer collapsed={collapsed} />
    </aside>
  );
}
