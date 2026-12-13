import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Card } from "@/components/Card";
import { Button } from "@/components/Button";
import { api } from "@/lib/api";
import { isImageFile, toDisplayUrl } from "@/lib/fileUrl";
import type { ProjectReference } from "@/lib/types";

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function fileToBytes(file: File | Blob): Promise<number[]> {
  return file.arrayBuffer().then((buf) => Array.from(new Uint8Array(buf)));
}

function ReferenceThumb({
  reference,
  onDelete,
}: {
  reference: ProjectReference;
  onDelete: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    toDisplayUrl(reference.filePath).then((u) => {
      if (!cancelled) setUrl(u);
    });
    return () => {
      cancelled = true;
    };
  }, [reference.filePath]);

  const isImage = isImageFile(reference.fileType);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      className="group relative aspect-square overflow-hidden rounded-lg border border-bg-3 bg-bg-2"
    >
      {isImage && url ? (
        <img src={url} alt="" className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center">
          <span className="text-2xl">📄</span>
          <span className="text-[10px] uppercase text-text-muted">{reference.fileType}</span>
        </div>
      )}
      <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/60 opacity-0 transition-opacity group-hover:opacity-100">
        <Button variant="danger" onClick={onDelete}>
          Borrar
        </Button>
      </div>
    </motion.div>
  );
}

export function ReferencesTab({ projectId }: { projectId: string }) {
  const [references, setReferences] = useState<ProjectReference[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.references.list(projectId).then(setReferences);
  }, [projectId]);

  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (!blob) continue;
          fileToBytes(blob).then(async (bytes) => {
            const ref = await api.references.addClipboardImage(projectId, bytes);
            setReferences((prev) => [ref, ...prev]);
          });
        }
      }
    }
    // Listen on window rather than a scoped element: a plain <div> only
    // receives paste while something inside it has focus, but this effect
    // is itself scoped to the Referencias tab's mounted lifetime (Tab
    // switches unmount it), so window-level is safe and simpler.
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [projectId]);

  // Native OS drag & drop only carries real file paths through Tauri's own
  // webview event — the browser File API strips paths for security, so this
  // only works inside the packaged app (harmless no-op in preview).
  useEffect(() => {
    if (!isTauri) return;
    let unlisten: (() => void) | undefined;
    import("@tauri-apps/api/webview").then(({ getCurrentWebview }) => {
      getCurrentWebview()
        .onDragDropEvent((event) => {
          if (event.payload.type === "over") {
            setDragOver(true);
          } else if (event.payload.type === "drop") {
            setDragOver(false);
            Promise.all(
              event.payload.paths.map((path) => api.references.import(projectId, path)),
            ).then((added) => setReferences((prev) => [...added, ...prev]));
          } else {
            setDragOver(false);
          }
        })
        .then((fn) => {
          unlisten = fn;
        });
    });
    return () => unlisten?.();
  }, [projectId]);

  async function handlePickFile() {
    if (isTauri) {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const path = await open({ multiple: false });
      if (!path || Array.isArray(path)) return;
      const ref = await api.references.import(projectId, path);
      setReferences((prev) => [ref, ...prev]);
    } else {
      fileInputRef.current?.click();
    }
  }

  async function handleBrowserFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    const ref = await api.references.import(projectId, dataUrl);
    setReferences((prev) => [ref, ...prev]);
  }

  async function handleDelete(id: string) {
    await api.references.remove(id);
    setReferences((prev) => prev.filter((r) => r.id !== id));
  }

  return (
    <Card>
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-text-primary">Referencias</h3>
        <Button variant="secondary" onClick={handlePickFile}>
          + Subir archivo
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={handleBrowserFileInput}
        />
      </div>

      <p className="mb-4 text-xs text-text-muted">
        Arrastra archivos aquí, súbelos, o pega una imagen del portapapeles (Ctrl+V).
      </p>

      <div
        className={`rounded-xl border-2 border-dashed p-3 transition-colors ${
          dragOver ? "border-accent bg-accent-muted" : "border-bg-3"
        }`}
      >
        {references.length === 0 ? (
          <p className="py-8 text-center text-sm text-text-muted">Sin referencias todavía.</p>
        ) : (
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
            <AnimatePresence initial={false}>
              {references.map((r) => (
                <ReferenceThumb key={r.id} reference={r} onDelete={() => handleDelete(r.id)} />
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </Card>
  );
}
