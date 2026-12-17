export type NameStyle = "keep" | "pascal" | "pascal_snake" | "snake" | "kebab";

export interface RenameOptions {
  find: string;
  replace: string;
  prefix: string;
  suffix: string;
  style: NameStyle;
  numbering: boolean;
  start: number;
  /** Strip accents so file names stay plain ASCII. */
  ascii: boolean;
}

export const DEFAULT_OPTIONS: RenameOptions = {
  find: "",
  replace: "",
  prefix: "",
  suffix: "",
  style: "keep",
  numbering: false,
  start: 1,
  ascii: true,
};

export interface PlanRow {
  from: string;
  to: string;
  /** Why this row cannot be applied; empty when it can. */
  error: string;
  changed: boolean;
}

const FORBIDDEN = /[\\/:*?"<>|]/;
const hasControl = (text: string) => [...text].some((c) => c.charCodeAt(0) < 32);

const words = (text: string) =>
  text
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

const capital = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

function restyle(stem: string, style: NameStyle): string {
  if (style === "keep") return stem;
  const parts = words(stem);
  switch (style) {
    case "pascal":
      return parts.map(capital).join("");
    case "pascal_snake":
      return parts.map(capital).join("_");
    case "snake":
      return parts.map((w) => w.toLowerCase()).join("_");
    default:
      return parts.map((w) => w.toLowerCase()).join("-");
  }
}

const fold = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** New names for `files` (plain names with extension), with conflicts flagged. */
export function renamePlan(files: string[], options: RenameOptions): PlanRow[] {
  const rows = files.map((from, index) => {
    const dot = from.lastIndexOf(".");
    const [stem, ext] = dot > 0 ? [from.slice(0, dot), from.slice(dot)] : [from, ""];
    let name = options.find ? stem.split(options.find).join(options.replace) : stem;
    name = restyle(name, options.style);
    const number = options.numbering
      ? `_${String(options.start + index).padStart(String(options.start + files.length).length, "0")}`
      : "";
    name = `${options.prefix}${name}${options.suffix}${number}`;
    if (options.ascii) name = fold(name);
    return { from, to: `${name}${ext}`, error: "", changed: false };
  });
  const seen = new Map<string, number>();
  for (const row of rows) {
    const key = row.to.toLowerCase();
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  for (const row of rows) {
    row.changed = row.to !== row.from;
    if (!row.to.replace(/\.[^.]*$/, "").trim()) row.error = "El nombre queda vacío.";
    else if (FORBIDDEN.test(row.to) || hasControl(row.to))
      row.error = "El nombre tiene caracteres no permitidos.";
    else if ((seen.get(row.to.toLowerCase()) ?? 0) > 1) row.error = "Dos archivos quedarían igual.";
  }
  return rows;
}
