import { t } from "@/lib/i18n";
import { useRef, useState } from "react";
import { open as pickFile } from "@tauri-apps/plugin-dialog";
import { AnimatePresence, motion } from "framer-motion";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/Overlay";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { isTauri, toDisplayUrl } from "@/lib/platform";
import { useBackgroundStore } from "@/stores/backgroundStore";
import { usePrefsStore } from "@/stores/prefsStore";

export function Backgrounds() {
  const { items, load } = useBackgroundStore();
  const selected = usePrefsStore((s) => s.prefs["ui.background"]);
  const set = usePrefsStore((s) => s.set);
  const input = useRef<HTMLInputElement>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  /** Copies the image into the wallpaper folder and applies it. */
  async function apply(source: string) {
    const added = await api.backgrounds.add(source);
    await load();
    set("ui.background", added.name);
  }

  async function add() {
    if (!isTauri) return input.current?.click();
    const path = await pickFile({
      filters: [{ name: t("Imágenes"), extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp"] }],
    });
    if (typeof path === "string") await apply(path);
  }

  return (
    <Card className="flex max-w-2xl flex-col gap-4">
      <CardTitle>{t("Fondo")}</CardTitle>
      <p className="text-xs text-text-muted">
        {t(
          "Las imágenes se copian a C:\\CommissionSuite\\Fondos. Podés agregar o quitar archivos ahí mismo.",
        )}
      </p>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => void apply(reader.result as string).catch(() => {});
          reader.readAsDataURL(file);
        }}
      />
      <div className="grid grid-cols-3 gap-3">
        <button
          type="button"
          aria-pressed={!selected}
          onClick={() => set("ui.background", "")}
          className={cn(
            "aspect-video cursor-pointer rounded-xl border-2 bg-bg-0 text-xs",
            selected ? "border-bg-3 text-text-muted" : "border-accent",
          )}
        >
          {t("Sin imagen")}
        </button>
        <AnimatePresence>
          {items.map((b) => (
            <motion.div
              key={b.name}
              layout
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              className="group relative"
            >
              <button
                type="button"
                aria-label={t("Usar {0}", b.name)}
                aria-pressed={selected === b.name}
                title={b.name}
                onClick={() => set("ui.background", b.name)}
                className={cn(
                  "block aspect-video w-full cursor-pointer overflow-hidden rounded-xl border-2",
                  selected === b.name ? "border-accent" : "border-transparent",
                )}
              >
                <img src={toDisplayUrl(b.path)} alt="" className="h-full w-full object-cover" />
              </button>
              <button
                type="button"
                aria-label={t("Borrar {0}", b.name)}
                onClick={() => setRemoving(b.name)}
                className="absolute right-1.5 top-1.5 cursor-pointer rounded-full bg-black/60 px-2 py-0.5 text-xs text-white opacity-0 focus:opacity-100 group-hover:opacity-100"
              >
                ✕
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <div className="flex gap-2">
        <Button variant="primary" onClick={() => void add().catch(() => {})}>
          {t("Agregar imagen")}
        </Button>
        <Button
          disabled={!isTauri}
          onClick={() => void api.backgrounds.openFolder().catch(() => {})}
        >
          {t("Abrir carpeta")}
        </Button>
      </div>
      <ConfirmDialog
        open={!!removing}
        title={t("¿Borrar este fondo?")}
        body={t("Se elimina {0} de la carpeta de fondos.", removing)}
        confirmLabel={t("Borrar")}
        onConfirm={async () => {
          await api.backgrounds.remove(removing!);
          if (selected === removing) set("ui.background", "");
          await load();
        }}
        onClose={() => setRemoving(null)}
      />
    </Card>
  );
}
