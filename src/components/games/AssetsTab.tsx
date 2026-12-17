import { open as pickFile } from "@tauri-apps/plugin-dialog";
import { motion } from "framer-motion";
import { useRef, useState } from "react";
import { ItemsTab } from "@/components/games/ItemsTab";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { api } from "@/lib/api";
import { RULE_TEXT } from "@/lib/gameRules";
import { t } from "@/lib/i18n";
import { soft } from "@/lib/motion";
import { isTauri } from "@/lib/platform";
import type { Game, GameItem, ModelReport } from "@/lib/types";

const MODELS = ["fbx", "obj", "glb", "gltf"];
const TONE = { error: "danger", warning: "warning", info: "neutral" } as const;
const LABEL = { error: "Error", warning: "Aviso", info: "Nota" } as const;

const fixed = (n: number) => (n < 10 ? n.toFixed(2) : n.toFixed(1));

export function Report({ report }: { report: ModelReport }) {
  const stats: [string, string][] = [
    ["Triángulos", report.triangles.toLocaleString()],
    ["Mallas", String(report.meshes)],
    ["Materiales", String(report.materials)],
    ["Texturas", String(report.textures)],
    ["Tamaño", `${fixed(report.width)} × ${fixed(report.height)} × ${fixed(report.depth)}`],
  ];
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={soft}
      className="flex flex-col gap-3"
    >
      <p className="text-sm font-medium">{report.name}</p>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-lg border border-bg-3 bg-bg-2 px-3 py-2">
            <dt className="text-xs text-text-secondary">{t(label)}</dt>
            <dd className="text-sm font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {report.findings.length === 0 ? (
        <p className="text-sm text-success">{t("Sin problemas a la vista para Roblox.")}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {report.findings.map((f) => (
            <li key={`${f.rule}-${f.path}`} className="flex items-start gap-2 text-sm">
              <Badge tone={TONE[f.severity as keyof typeof TONE]}>
                {t(LABEL[f.severity as keyof typeof LABEL])}
              </Badge>
              <span>
                {t(RULE_TEXT[f.rule] ?? f.rule)}
                {f.path !== report.name && (
                  <span className="ml-1.5 font-mono text-xs text-text-secondary">{f.path}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </motion.div>
  );
}

function ModelCheck() {
  const [report, setReport] = useState<ModelReport | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function check(path: string) {
    setBusy(true);
    try {
      setReport(await api.assets.inspect(path));
    } catch {
      /* the failed command already showed a toast */
    } finally {
      setBusy(false);
    }
  }

  async function choose() {
    if (!isTauri) return input.current?.click();
    const path = await pickFile({ filters: [{ name: t("Modelos 3D"), extensions: MODELS }] });
    if (typeof path === "string") await check(path);
  }

  return (
    <Card className="flex flex-col gap-3">
      <CardTitle
        action={
          <Button variant="primary" onClick={() => void choose()} disabled={busy}>
            {busy ? t("Revisando…") : t("Revisar un modelo")}
          </Button>
        }
      >
        {t("Revisar un modelo antes de subirlo")}
      </CardTitle>
      <input
        ref={input}
        type="file"
        hidden
        accept={MODELS.map((e) => `.${e}`).join(",")}
        aria-label={t("Modelo 3D")}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void check(file.name);
          e.target.value = "";
        }}
      />
      {report ? (
        <Report report={report} />
      ) : (
        <p className="text-sm text-text-muted">
          {t(
            "Blender lee el archivo (.fbx, .obj, .glb) y avisa de lo que suele fallar al importarlo a Roblox. No lo modifica.",
          )}
        </p>
      )}
    </Card>
  );
}

export function AssetsTab({
  game,
  items,
  onChanged,
}: {
  game: Game;
  items: GameItem[];
  onChanged: () => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <ModelCheck />
      <ItemsTab game={game} kind="asset" items={items} onChanged={onChanged} />
    </div>
  );
}
