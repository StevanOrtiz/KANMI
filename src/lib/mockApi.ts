/**
 * localStorage stand-in for the Rust backend, used only when the UI is opened
 * in a plain browser (visual checks and end-to-end tests). Typed as `Api`, so
 * it cannot drift from the real command surface.
 */
import type { Api } from "@/lib/api";
import { RULES } from "@/lib/constants";
import { daysUntil, toDateString } from "@/lib/dates";
import type {
  Activity,
  Conversion,
  ChecklistItem,
  ChecklistTemplate,
  Payment,
  Project,
  ProjectInput,
  ProjectReference,
  QuickCapture,
  TimeEntry,
} from "@/lib/types";

const KEY = "commission-suite-mock-db-v2";

const MOCK_TARGETS: Record<string, string[]> = {
  png: ["jpg", "webp", "avif"],
  csv: ["xlsx", "json"],
};

interface Db {
  projects: Project[];
  checklist: ChecklistItem[];
  references: ProjectReference[];
  payments: Payment[];
  time: TimeEntry[];
  activity: (Activity & { projectId: string })[];
  captures: QuickCapture[];
  templates: ChecklistTemplate[];
  clients: { id: string; name: string; contact: string; notes: string }[];
  settings: Record<string, string>;
  backgrounds: { name: string; path: string }[];
  conversions: Conversion[];
}

const empty = (): Db => ({
  projects: [],
  checklist: [],
  references: [],
  payments: [],
  time: [],
  activity: [],
  captures: [],
  templates: [{ id: "tpl-3d", name: "Modelado 3D", items: RULES.defaultChecklist }],
  clients: [],
  settings: {},
  backgrounds: [],
  conversions: [],
});

function load(): Db {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...empty(), ...(JSON.parse(raw) as Partial<Db>) } : empty();
  } catch {
    return empty();
  }
}

const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();

/** Runs `fn` over the database and persists it. */
async function tx<T>(fn: (db: Db) => T): Promise<T> {
  const db = load();
  const result = fn(db);
  localStorage.setItem(KEY, JSON.stringify(db));
  return result;
}

function withDerived(db: Db, p: Project): Project {
  const steps = db.checklist.filter((s) => s.projectId === p.id);
  return {
    ...p,
    paidAmount: db.payments.filter((x) => x.projectId === p.id).reduce((s, x) => s + x.amount, 0),
    stepsTotal: steps.length,
    stepsDone: steps.filter((s) => s.done).length,
  };
}

function find(db: Db, projectId: string): Project {
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Ese elemento ya no existe.");
  return project;
}

function log(
  db: Db,
  projectId: string,
  kind: string,
  detail: string,
  amount: number | null = null,
) {
  db.activity.unshift({ id: id(), projectId, kind, detail, amount, at: now() });
}

function addStep(db: Db, projectId: string, label: string, parentId: string | null): ChecklistItem {
  const step: ChecklistItem = {
    id: id(),
    projectId,
    parentId,
    label: label.trim(),
    done: false,
    position: db.checklist.filter((s) => s.projectId === projectId).length,
    createdAt: now(),
    completedAt: null,
    description: null,
    dueDate: null,
    estimateHours: null,
  };
  db.checklist.push(step);
  return step;
}

function ensureClient(db: Db, name: string) {
  if (!db.clients.some((c) => c.name.toLowerCase() === name.trim().toLowerCase())) {
    db.clients.push({ id: id(), name: name.trim(), contact: "", notes: "" });
  }
}

const upfront = (i: ProjectInput) => Math.round(i.totalPrice * i.upfrontPercent) / 100;

function create(db: Db, input: ProjectInput, templateId: string | null): Project {
  const at = now();
  const project: Project = {
    ...input,
    id: id(),
    upfrontPrice: upfront(input),
    createdAt: at,
    updatedAt: at,
    completedAt: null,
    deletedAt: null,
    lastClientUpdateAt: at,
    nextClientUpdateDueAt: new Date(
      Date.now() + input.clientUpdateIntervalDays * 86_400_000,
    ).toISOString(),
    paidAmount: 0,
    stepsTotal: 0,
    stepsDone: 0,
    tags: [],
  };
  db.projects.unshift(project);
  const template = db.templates.find((t) => t.id === templateId);
  for (const label of template?.items ?? RULES.defaultChecklist) {
    addStep(db, project.id, label, null);
  }
  ensureClient(db, input.client);
  log(db, project.id, "status", input.status);
  return withDerived(db, project);
}

