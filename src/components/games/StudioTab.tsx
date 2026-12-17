import { motion } from "framer-motion";
import { useState } from "react";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { Progress } from "@/components/ui/Progress";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { api } from "@/lib/api";
import {
  RULE_TEXT,
  auditAssets,
  countBySeverity,
  groupFindings,
  releaseDraft,
  remoteMap,
} from "@/lib/gameRules";
import { t } from "@/lib/i18n";
import { soft } from "@/lib/motion";
import type { Game, GameItem, ScanResult } from "@/lib/types";
import { useAsync } from "@/lib/useAsync";
import { toast } from "@/stores/toastStore";

const TONE = { error: "danger", warning: "warning", info: "neutral" } as const;
const LABEL = { error: "Error", warning: "Aviso", info: "Nota" } as const;

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-xl border border-bg-3 bg-bg-2 px-4 py-3">
      <p className="text-xs text-text-secondary">{label}</p>
      <p className={`text-2xl font-semibold ${tone ?? ""}`}>
        <AnimatedNumber value={value} format={(n) => String(Math.round(n))} />
      </p>
    </div>
  );
}

function Changes({ result, onDraft }: { result: ScanResult; onDraft: () => void }) {
  const lists: [string, string[]][] = [
    ["Scripts nuevos", result.added],
    ["Scripts modificados", result.changed],
    ["Scripts borrados", result.removed],
  ];
  if (lists.every(([, paths]) => paths.length === 0)) return null;
  return (
    <Card>
      <CardTitle
        action={
          <Button variant="secondary" onClick={onDraft}>
            {t("Crear notas de versión")}
          </Button>
        }
      >
        {t("Cambios desde el escaneo anterior")}
      </CardTitle>
      <div className="flex flex-col gap-3">
        {lists
          .filter(([, paths]) => paths.length > 0)
          .map(([label, paths]) => (
            <div key={label}>
              <p className="text-xs font-medium text-text-secondary">
                {t(label)} · {paths.length}
              </p>
              <ul className="mt-1 font-mono text-xs text-text-primary">
                {paths.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          ))}
      </div>
    </Card>
  );
}

function Remotes({ result }: { result: ScanResult }) {
  const rows = remoteMap(result.data);
  return (
    <Card>
      <CardTitle>{t("Mapa de remotes")}</CardTitle>
      {rows.length === 0 ? (
        <p className="py-4 text-center text-sm text-text-muted">{t("No hay remotes.")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => {
            const quiet = r.fires.length + r.handles.length === 0;
            return (
              <li key={r.path} className="text-xs">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate font-mono text-sm">{r.path}</span>
                  {quiet ? (
                    <Badge tone="warning">{t("Nadie lo usa")}</Badge>
                  ) : r.handles.length === 0 ? (
                    <Badge tone="danger">{t("Sin handler")}</Badge>
                  ) : r.fires.length === 0 ? (
                    <Badge tone="warning">{t("Nadie lo dispara")}</Badge>
                  ) : (
                    <Badge tone="success">{t("Conectado")}</Badge>
                  )}
                </div>
                {r.fires.length > 0 && (
                  <p className="mt-1 text-text-secondary">
                    {t("Lo dispara")}: <span className="font-mono">{r.fires.join(", ")}</span>
                  </p>
                )}
                {r.handles.length > 0 && (
                  <p className="text-text-secondary">
                    {t("Lo escucha")}: <span className="font-mono">{r.handles.join(", ")}</span>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function Assets({
  result,
  items,
  game,
  onChanged,
}: {
  result: ScanResult;
  items: GameItem[];
  game: Game;
  onChanged: () => void;
}) {
  const audit = auditAssets(result.data.assetRefs, items);

  async function register(assetId: string) {
    try {
      await api.games.saveItem({
        id: null,
        gameId: game.id,
        kind: "asset",
        title: `Asset ${assetId}`,
        body: "",
        status: "open",
        severity: "medium",
        assetId,
      });
      onChanged();
    } catch {
      /* the failed command already showed a toast */
    }
  }

  return (
    <Card>
      <CardTitle>{t("Auditoría de assets")}</CardTitle>
      {audit.unregistered.length === 0 && audit.unused.length === 0 ? (
        <p className="py-4 text-center text-sm text-success">
          {result.data.assetRefs.length === 0 && audit.registered === 0
            ? t("Ningún script carga assets por ID.")
            : t("Tu registro y tus scripts coinciden.")}
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {audit.unregistered.length > 0 && (
            <section>
              <p className="text-xs font-medium text-text-secondary">
                {t("Se usan pero no están en tu registro")} · {audit.unregistered.length}
              </p>
              <ul className="mt-1.5 flex flex-col gap-2">
                {audit.unregistered.map(({ assetId, uses }) => (
                  <li key={assetId} className="flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-mono text-sm">rbxassetid://{assetId}</p>
                      <p className="truncate font-mono text-text-secondary">
                        {uses
                          .slice(0, 3)
                          .map((u) => `${u.path}${u.line ? `:${u.line}` : ""}`)
                          .join(" · ")}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      className="shrink-0 px-2 py-1 text-xs"
                      onClick={() => void register(assetId)}
                    >
                      {t("Registrar")}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {audit.unused.length > 0 && (
            <section>
              <p className="text-xs font-medium text-text-secondary">
                {t("Registrados pero ningún script los carga")} · {audit.unused.length}
              </p>
              <ul className="mt-1.5 text-xs">
                {audit.unused.map((i) => (
                  <li key={i.id}>
                    {i.title} <span className="font-mono text-text-secondary">{i.assetId}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </Card>
  );
}

export function StudioTab({
  game,
  items,
  onLinked,
  onChanged,
  onOpenReleases,
}: {
  game: Game;
  items: GameItem[];
  onLinked: () => void;
  onChanged: () => void;
  onOpenReleases: () => void;
}) {
  const [version, setVersion] = useState(0);
  const [scanning, setScanning] = useState(false);
  const last = useAsync(() => api.games.lastScan(game.id), [game.id, version]);
  const result = last.data ?? null;

  async function scan() {
    setScanning(true);
    try {
      await api.studio.scan(game.id);
      setVersion((v) => v + 1);
    } catch {
      /* the failed command already showed a toast */
    } finally {
      setScanning(false);
    }
  }

  async function link(placeId: string) {
    await api.games.save({ id: game.id, name: game.name, placeId, notes: game.notes });
    onLinked();
  }

  async function draft() {
    if (!result) return;
    const { title, body } = releaseDraft(result, items);
    try {
      await api.games.saveItem({
        id: null,
        gameId: game.id,
        kind: "release",
        title,
        body,
        status: "open",
        severity: "medium",
        assetId: "",
      });
      onChanged();
      toast.success(t("Borrador guardado en Versiones"));
      onOpenReleases();
    } catch {
      /* the failed command already showed a toast */
    }
  }

  const findings = result ? groupFindings(result.data.findings) : [];
  const counts = result ? countBySeverity(result.data.findings) : null;

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">
            {result ? result.data.studioName : t("Roblox Studio")}
          </p>
          <p className="text-xs text-text-secondary">
            {result
              ? t("Último escaneo: {0}", new Date(result.scannedAt).toLocaleString())
              : t("KANMI solo lee: no cambia nada en tu lugar ni envía tu código a ningún sitio.")}
          </p>
        </div>
        <div className="flex gap-2">
          {result && !game.placeId && result.data.placeId && (
            <Button onClick={() => void link(result.data.placeId!)}>
              {t("Vincular este lugar")}
            </Button>
          )}
          <Button variant="primary" onClick={() => void scan()} disabled={scanning}>
            {scanning ? t("Escaneando…") : result ? t("Escanear de nuevo") : t("Escanear Studio")}
          </Button>
        </div>
      </Card>

      {scanning && (
        <Progress label={t("Escaneando…")} detail={t("Leyendo los scripts de tu lugar")} />
      )}

      {!result && !last.loading && !scanning && (
        <p className="px-1 text-sm text-text-muted">
          {t(
            "Abre tu lugar en Studio y activa «Enable Studio as MCP server» en Assistant > Manage MCP Servers.",
          )}
        </p>
      )}

      {result && counts && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={soft}
          className="flex flex-col gap-4"
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label={t("Scripts")} value={result.data.scripts.length} />
            <Stat label={t("Remotes")} value={result.data.remotes.length} />
            <Stat
              label={t("Errores")}
              value={counts.error}
              tone={counts.error ? "text-danger" : ""}
            />
            <Stat
              label={t("Avisos")}
              value={counts.warning}
              tone={counts.warning ? "text-warning" : ""}
            />
          </div>
          {result.data.truncated && (
            <p className="px-1 text-xs text-warning">
              {t("El lugar tiene muchos scripts: solo se revisaron los primeros 250.")}
            </p>
          )}
          <Changes result={result} onDraft={() => void draft()} />
          <Card>
            <CardTitle>{t("Hallazgos")}</CardTitle>
            {findings.length === 0 ? (
              <p className="py-4 text-center text-sm text-success">
                {t("Sin hallazgos en lo revisado.")}
              </p>
            ) : (
              <div className="flex flex-col gap-4">
                {findings.map((group) => (
                  <section key={group.rule}>
                    <div className="flex items-center gap-2">
                      <Badge tone={TONE[group.severity]}>{t(LABEL[group.severity])}</Badge>
                      <p className="text-sm font-medium">
                        {t(RULE_TEXT[group.rule] ?? group.rule)} · {group.findings.length}
                      </p>
                    </div>
                    <ul className="mt-1.5 font-mono text-xs text-text-secondary">
                      {group.findings.slice(0, 12).map((f) => (
                        <li key={`${f.path}:${f.line}`}>
                          {f.path}
                          {f.line ? `:${f.line}` : ""}
                        </li>
                      ))}
                      {group.findings.length > 12 && <li>… {group.findings.length - 12}</li>}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </Card>
          <Remotes result={result} />
          <Assets result={result} items={items} game={game} onChanged={onChanged} />
        </motion.div>
      )}
    </div>
  );
}
