/**
 * Turns one line such as "Mapa Volcán · Nova · 850 · viernes" into the fields
 * of a new project. Plain rules, no AI: every piece is recognised by its shape.
 */
import { toDateString } from "@/lib/dates";

export interface QuickProject {
  name: string;
  client: string;
  totalPrice: number | null;
  date: string | null;
  priority: "low" | "medium" | "high" | null;
  packId: string | null;
}

const TYPES: [string, RegExp][] = [
  ["map", /^(mapa|map|entorno|environment|escenario|nivel|level)\b/i],
  ["weapon", /^(arma|weapon|prop|espada|sword|gun|pistola|rifle|item|objeto)\b/i],
  ["clothing", /^(ropa|clothing|ugc|camiseta|shirt|pantalón|pantalon|pants|accesorio)\b/i],
  ["reskin", /^(reskin|re-skin|retexturizado)\b/i],
  ["ui", /^(ui|gui|interfaz|interface|hud|menú|menu)\b/i],
  ["system", /^(sistema|system|script|mecánica|mecanica)\b/i],
];

const WEEKDAYS: Record<string, number> = {
  domingo: 0,
  sunday: 0,
  sun: 0,
  lunes: 1,
  monday: 1,
  mon: 1,
  martes: 2,
  tuesday: 2,
  tue: 2,
  miércoles: 3,
  miercoles: 3,
  wednesday: 3,
  wed: 3,
  jueves: 4,
  thursday: 4,
  thu: 4,
  viernes: 5,
  friday: 5,
  fri: 5,
  sábado: 6,
  sabado: 6,
  saturday: 6,
  sat: 6,
};

const HIGH = /^(urgente|urgent|alta|high|prioridad alta|high priority|!+)$/i;
const LOW = /^(baja|low|prioridad baja|low priority|sin prisa)$/i;
const PRICE = /^(?:\$\s*)?(\d+(?:[.,]\d{1,2})?)\s*(?:\$|usd|dólares|dolares|dollars)?$/i;

function addDays(base: Date, days: number): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
  return toDateString(d);
}

/** A calendar date from words like "viernes", "mañana", "en 5 días" or "20/12". */
export function parseWhen(text: string, now = new Date()): string | null {
  const s = text
    .trim()
    .toLowerCase()
    .replace(/^(el|para el|para|for|on|by)\s+/, "");
  if (/^(hoy|today)$/.test(s)) return addDays(now, 0);
  if (/^(mañana|manana|tomorrow)$/.test(s)) return addDays(now, 1);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (iso) return s;
  const relative =
    /^(?:en|in)?\s*(\d{1,3})\s*(d|días|dias|day|days|sem|semanas|week|weeks|w)$/.exec(s);
  if (relative) {
    const n = Number(relative[1]);
    return addDays(now, /^(sem|semanas|week|weeks|w)$/.test(relative[2]) ? n * 7 : n);
  }
  if (s in WEEKDAYS) {
    const ahead = (WEEKDAYS[s] - now.getDay() + 7) % 7 || 7;
    return addDays(now, ahead);
  }
  const dm = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/.exec(s);
  if (dm) {
    const day = Number(dm[1]);
    const month = Number(dm[2]);
    if (day < 1 || day > 31 || month < 1 || month > 12) return null;
    let year = dm[3] ? Number(dm[3]) : now.getFullYear();
    if (year < 100) year += 2000;
    const date = new Date(year, month - 1, day);
    // Without a year, a past date means next year.
    if (!dm[3] && date < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
      date.setFullYear(year + 1);
    }
    return date.getMonth() === month - 1 ? toDateString(date) : null;
  }
  return null;
}

export function parseQuickProject(line: string, now = new Date()): QuickProject {
  const result: QuickProject = {
    name: "",
    client: "",
    totalPrice: null,
    date: null,
    priority: null,
    packId: null,
  };
  const parts = line
    .split(/\s*[·|;]\s*|\s+[-–—]\s+|,\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const text: string[] = [];

  for (const part of parts) {
    const handle = /^@(.+)$/.exec(part);
    const price = PRICE.exec(part);
    if (handle) result.client = handle[1].trim();
    else if (price && result.totalPrice === null) {
      result.totalPrice = Number(price[1].replace(",", "."));
    } else if (HIGH.test(part)) result.priority = "high";
    else if (LOW.test(part)) result.priority = "low";
    else if (!result.date && parseWhen(part, now)) result.date = parseWhen(part, now);
    else text.push(part);
  }

  let name = text[0] ?? "";
  for (const [id, pattern] of TYPES) {
    const match = pattern.exec(name);
    if (!match) continue;
    result.packId = id;
    const rest = name.slice(match[0].length).replace(/^[\s:]+/, "");
    if (rest) name = rest;
    break;
  }
  result.name = name;
  if (!result.client && text[1]) result.client = text[1];
  return result;
}
