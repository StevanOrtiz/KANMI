import { t } from "@/lib/i18n";
import type { AssetRef, Finding, GameItem, ScanData, ScanResult } from "@/lib/types";

export type Severity = "error" | "warning" | "info";

/** What each Studio-scan rule means. Keys are Spanish, translated by `t()`. */
export const RULE_TEXT: Record<string, string> = {
  "deprecated-wait": "wait() está obsoleto: usa task.wait()",
  "deprecated-spawn": "spawn() está obsoleto: usa task.spawn()",
  "deprecated-delay": "delay() está obsoleto: usa task.delay()",
  "deprecated-connect": ":connect() está obsoleto: usa :Connect()",
  "instance-parent-arg": "Instance.new con padre: asigna Parent al final",
  "server-localplayer": "LocalPlayer no existe en un Script del servidor",
  "remote-unvalidated": "El handler del servidor no valida lo que recibe",
  "datastore-no-pcall": "DataStore sin pcall: un fallo rompe el script",
  "large-script": "Script muy largo (más de 600 líneas): conviene partirlo",
  "model-empty": "El archivo no tiene mallas",
  "model-triangles": "Demasiados triángulos (más de 20 000): redúcelo con Decimate",
  "model-no-uv": "Sin mapa UV: las texturas no se verán",
  "model-materials": "Varios materiales: conviene hornearlos en una sola textura",
  "model-big-texture": "Textura de más de 1024 px: Roblox la reduce",
  "model-size": "Tamaño fuera de lo normal: revisa la escala al exportar",
  "model-scale": "Escala sin aplicar: usa Ctrl+A > Escala antes de exportar",
  "model-ngons": "Tiene polígonos de más de 4 lados: se triangularán al importar",
};

const ORDER: Severity[] = ["error", "warning", "info"];

export interface RuleGroup {
  rule: string;
  severity: Severity;
  findings: Finding[];
}

/** Findings grouped by rule, errors first and the most frequent rule first. */
export function groupFindings(findings: Finding[]): RuleGroup[] {
  const groups = new Map<string, RuleGroup>();
  for (const finding of findings) {
    const group = groups.get(finding.rule) ?? {
      rule: finding.rule,
      severity: finding.severity as Severity,
      findings: [],
    };
    group.findings.push(finding);
    groups.set(finding.rule, group);
  }
  return [...groups.values()].sort(
    (a, b) =>
      ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity) ||
      b.findings.length - a.findings.length ||
      a.rule.localeCompare(b.rule),
  );
}

export function countBySeverity(findings: Finding[]): Record<Severity, number> {
  const count: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  for (const f of findings) count[f.severity as Severity] += 1;
  return count;
}

const WEIGHT: Record<string, number> = { high: 0, medium: 1, low: 2 };

/** Open items first; bugs by severity, everything else in creation order. */
export function sortItems(items: GameItem[]): GameItem[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        Number(a.item.status === "done") - Number(b.item.status === "done") ||
        (a.item.kind === "bug"
          ? (WEIGHT[a.item.severity] ?? 1) - (WEIGHT[b.item.severity] ?? 1)
          : 0) ||
        a.index - b.index,
    )
    .map(({ item }) => item);
}

/** Pending checks decide whether the game is ready to publish. */
export function publishVerdict(items: GameItem[]): { done: number; total: number; ready: boolean } {
  const checks = items.filter((i) => i.kind === "check");
  const done = checks.filter((i) => i.status === "done").length;
  return { done, total: checks.length, ready: checks.length > 0 && done === checks.length };
}

/** Same comparison the backend does, used by the browser demo. */
export function diffScans(previous: ScanData | null, current: ScanData) {
  const empty = { added: [] as string[], changed: [] as string[], removed: [] as string[] };
  if (!previous) return empty;
  const old = new Map(previous.scripts.map((s) => [s.path, s.hash]));
  const next = new Map(current.scripts.map((s) => [s.path, s.hash]));
  return {
    added: [...next.keys()].filter((p) => !old.has(p)).sort(),
    changed: [...next]
      .filter(([p, h]) => old.has(p) && old.get(p) !== h)
      .map(([p]) => p)
      .sort(),
    removed: [...old.keys()].filter((p) => !next.has(p)).sort(),
  };
}

export interface AssetAudit {
  /** Used in scripts but not in the registry. */
  unregistered: { assetId: string; uses: AssetRef[] }[];
  /** In the registry but no script loads it. */
  unused: GameItem[];
  registered: number;
}

/** Cross-checks the asset ids scripts load against the asset registry. */
export function auditAssets(refs: AssetRef[], items: GameItem[]): AssetAudit {
  const registry = items.filter((i) => i.kind === "asset" && i.assetId);
  const known = new Set(registry.map((i) => i.assetId));
  const used = new Map<string, AssetRef[]>();
  for (const ref of refs) used.set(ref.assetId, [...(used.get(ref.assetId) ?? []), ref]);
  return {
    unregistered: [...used]
      .filter(([id]) => !known.has(id))
      .map(([assetId, uses]) => ({ assetId, uses }))
      .sort((a, b) => b.uses.length - a.uses.length || a.assetId.localeCompare(b.assetId)),
    unused: registry.filter((i) => !used.has(i.assetId)),
    registered: registry.length,
  };
}

export interface RemoteRow {
  path: string;
  className: string;
  fires: string[];
  handles: string[];
}

/** Who fires and who handles each remote; remotes nobody touches come last. */
export function remoteMap(data: ScanData): RemoteRow[] {
  const rows = data.remotes.map((remote) => {
    const links = data.remoteLinks.filter((l) => l.remote === remote.path);
    const names = (role: string) =>
      [...new Set(links.filter((l) => l.role === role).map((l) => l.script))].sort();
    return {
      path: remote.path,
      className: remote.className,
      fires: names("fires"),
      handles: names("handles"),
    };
  });
  const quiet = (r: RemoteRow) => Number(r.fires.length + r.handles.length === 0);
  return rows.sort((a, b) => quiet(a) - quiet(b) || a.path.localeCompare(b.path));
}

const lastTwo = (path: string) => {
  const parts = path.split(".");
  return parts.length > 1 ? `${parts.at(-1)} (${parts.at(-2)})` : path;
};

/** A first draft of the release notes from what changed since the last scan. */
export function releaseDraft(
  result: ScanResult,
  items: GameItem[],
  now = new Date(),
): { title: string; body: string } {
  const since = result.previousAt;
  const fixed = items
    .filter((i) => i.kind === "bug" && i.status === "done" && (!since || i.updatedAt > since))
    .map((i) => i.title);
  const sections: [string, string[]][] = [
    [t("Nuevo"), result.added.map(lastTwo)],
    [t("Cambiado"), result.changed.map(lastTwo)],
    [t("Eliminado"), result.removed.map(lastTwo)],
    [t("Corregido"), fixed],
  ];
  const body = sections
    .filter(([, lines]) => lines.length > 0)
    .map(([title, lines]) => `${title}:\n${lines.map((l) => `- ${l}`).join("\n")}`)
    .join("\n\n");
  return {
    title: `${t("Versión")} ${now.toISOString().slice(0, 10)}`,
    body: body || t("Sin cambios detectados desde el escaneo anterior."),
  };
}
