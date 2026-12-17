import { useState } from "react";
import { Progress } from "@/components/ui/Progress";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { Segmented } from "@/components/ui/Field";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { fileName, pickFiles, pickFolder } from "@/lib/pick";
import type { ImageResult } from "@/lib/types";
import { toast } from "@/stores/toastStore";

type Preset = "icon" | "thumbnail" | "texture";

const PRESETS: { value: Preset; label: string; help: string }[] = [
  { value: "icon", label: "Ícono 512", help: "512 × 512, recortado desde el centro" },
  {
    value: "thumbnail",
    label: "Miniatura 1920×1080",
    help: "1920 × 1080, recortada desde el centro",
  },
  {
    value: "texture",
    label: "Textura 1024",
    help: "Se reduce a 1024 como máximo; nunca se agranda",
  },
];

export function ImageTools() {
  const [files, setFiles] = useState<string[]>([]);
  const [preset, setPreset] = useState<Preset>("icon");
  const [results, setResults] = useState<ImageResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);

  async function choose() {
    const picked = await pickFiles(["png", "jpg", "jpeg", "webp"]);
    if (picked.length) {
      setFiles(picked);
      setResults(null);
    }
  }

  async function run() {
    const dir = await pickFolder();
    if (!dir) return;
    setBusy(true);
    setDone(0);
    setResults(null);
    try {
      const all: ImageResult[] = [];
      for (const file of files) {
        all.push(...(await api.assets.prepareImages([file], preset, dir)));
        setDone(all.length);
      }
      setResults(all);
      const ok = all.filter((r) => !r.error).length;
      toast.success(t("{0} de {1} imágenes listas", ok, all.length));
    } catch {
      /* the failed command already showed a toast */
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-3">
      <CardTitle>{t("Imágenes para Roblox")}</CardTitle>
      <Segmented value={preset} options={PRESETS} onChange={setPreset} />
      <p className="text-xs text-text-secondary">
        {t(PRESETS.find((p) => p.value === preset)!.help)}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => void choose()}>{t("Elegir imágenes")}</Button>
        <Button variant="primary" disabled={busy || files.length === 0} onClick={() => void run()}>
          {busy ? t("Procesando…") : t("Procesar en una carpeta")}
        </Button>
        {files.length > 0 && (
          <span className="text-xs text-text-secondary">
            {t("{0} imágenes elegidas", files.length)}
          </span>
        )}
      </div>
      {busy && (
        <Progress
          label={t("Procesando…")}
          value={(done / Math.max(1, files.length)) * 100}
          detail={t("{0} de {1}", done, files.length)}
        />
      )}
      {results && !busy ? (
        <ul className="flex flex-col gap-1 text-sm">
          {results.map((r) => (
            <li key={r.file} className="flex justify-between gap-3">
              <span className="truncate">{r.file}</span>
              <span className={r.error ? "text-danger" : "text-text-secondary"}>
                {r.error ?? `${r.width} × ${r.height} → ${fileName(r.output ?? "")}`}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-text-muted">
          {t(
            "Los originales no se tocan: las copias se guardan como PNG en la carpeta que elijas.",
          )}
        </p>
      )}
    </Card>
  );
}