const live = (db: Db) => db.projects.filter((p) => !p.deletedAt).map((p) => withDerived(db, p));

export const mockApi: Api = {
  projects: {
    list: () => tx(live),
    create: (input, templateId = null) => tx((db) => create(db, input, templateId)),
    update: (projectId, input) =>
      tx((db) => {
        const p = find(db, projectId);
        if (p.status !== input.status) log(db, projectId, "status", input.status);
        Object.assign(p, input, { upfrontPrice: upfront(input), updatedAt: now() });
        ensureClient(db, input.client);
        return withDerived(db, p);
      }),
    remove: (projectId) =>
      tx((db) => {
        find(db, projectId).deletedAt = now();
      }),
    restore: (projectId) =>
      tx((db) => {
        find(db, projectId).deletedAt = null;
      }),
    purge: (projectId) =>
      tx((db) => {
        db.projects = db.projects.filter((p) => p.id !== projectId);
      }),
    trash: () => tx((db) => db.projects.filter((p) => p.deletedAt)),
    setStatus: (projectId, status) =>
      tx((db) => {
        const p = find(db, projectId);
        p.status = status;
        p.completedAt = status === "completed" ? (p.completedAt ?? now()) : null;
        p.updatedAt = now();
        log(db, projectId, "status", status);
        return withDerived(db, p);
      }),
    markClientUpdateSent: (projectId) =>
      tx((db) => {
        const p = find(db, projectId);
        p.lastClientUpdateAt = now();
        p.nextClientUpdateDueAt = new Date(
          Date.now() + p.clientUpdateIntervalDays * 86_400_000,
        ).toISOString();
        log(db, projectId, "reminder", "client_update_sent");
        return withDerived(db, p);
      }),
    duplicate: (projectId) =>
      tx((db) => {
        const source = find(db, projectId);
        return create(
          db,
          { ...source, name: `${source.name} (copia)`, status: "waiting_payment" },
          null,
        );
      }),
    activity: (projectId) => tx((db) => db.activity.filter((a) => a.projectId === projectId)),
    search: (query) =>
      tx((db) => {
        const q = query.trim().toLowerCase();
        if (!q) return [];
        return live(db)
          .filter((p) =>
            [p.name, p.client, p.shortDescription ?? ""].some((v) => v.toLowerCase().includes(q)),
          )
          .slice(0, 12)
          .map((p) => ({
            projectId: p.id,
            title: p.name,
            subtitle: p.client,
            matched: "Proyecto",
          }));
      }),
    setTags: (projectId, tags) =>
      tx((db) => {
        const p = find(db, projectId);
        p.tags = tags;
        return withDerived(db, p);
      }),
  },
  references: {
    list: (projectId) => tx((db) => db.references.filter((r) => r.projectId === projectId)),
    // In the browser "sourcePath" is already a data: URL.
    import: (projectId, sourcePath) =>
      tx((db) => {
        const reference: ProjectReference = {
          id: id(),
          projectId,
          filePath: sourcePath,
          fileType: "png",
          addedAt: now(),
          source: "upload",
        };
        db.references.unshift(reference);
        return reference;
      }),
    paste: (projectId, data) =>
      mockApi.references.import(projectId, `data:image/png;base64,${data}`),
    remove: (refId) =>
      tx((db) => {
        db.references = db.references.filter((r) => r.id !== refId);
      }),
  },
  checklist: {
    list: (projectId) =>
      tx((db) =>
        db.checklist
          .filter((s) => s.projectId === projectId)
          .sort((a, b) => a.position - b.position),
      ),
    add: (projectId, label, parentId = null) => tx((db) => addStep(db, projectId, label, parentId)),
    toggle: (stepId) =>
      tx((db) => {
        const step = db.checklist.find((s) => s.id === stepId)!;
        step.done = !step.done;
        step.completedAt = step.done ? now() : null;
        if (step.done) log(db, step.projectId, "step", step.label);
        return { ...step };
      }),
    rename: (stepId, label) =>
      tx((db) => {
        const step = db.checklist.find((s) => s.id === stepId)!;
        step.label = label.trim();
        return { ...step };
      }),
    reorder: (_projectId, ids) =>
      tx((db) => {
        for (const step of db.checklist) {
          const position = ids.indexOf(step.id);
          if (position >= 0) step.position = position;
        }
      }),
    remove: (stepId) =>
      tx((db) => {
        db.checklist = db.checklist.filter((s) => s.id !== stepId && s.parentId !== stepId);
      }),
  },
  templates: {
    list: () => tx((db) => db.templates),
    save: (template) =>
      tx((db) => {
        const existing = db.templates.find((t) => t.id === template.id);
        if (existing) Object.assign(existing, template);
        else db.templates.push({ ...template, id: id() });
      }),
    remove: (templateId) =>
      tx((db) => {
        db.templates = db.templates.filter((t) => t.id !== templateId);
      }),
  },
  payments: {
    list: (projectId) => tx((db) => db.payments.filter((p) => p.projectId === projectId)),
    add: (input) =>
      tx((db) => {
        const project = find(db, input.projectId);
        db.payments.unshift({ ...input, id: id(), currency: project.currency });
        log(db, input.projectId, "payment", project.currency, input.amount);
      }),
    remove: (paymentId) =>
      tx((db) => {
        db.payments = db.payments.filter((p) => p.id !== paymentId);
      }),
  },
  time: {
    list: (projectId) => tx((db) => db.time.filter((t) => t.projectId === projectId)),
    add: (projectId, stepId, seconds, startedAt) =>
      tx((db) => {
        db.time.unshift({ id: id(), projectId, stepId, seconds, startedAt });
      }),
  },
  clients: {
    list: () =>
      tx((db) =>
        db.clients.map((c) => {
          const own = live(db).filter((p) => p.client.toLowerCase() === c.name.toLowerCase());
          return {
            ...c,
            projectCount: own.length,
            billed: own.reduce((s, p) => s + p.totalPrice * p.exchangeRate, 0),
          };
        }),
      ),
    update: (clientId, contact, notes) =>
      tx((db) => {
        Object.assign(db.clients.find((c) => c.id === clientId) ?? {}, { contact, notes });
      }),
  },
  tags: { list: () => tx((db) => [...new Set(db.projects.flatMap((p) => p.tags))].sort()) },
  stats: {
    money: () =>
      tx((db) => {
        const month = toDateString(new Date()).slice(0, 7);
        const rate = (projectId: string) =>
          db.projects.find((p) => p.id === projectId)?.exchangeRate ?? 1;
        return {
          collectedThisMonth: db.payments
            .filter((p) => p.paidAt.startsWith(month))
            .reduce((s, p) => s + p.amount * rate(p.projectId), 0),
          pending: live(db).reduce(
            (s, p) => s + Math.max(p.totalPrice - p.paidAmount, 0) * p.exchangeRate,
            0,
          ),
        };
      }),
    streak: () =>
      tx((db) => {
        const days = db.activity
          .filter((a) => a.detail === "client_update_sent" && daysUntil(a.at) > -7)
          .map((a) => toDateString(new Date(a.at)));
        return new Set(days).size;
      }),
    analytics: (from, to) =>
      tx((db) => {
        const inRange = (date: string) => (!from || date >= from) && (!to || date <= to);
        const projects = live(db).filter((p) => inRange(toDateString(new Date(p.createdAt))));
        const payments = db.payments.filter((p) => inRange(p.paidAt));
        const billed = projects.reduce((s, p) => s + p.totalPrice * p.exchangeRate, 0);
        const bucket = (key: "status" | "size" | "difficulty") =>
          [...new Set(projects.map((p) => p[key]))].map((k) => ({
            key: k as string,
            count: projects.filter((p) => p[key] === k).length,
          }));
        const months = new Map<string, { billed: number; collected: number }>();
        const month = (m: string) => {
          const entry = months.get(m) ?? { billed: 0, collected: 0 };
          months.set(m, entry);
          return entry;
        };
        for (const p of projects) {
          month(toDateString(new Date(p.createdAt)).slice(0, 7)).billed +=
            p.totalPrice * p.exchangeRate;
        }
        for (const p of payments) month(p.paidAt.slice(0, 7)).collected += p.amount;
        return {
          billed,
          collected: payments.reduce((s, p) => s + p.amount, 0),
          averageTicket: projects.length ? billed / projects.length : 0,
          hourlyRate: null,
          revenueByMonth: [...months].sort().map(([m, v]) => ({ month: m, ...v })),
          byStatus: bucket("status"),
          bySize: bucket("size"),
          byDifficulty: bucket("difficulty"),
          revenueByClient: [...new Set(projects.map((p) => p.client))].map((client) => ({
            client,
            amount: projects
              .filter((p) => p.client === client)
              .reduce((s, p) => s + p.totalPrice * p.exchangeRate, 0),
          })),
          avgEstimatedDays: null,
          avgActualDays: null,
          deliverySample: 0,
        };
      }),
    exportCsv: async () => {},
  },
  reminders: {
    acknowledgeActive: async () => {},
    completeFocusSession: async () => {},
  },
  settings: {
    set: (key, value) =>
      tx((db) => {
        db.settings[key] = value;
      }),
    getAll: () => tx((db) => db.settings),
  },
  app: {
    info: () =>
      tx((db) => ({
        version: "preview",
        shortcut: db.settings["shortcuts.quick_capture"] ?? "Ctrl+Shift+Space",
        shortcutError: null,
        autostart: db.settings["general.autostart"] === "true",
      })),
    setAutostart: (enabled) => mockApi.settings.set("general.autostart", String(enabled)),
    setShortcut: (shortcut) => mockApi.settings.set("shortcuts.quick_capture", shortcut),
    openLogs: async () => {},
    logError: async (message) => console.error(message),
    checkUpdate: async () => null,
    installUpdate: async () => {},
  },
  // The browser preview only simulates conversions; no file is produced.
  converter: {
    targets: async (extension) =>
      (MOCK_TARGETS[extension] ?? []).map((ext) => ({
        ext,
        engine: "native" as const,
        ready: true,
      })),
    convert: (_job, inputPath, to) =>
      tx((db) => {
        const [stem, from = ""] = inputPath.split(/\.(?=[^.]*$)/);
        const item: Conversion = {
          id: crypto.randomUUID(),
          sourceName: inputPath,
          name: `${stem}.${to}`,
          from,
          to,
          size: 1024,
          files: 1,
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
          saved: false,
        };
        db.conversions.unshift(item);
        return item;
      }),
    list: () => tx((db) => db.conversions),
    save: (id) =>
      tx((db) => {
        const item = db.conversions.find((c) => c.id === id);
        if (item) item.saved = true;
      }),
    remove: (id) =>
      tx((db) => {
        db.conversions = db.conversions.filter((c) => c.id !== id);
      }),
    clear: () =>
      tx((db) => {
        db.conversions = [];
      }),
  },
  backgrounds: {
    list: () => tx((db) => db.backgrounds),
    // In the browser the "path" is a data URL picked with a file input.
    add: (sourcePath) =>
      tx((db) => {
        const item = { name: `fondo-${db.backgrounds.length + 1}`, path: sourcePath };
        db.backgrounds.push(item);
        return item;
      }),
    remove: (name) =>
      tx((db) => {
        db.backgrounds = db.backgrounds.filter((b) => b.name !== name);
      }),
    openFolder: async () => {},
  },
  backup: {
    export: async (path) => path,
    preview: async () => ({ exportedAt: now(), projects: 0 }),
    import: async () => {},
  },
  quickCapture: {
    add: (text) =>
      tx((db) => {
        const capture: QuickCapture = {
          id: id(),
          text: text.trim(),
          createdAt: now(),
          projectId: null,
          resolvedAt: null,
        };
        db.captures.unshift(capture);
        return capture;
      }),
    list: () => tx((db) => db.captures.filter((c) => !c.resolvedAt)),
    classify: (captureId, projectId, asStep) =>
      tx((db) => {
        const capture = db.captures.find((c) => c.id === captureId)!;
        find(db, projectId);
        if (asStep) addStep(db, projectId, capture.text, null);
        Object.assign(capture, { projectId, resolvedAt: now() });
        return { ...capture };
      }),
    setDismissed: (captureId, dismissed) =>
      tx((db) => {
        const capture = db.captures.find((c) => c.id === captureId);
        if (capture) capture.resolvedAt = dismissed ? now() : null;
      }),
  },
};
