import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Overlay";
import { t } from "@/lib/i18n";
import { useNavStore } from "@/stores/navStore";
import { usePrefsStore } from "@/stores/prefsStore";
import { useProjectsStore } from "@/stores/projectsStore";

const POINTS: [string, string][] = [
  [
    "Crea un encargo en segundos",
    "Escribe «Mapa Volcán · Nova · 850 · viernes» y KANMI arma la checklist por áreas.",
  ],
  ["Sabe qué sigue", "La pantalla Ahora ordena tus acciones entre todos los encargos."],
  [
    "Tus juegos en un solo lugar",
    "Sistemas, bugs, versiones y una revisión de solo lectura de Studio.",
  ],
];

/** First-run welcome: shown once, only while there is nothing yet. */
export function Welcome() {
  const loaded = useProjectsStore((s) => s.loaded);
  const empty = useProjectsStore((s) => s.projects.length === 0);
  const welcomed = usePrefsStore((s) => s.prefs["ui.welcomed"]);
  const set = usePrefsStore((s) => s.set);
  const [closed, setClosed] = useState(false);
  const open = loaded && empty && welcomed !== "true" && !closed;

  const finish = (then?: () => void) => {
    setClosed(true);
    set("ui.welcomed", "true");
    then?.();
  };

  return (
    <Modal open={open} onClose={() => finish()} label={t("Bienvenido a KANMI")}>
      <h3 className="text-lg font-semibold">{t("Bienvenido a KANMI")}</h3>
      <ul className="mt-3 flex flex-col gap-3">
        {POINTS.map(([title, body]) => (
          <li key={title}>
            <p className="text-sm font-medium">{t(title)}</p>
            <p className="text-xs text-text-secondary">{t(body)}</p>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={() => finish()}>
          {t("Ahora no")}
        </Button>
        <Button onClick={() => finish(() => useNavStore.getState().go({ section: "juegos" }))}>
          {t("Agregar un juego")}
        </Button>
        <Button
          variant="primary"
          onClick={() => finish(() => useNavStore.getState().openEditor("new"))}
        >
          {t("Crear mi primer encargo")}
        </Button>
      </div>
    </Modal>
  );
}
