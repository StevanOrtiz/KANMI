import { t } from "@/lib/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { open as pickFile, save as pickTarget } from "@tauri-apps/plugin-dialog";
import { AnimatePresence, motion } from "framer-motion";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/Overlay";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { isTauri, onBackend } from "@/lib/platform";
import type { Conversion, ConversionTarget } from "@/lib/types";
import { toast } from "@/stores/toastStore";

const SOURCES = [
  "png",
  "jpg",
  "jpeg",
  "webp",
  "svg",
  "gif",
  "pdf",
  "docx",
  "doc",
  "xlsx",
  "csv",
  "json",
  "pptx",
  "txt",
  "rtf",
  "odt",
  "mp3",
  "m4a",
  "fbx",
  "obj",
];

const ENGINES = {
  ffmpeg: "FFmpeg",
  libreoffice: "LibreOffice",
  blender: "Blender",
  native: "",
} as const;

const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;
const extensionOf = (path: string) => fileName(path).split(".").pop()?.toLowerCase() ?? "";

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function daysLeft(item: Conversion) {
  const days = Math.ceil((Date.parse(item.expiresAt) - Date.now()) / 86_400_000);
  return days <= 1 ? t("Se borra mañana") : t("Se borra en {0} días", days);
}

/** Asks where to put the result; the dialog is the user's confirmation. */
async function saveCopy(item: Conversion) {
  const target = isTauri
    ? await pickTarget({
        defaultPath: item.name,
        filters: [{ name: item.to.toUpperCase(), extensions: [item.to] }],
      })
    : item.name;
  if (!target) return false;
  await api.converter.save(item.id, target);
  toast.success(
    item.files > 1 ? t("Guardados {0} archivos", item.files) : t("Guardado: {0}", fileName(target)),
  );
  return true;
}

