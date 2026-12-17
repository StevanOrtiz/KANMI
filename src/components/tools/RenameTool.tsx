import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { Field, Select, TextInput, Toggle } from "@/components/ui/Field";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { fileName, folderOf, pickFiles } from "@/lib/pick";
import { DEFAULT_OPTIONS, renamePlan, type NameStyle, type RenameOptions } from "@/lib/renamePlan";
import { toast } from "@/stores/toastStore";

const STYLES: [NameStyle, string][] = [
  ["keep", "Mantener"],
  ["pascal_snake", "Hoja_Fuego"],
  ["pascal", "HojaFuego"],
  ["snake", "hoja_fuego"],
  ["kebab", "hoja-fuego"],
];

export function RenameTool() {
  const [paths, setPaths] = useState<string[]>([]);
  const [options, setOptions] = useState<RenameOptions>(DEFAULT_OPTIONS);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof RenameOptions>(key: K, value: RenameOptions[K]) =>
    setOptions((o) => ({ ...o, [key]: value }));

  const plan = useMemo(() => renamePlan(paths.map(fileName), options), [paths, options]);
  const ready = plan.filter((r) => r.changed && !r.error);

  async function choose() {
    const picked = await pickFiles([]);
    if (picked.length) setPaths(picked);
  }

  async function run() {
    setBusy(true);
    try {
      const items = plan
        .map((row, i) => ({ row, from: paths[i] }))
        .filter(({ row }) => row.changed && !row.error)
        .map(({ row, from }) => ({ from, to: row.to }));
      const done = await api.assets.renameFiles(items);
      const failed = done.filter((d) => d.error);
      // Keep working on the files with their new names.
      const moved = new Map(
        done.filter((d) => !d.error).map((d) => [d.from, `${folderOf(d.from)}${d.to}`]),
      );
      setPaths((current) => current.map((p) => moved.get(p) ?? p));
      if (failed.length) toast.error(t("{0} archivos no se pudieron renombrar", failed.length));
      else toast.success(t("{0} archivos renombrados", done.length));
    } catch {
      /* the failed command already showed a toast */
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-4">
      <CardTitle action={<Button onClick={() => void choose()}>{t("Elegir archivos")}</Button>}>
        {t("Renombrar en lote")}
      </CardTitle>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("Buscar")}>
          <TextInput value={options.find} onChange={(e) => set("find", e.target.value)} />
        </Field>
        <Field label={t("Reemplazar por")}>
          <TextInput value={options.replace} onChange={(e) => set("replace", e.target.value)} />
        </Field>
        <Field label={t("Prefijo")}>
          <TextInput value={options.prefix} onChange={(e) => set("prefix", e.target.value)} />
        </Field>
        <Field label={t("Sufijo")}>
          <TextInput value={options.suffix} onChange={(e) => set("suffix", e.target.value)} />
        </Field>
        <Field label={t("Estilo")}>
          <Select value={options.style} onChange={(e) => set("style", e.target.value as NameStyle)}>
            {STYLES.map(([value, label]) => (
              <option key={value} value={value}>
                {t(label)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("Numerar desde")}>
          <TextInput
            type="number"
            min={0}
            value={options.start}
            disabled={!options.numbering}
            onChange={(e) => set("start", Number(e.target.value) || 0)}
          />
        </Field>
      </div>
      <div className="flex flex-wrap gap-4">
        {(
          [
            ["numbering", "Agregar número al final"],
            ["ascii", "Quitar acentos"],
          ] as const
        ).map(([key, label]) => (
          <div key={key} className="flex items-center gap-2 text-sm">
            <Toggle label={t(label)} checked={options[key]} onChange={(v) => set(key, v)} />
            <span>{t(label)}</span>
          </div>
        ))}
      </div>
      {plan.length === 0 ? (
        <p className="text-sm text-text-muted">
          {t("Elige los archivos y verás cómo quedarían antes de renombrar nada.")}
        </p>
      ) : (
        <>
          <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto text-sm">
            {plan.map((row, i) => (
              <li key={`${paths[i]}-${i}`} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-text-secondary">{row.from}</span>
                <span aria-hidden>→</span>
                <span
                  className={`min-w-0 flex-1 truncate ${row.error ? "text-danger" : row.changed ? "font-medium" : "text-text-muted"}`}
                >
                  {row.to}
                </span>
                {row.error && <span className="text-xs text-danger">{t(row.error)}</span>}
              </li>
            ))}
          </ul>
          <div className="flex justify-end">
            <Button
              variant="primary"
              disabled={busy || ready.length === 0}
              onClick={() => void run()}
            >
              {t("Renombrar {0} archivos", ready.length)}
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}
