import { open, save } from "@tauri-apps/plugin-dialog";
import { isTauri } from "@/lib/platform";
import { t } from "@/lib/i18n";

/** In a plain browser there are no real paths, so the web demo gets stand-ins. */
export async function pickFiles(extensions: string[], multiple = true): Promise<string[]> {
  if (!isTauri) return multiple ? ["demo-1.png", "demo-2.png"] : ["demo.fbx"];
  const picked = await open({ multiple, filters: [{ name: t("Compatibles"), extensions }] });
  return picked == null ? [] : Array.isArray(picked) ? picked : [picked];
}

export async function pickFolder(): Promise<string | null> {
  if (!isTauri) return "carpeta-demo";
  const picked = await open({ directory: true });
  return typeof picked === "string" ? picked : null;
}

export async function pickSavePath(defaultPath: string, extension: string): Promise<string | null> {
  if (!isTauri) return defaultPath;
  return save({
    defaultPath,
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
  });
}

export const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;
export const folderOf = (path: string) => path.slice(0, path.length - fileName(path).length);