export function Converter() {
  const [source, setSource] = useState<string | null>(null);
  const [targets, setTargets] = useState<ConversionTarget[]>([]);
  const [to, setTo] = useState("");
  /** Job id while converting; percent is null when the engine can't tell. */
  const [job, setJob] = useState<{ id: string; percent: number | null } | null>(null);
  const [result, setResult] = useState<Conversion | null>(null);
  const [history, setHistory] = useState<Conversion[]>([]);
  const [clearing, setClearing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const target = targets.find((t) => t.ext === to);

  const refresh = useCallback(async () => setHistory(await api.converter.list()), []);

  useEffect(() => {
    void refresh().catch(() => {});
    return onBackend<{ job: string; percent: number }>("convert:progress", (step) =>
      setJob((current) =>
        current?.id === step.job ? { ...current, percent: step.percent } : current,
      ),
    );
  }, [refresh]);

  async function choose(path: string) {
    const options = await api.converter.targets(extensionOf(path));
    if (options.length === 0) {
      toast.error(t("Ese formato no se puede convertir."));
      return;
    }
    setSource(path);
    setTargets(options);
    setTo(options[0].ext);
    setResult(null);
  }

  async function browse() {
    if (!isTauri) return input.current?.click();
    const path = await pickFile({ filters: [{ name: t("Compatibles"), extensions: SOURCES }] });
    if (typeof path === "string") await choose(path);
  }

  async function run() {
    if (!source || !target) return;
    const id = crypto.randomUUID();
    setJob({ id, percent: null });
    setResult(null);
    try {
      setResult(await api.converter.convert(id, source, target.ext));
      await refresh();
    } catch {
      // api already showed why.
    } finally {
      setJob(null);
    }
  }

  async function remove(id: string) {
    await api.converter.remove(id);
    if (result?.id === id) setResult(null);
    await refresh();
  }

  async function save(item: Conversion) {
    if (await saveCopy(item)) await refresh();
  }

  return (
    <>
      <Card className="flex flex-col gap-4">
        <CardTitle>{t("Convertir archivos")}</CardTitle>
        <input
          ref={input}
          type="file"
          accept={SOURCES.map((s) => `.${s}`).join(",")}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void choose(file.name).catch(() => {});
          }}
        />
        <button
          type="button"
          disabled={!!job}
          onClick={() => void browse().catch(() => {})}
          className="cursor-pointer rounded-xl border border-dashed border-bg-4 px-4 py-6 text-sm hover:border-accent disabled:cursor-not-allowed"
        >
          {source ? (
            <>
              <span className="block truncate font-medium">{fileName(source)}</span>
              <span className="text-xs text-text-muted">{t("Cambiar archivo")}</span>
            </>
          ) : (
            <>
              <span className="block font-medium">{t("Elegir archivo")}</span>
              <span className="text-xs text-text-muted">
                {t("Imágenes, documentos, audio y modelos 3D")}
              </span>
            </>
          )}
        </button>

        {source && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-text-muted">{t("Convertir a")}</span>
            {targets.map((t) => (
              <Button
                key={t.ext}
                variant={t.ext === to ? "primary" : "secondary"}
                aria-pressed={t.ext === to}
                disabled={!!job}
                onClick={() => setTo(t.ext)}
              >
                {t.ext.toUpperCase()}
              </Button>
            ))}
            <Button
              variant="primary"
              className="ml-auto"
              disabled={!!job || !target?.ready}
              onClick={() => void run()}
            >
              {t("Convertir")}
            </Button>
          </div>
        )}
        {target && !target.ready && (
          <p className="text-xs text-warning" role="alert">
            {t("Falta instalar")} {ENGINES[target.engine] || t("un programa")}
            {t(". Después volvé a elegir el archivo.")}
          </p>
        )}

        {job && (
          <div className="flex flex-col gap-1">
            <div
              role="progressbar"
              aria-label={t("Progreso de la conversión")}
              aria-valuenow={job.percent ?? undefined}
              className="relative h-2 overflow-hidden rounded-full bg-bg-3"
            >
              {job.percent === null ? (
                <motion.span
                  className="absolute inset-y-0 w-1/3 rounded-full bg-accent"
                  animate={{ left: ["-33%", "100%"] }}
                  transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut" }}
                />
              ) : (
                <motion.span
                  className="absolute inset-y-0 left-0 rounded-full bg-accent"
                  animate={{ width: `${job.percent}%` }}
                />
              )}
            </div>
            <p className="text-xs text-text-muted">
              {t("Convirtiendo")}
              {job.percent === null ? "…" : ` ${job.percent}%`}
            </p>
          </div>
        )}

        <AnimatePresence>
          {result && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-success/40 p-3"
            >
              <p className="min-w-0 flex-1 text-sm">
                <span className="block truncate font-medium">{result.name}</span>
                <span className="text-xs text-text-muted">
                  {t("Listo ·")} {formatSize(result.size)}
                  {t(". ¿Guardar el archivo?")}
                </span>
              </p>
              <Button
                variant="primary"
                onClick={() =>
                  void save(result)
                    .then(() => setResult(null))
                    .catch(() => {})
                }
              >
                {t("Guardar")}
              </Button>
              <Button onClick={() => void remove(result.id).catch(() => {})}>
                {t("Descartar")}
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </Card>

      <Card className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <CardTitle>{t("Historial")}</CardTitle>
          {history.length > 0 && (
            <Button variant="ghost" onClick={() => setClearing(true)}>
              {t("Vaciar")}
            </Button>
          )}
        </div>
        <p className="text-xs text-text-muted">
          {t("Cada archivo se borra solo después de 7 días.")}
        </p>
        {history.length === 0 && (
          <p className="text-sm text-text-muted">{t("Todavía no convertiste nada.")}</p>
        )}
        <AnimatePresence initial={false}>
          {history.map((item) => (
            <motion.div
              key={item.id}
              layout
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="flex items-center gap-2"
            >
              <p className="min-w-0 flex-1 text-sm">
                <span className="block truncate">{item.name}</span>
                <span className="text-xs text-text-muted">
                  {item.from.toUpperCase()} → {item.to.toUpperCase()} · {formatSize(item.size)} ·{" "}
                  <span className={cn(item.saved && "text-success")}>
                    {item.saved ? t("Guardado") : t("Sin guardar")}
                  </span>{" "}
                  · {daysLeft(item)}
                </span>
              </p>
              <Button onClick={() => void save(item).catch(() => {})}>{t("Guardar")}</Button>
              <Button
                variant="ghost"
                aria-label={t("Borrar {0}", item.name)}
                onClick={() => void remove(item.id).catch(() => {})}
              >
                ✕
              </Button>
            </motion.div>
          ))}
        </AnimatePresence>
      </Card>

      <ConfirmDialog
        open={clearing}
        title={t("¿Vaciar el historial?")}
        body={t(
          "Se borran los archivos convertidos que guarda la app. Las copias que ya guardaste no se tocan.",
        )}
        confirmLabel={t("Vaciar")}
        onConfirm={async () => {
          await api.converter.clear();
          setResult(null);
          await refresh();
        }}
        onClose={() => setClearing(false)}
      />
    </>
  );
}
