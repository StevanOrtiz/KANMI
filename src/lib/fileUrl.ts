const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"]);

export function isImageFile(fileType: string): boolean {
  return IMAGE_EXTENSIONS.has(fileType.toLowerCase());
}

/** Turns a stored reference `filePath` into something an <img> can load.
 * Real app: an absolute filesystem path served through Tauri's asset
 * protocol. Browser preview: the mock already stores a data: URL, usable as-is. */
export async function toDisplayUrl(filePath: string): Promise<string> {
  if (!isTauri) return filePath;
  const { convertFileSrc } = await import("@tauri-apps/api/core");
  return convertFileSrc(filePath);
}
