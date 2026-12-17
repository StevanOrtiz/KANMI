import { useState } from "react";
import { Report } from "@/components/games/AssetsTab";
import { Progress } from "@/components/ui/Progress";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { api } from "@/lib/api";
import { countBySeverity } from "@/lib/gameRules";
import { t } from "@/lib/i18n";
import { fileName, pickFiles, pickFolder, pickSavePath } from "@/lib/pick";
import type { FolderEntry, ModelReport } from "@/lib/types";
import { toast } from "@/stores/toastStore";

const MODELS = ["fbx", "obj", "glb", "gltf"];

function FolderCheck() {
  const [entries, setEntries] = useState<FolderEntry[] | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    const dir = await pickFolder();
    if (!dir) return;
    setBusy(true);
    try {
      setEntries(await api.assets.inspectFolder(dir));
    } catch {
      /* the failed command already showed a toast */
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-3">
      <CardTitle
        action={
          <Button variant="primary" onClick={() => void run()} disabled={busy}>
            {busy ? t("Revisando…") : t("Elegir carpeta")}
          </Button>
        }
      >
        {t("Revisar una carpeta de modelos")}
      </CardTitle>
      {busy && <Progress label={t("Revisando…")} detail={t("Blender está leyendo los modelos")} />}
      {entries && !busy ? (
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-text-secondary">
            <tr>
              <th className="py-1 font-medium">{t("Modelo")}</th>
              <th className="py-1 font-medium">{t("Triángulos")}</th>
              <th className="py-1 font-medium">{t("Problemas")}</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => {
              const counts = e.report ? countBySeverity(e.report.findings) : null;
              return (
                <tr key={e.file} className="border-t border-bg-3">
                  <td className="py-1.5 font-medium">{e.file}</td>
                  <td className="py-1.5">{e.report ? e.report.triangles.toLocaleString() : "—"}</td>
                  <td className="py-1.5">
                    {e.error ? (
                      <Badge tone="danger">{e.error}</Badge>
                    ) : counts && counts.error + counts.warning === 0 ? (
                      <Badge tone="success">{t("Sin problemas")}</Badge>
                    ) : (
                      <span className="flex gap-1">
                        {counts && counts.error > 0 && (
                          <Badge tone="danger">{t("{0} errores", counts.error)}</Badge>
                        )}
                        {counts && counts.warning > 0 && (
                          <Badge tone="warning">{t("{0} avisos", counts.warning)}</Badge>
                        )}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-text-muted">
          {t("Revisa todos los .fbx, .obj y .glb de una carpeta de una sola vez.")}
        </p>
      )}
    </Card>
  );
}

function RobloxExport() {
  const [report, setReport] = useState<ModelReport | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    const [input] = await pickFiles(MODELS, false);
    if (!input) return;
    const name = fileName(input).replace(/\.[^.]+$/, "");
    const output = await pickSavePath(`${name}-roblox.fbx`, "fbx");
    if (!output) return;
    setBusy(true);
    try {
      setReport(await api.assets.exportForRoblox(input, output));
      toast.success(t("Guardado: {0}", fileName(output)));
    } catch {
      /* the failed command already showed a toast */
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-3">
      <CardTitle
        action={
          <Button variant="primary" onClick={() => void run()} disabled={busy}>
            {busy ? t("Exportando…") : t("Exportar para Roblox")}
          </Button>
        }
      >
        {t("Exportar un FBX limpio para Roblox")}
      </CardTitle>
      {busy && <Progress label={t("Exportando…")} detail={t("Blender está preparando el FBX")} />}
      {report && !busy ? (
        <>
          <p className="text-xs text-text-secondary">{t("Así quedó el archivo exportado:")}</p>
          <Report report={report} />
        </>
      ) : (
        <p className="text-sm text-text-muted">
          {t(
            "Aplica la escala, triangula, quita huesos sobrantes, cámaras y luces, y guarda un FBX nuevo. El original no se toca.",
          )}
        </p>
      )}
    </Card>
  );
}

export function ModelTools() {
  return (
    <>
      <FolderCheck />
      <RobloxExport />
    </>
  );
}
