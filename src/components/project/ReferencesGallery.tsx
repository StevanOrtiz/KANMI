import { t } from "@/lib/i18n";
import { useEffect, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open as pickFile } from "@tauri-apps/plugin-dialog";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle, EmptyState } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Overlay";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { isTauri, toDisplayUrl } from "@/lib/platform";
import { useAsync } from "@/lib/useAsync";
import { toast } from "@/stores/toastStore";

const IMAGES = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"];

function readDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** `active` is false while the project page is hidden, so paste and drop
 * don't land on a project that isn't on screen. */
export function ReferencesGallery({ projectId, active }: { projectId: string; active: boolean }) {
  const { data: references = [], retry } = useAsync(
    () => api.references.list(projectId),
    [projectId],
  );
  const [dragOver, setDragOver] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!active) return;
    const onPaste = (e: ClipboardEvent) => {
      for (const item of e.clipboardData?.items ?? []) {
        const blob = item.type.startsWith("image/") ? item.getAsFile() : null;
        if (!blob) continue;
        void readDataUrl(blob)
          .then((url) => api.references.paste(projectId, url.slice(url.indexOf(",") + 1)))
          .then(retry, () => {});
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [projectId, active, retry]);

  useEffect(() => {
    if (!active || !isTauri) return;
    const unlisten = getCurrentWebview().onDragDropEvent(({ payload }) => {
      setDragOver(payload.type === "over" || payload.type === "enter");
      if (payload.type === "drop") {
        void Promise.allSettled(
          payload.paths.map((path) => api.references.import(projectId, path)),
        ).then(retry);
      }
    });
    return () => void unlisten.then((fn) => fn());
  }, [projectId, active, retry]);

  async function add() {
    if (!isTauri) return input.current?.click();
    const paths = await pickFile({
      multiple: true,
      filters: [{ name: t("Imágenes"), extensions: IMAGES }],
    });
    for (const path of paths ?? []) {
      await api.references.import(projectId, path).catch(() => {});
    }
    retry();
  }

  const count = references.length;
  const current = viewing === null ? null : references[viewing];
  const step = (delta: number) => setViewing((i) => (i === null ? i : (i + delta + count) % count));

  useEffect(() => {
    if (viewing === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") step(-1);
      if (e.key === "ArrowRight") step(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function remove(id: string) {
    try {
      await api.references.remove(id);
    } catch {
      return;
    }
    setViewing(null);
    retry();
    toast.success(t("Referencia borrada"));
  }

  return (
    <Card className={cn(dragOver && "border-accent")}>
      <CardTitle
        action={
          <Button variant="ghost" className="no-print py-1 text-xs" onClick={add}>
            {t("Agregar")}
          </Button>
        }
      >
        {t("Referencias")}
      </CardTitle>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file)
            void readDataUrl(file)
              .then((url) => api.references.import(projectId, url))
              .then(retry);
        }}
      />
      {count === 0 ? (
        <EmptyState title={t("Arrastrá imágenes aquí o pegalas con Ctrl+V")} />
      ) : (
        <div className="grid grid-cols-3 gap-2 lg:grid-cols-4">
          {references.map((r, i) => (
            <button
              key={r.id}
              type="button"
              aria-label={t("Ver referencia {0}", i + 1)}
              onClick={() => setViewing(i)}
              className="aspect-square cursor-pointer overflow-hidden rounded-lg border border-bg-3 bg-bg-2"
            >
              <img
                src={toDisplayUrl(r.filePath)}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover"
              />
            </button>
          ))}
        </div>
      )}
      <Modal
        open={!!current}
        onClose={() => setViewing(null)}
        label={t("Visor de referencias")}
        className="w-[90vw] max-w-5xl"
      >
        {current && (
          <>
            <img
              src={toDisplayUrl(current.filePath)}
              alt={t("Referencia {0} de {1}", viewing! + 1, count)}
              className="mx-auto max-h-[65vh] object-contain"
            />
            <div className="mt-4 flex items-center justify-between gap-2">
              <Button aria-label={t("Anterior")} onClick={() => step(-1)}>
                ←
              </Button>
              <span className="text-xs text-text-muted">
                {viewing! + 1} / {count}
              </span>
              <Button aria-label={t("Siguiente")} onClick={() => step(1)}>
                →
              </Button>
              <span className="flex-1" />
              <Button variant="danger" onClick={() => void remove(current.id)}>
                {t("Borrar")}
              </Button>
              <Button variant="ghost" onClick={() => setViewing(null)}>
                {t("Cerrar")}
              </Button>
            </div>
          </>
        )}
      </Modal>
    </Card>
  );
}
