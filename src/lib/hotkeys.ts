import { useEffect } from "react";
import { overlayOpen } from "@/components/ui/Overlay";
import { useNavStore, type Section } from "@/stores/navStore";

export const SECTIONS: Section[] = [
  "inicio",
  "proyectos",
  "juegos",
  "enfoque",
  "analiticas",
  "herramientas",
  "ajustes",
];

export const HOTKEYS: [string, string][] = [
  ["N", "Nuevo proyecto"],
  ["/", "Buscar"],
  ["Ctrl K", "Paleta de comandos"],
  ["E", "Editar el proyecto abierto"],
  ["Esc", "Cerrar o volver"],
  ["1 – 7", "Cambiar de sección"],
  ["?", "Ver estos atajos"],
];

function typing(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  );
}

export function useHotkeys(showHelp: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || overlayOpen()) return;
      const nav = useNavStore.getState();
      const key = e.key.toLowerCase();
      if (key === "n") nav.openEditor("new");
      else if (key === "/") document.getElementById("global-search")?.focus();
      else if (key === "e" && nav.projectId) nav.openEditor(nav.projectId);
      else if (key === "escape" && nav.projectId) nav.go({ section: "proyectos" });
      else if (key === "?") showHelp();
      else if (SECTIONS[Number(key) - 1]) nav.go({ section: SECTIONS[Number(key) - 1] });
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showHelp]);
}
