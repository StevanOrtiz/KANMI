import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/ui/Overlay";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { soft } from "@/lib/motion";
import { filterCommands, type Command } from "@/lib/palette";
import type { Game } from "@/lib/types";
import { useNavStore, type Section } from "@/stores/navStore";
import { useProjectsStore } from "@/stores/projectsStore";

const SECTIONS: [Section, string][] = [
  ["inicio", "Inicio"],
  ["proyectos", "Proyectos"],
  ["juegos", "Juegos"],
  ["enfoque", "Enfoque"],
  ["analiticas", "Analíticas"],
  ["herramientas", "Herramientas"],
  ["ajustes", "Ajustes"],
];

/** Ctrl/Cmd+K: jump anywhere or start something without leaving the keyboard. */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [games, setGames] = useState<Game[]>([]);
  const projects = useProjectsStore((s) => s.projects);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
    api.games.list().then(setGames, () => {});
  }, [open]);

  const commands = useMemo<Command[]>(() => {
    const nav = useNavStore.getState();
    return [
      {
        id: "new-project",
        label: t("Nuevo proyecto"),
        hint: t("Acción"),
        run: () => nav.openEditor("new"),
      },
      ...SECTIONS.map(([id, label]) => ({
        id: `go-${id}`,
        label: t(label),
        hint: t("Ir a"),
        run: () => nav.go({ section: id }),
      })),
      ...projects
        .filter((p) => !p.deletedAt)
        .map((p) => ({
          id: `project-${p.id}`,
          label: `${p.name} · ${p.client}`,
          hint: t("Proyecto"),
          run: () => nav.openProject(p.id),
        })),
      ...games.map((g) => ({
        id: `game-${g.id}`,
        label: g.name,
        hint: t("Juego"),
        run: () => nav.go({ section: "juegos" }),
      })),
    ];
  }, [projects, games]);

  const results = filterCommands(commands, query);
  const close = () => setOpen(false);

  function choose(command: Command | undefined) {
    if (!command) return;
    close();
    command.run();
  }

  return (
    <Modal open={open} onClose={close} label={t("Paleta de comandos")} className="w-[560px] p-3">
      <input
        autoFocus
        value={query}
        aria-label={t("Buscar un comando")}
        placeholder={t("Ir a, abrir o crear…")}
        className="w-full rounded-lg bg-transparent px-3 py-2 text-base text-text-primary placeholder:text-text-muted"
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            choose(results[active]);
          }
        }}
      />
      <ul role="listbox" className="mt-1 flex flex-col border-t border-bg-3 pt-1">
        {results.length === 0 && (
          <li className="px-3 py-3 text-sm text-text-muted">{t("Sin resultados")}</li>
        )}
        {results.map((command, i) => (
          <li key={command.id} role="option" aria-selected={i === active} className="relative">
            {i === active && (
              <motion.span
                layoutId="palette-active"
                transition={soft}
                className="absolute inset-0 rounded-lg bg-bg-2"
              />
            )}
            <button
              type="button"
              tabIndex={-1}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(command)}
              className="relative flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left text-sm"
            >
              <span className="truncate">{command.label}</span>
              <span className="shrink-0 text-xs text-text-muted">{command.hint}</span>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
