/**
 * In-memory/localStorage stand-in for the Tauri backend, used only when the
 * app is opened outside the real Tauri webview (e.g. previewing the UI in a
 * plain browser). Mirrors src-tauri command behavior closely enough for
 * visual/interaction verification — it is never used by the packaged app.
 */
import { computeNextClientUpdateDueAt, computeUpfrontPrice } from "@/lib/calc";
import type {
  ChecklistItem,
  ClientRevenue,
  DeliveryTimeStats,
  MonthlyRevenue,
  Project,
  ProjectDistribution,
  ProjectInput,
  ProjectReference,
  ProjectStatus,
  ProjectStatusHistoryEntry,
  QuickCapture,
  ReminderLogEntry,
  ReminderType,
} from "@/lib/types";

const STORAGE_KEY = "commission-suite-mock-db";

const DEFAULT_CHECKLIST_TEMPLATE = [
  "Blockout",
  "Assets",
  "Texturizado",
  "Iluminación",
  "Optimización",
  "Exportar",
  "Entrega",
];

interface MockDb {
  projects: Project[];
  references: ProjectReference[];
  history: ProjectStatusHistoryEntry[];
  checklist: ChecklistItem[];
  reminders: ReminderLogEntry[];
  settings: Record<string, string>;
  quickCaptures: QuickCapture[];
}

function emptyDb(): MockDb {
  return {
    projects: [],
    references: [],
    history: [],
    checklist: [],
    reminders: [],
    settings: {},
    quickCaptures: [],
  };
}

function load(): MockDb {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyDb();
    return { ...emptyDb(), ...(JSON.parse(raw) as MockDb) };
  } catch {
    return emptyDb();
  }
}

function save(db: MockDb) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // best-effort only — this is a preview convenience, not real storage
  }
}

function uid() {
  return crypto.randomUUID();
}

function now() {
  return new Date().toISOString();
}

function bytesToDataUrl(bytes: number[], mime = "image/png"): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return `data:${mime};base64,${btoa(binary)}`;
}

function toProject(input: ProjectInput, id: string): Project {
  const timestamp = now();
  const upfrontPrice = computeUpfrontPrice(input.totalPrice);
  const nextDue = computeNextClientUpdateDueAt(timestamp, input.clientUpdateIntervalDays);
  return {
    id,
    name: input.name,
    client: input.client,
    mapType: input.mapType,
    visualStyle: input.visualStyle,
    size: input.size,
    difficulty: input.difficulty,
    status: input.status,
    priority: input.priority,
    clientUpdateIntervalDays: input.clientUpdateIntervalDays,
    totalPrice: input.totalPrice,
    upfrontPrice,
    estimatedDeliveryDate: input.estimatedDeliveryDate,
    shortDescription: input.shortDescription,
    clientContact: input.clientContact,
    createdAt: timestamp,
    updatedAt: timestamp,
    completedAt: null,
    lastClientUpdateAt: timestamp,
    nextClientUpdateDueAt: nextDue,
  };
}

export const mockApi = {
  projects: {
    async create(input: ProjectInput) {
      const db = load();
      const project = toProject(input, uid());
      db.projects.unshift(project);
      DEFAULT_CHECKLIST_TEMPLATE.forEach((label, position) => {
        db.checklist.push({
          id: uid(),
          projectId: project.id,
          label,
          done: false,
          position,
          createdAt: project.createdAt,
          completedAt: null,
          description: null,
          dueDate: null,
          estimateHours: null,
        });
      });
      save(db);
      return project;
    },
    async get(id: string) {
      return load().projects.find((p) => p.id === id) ?? null;
    },
    async list() {
      return load().projects;
    },
    async update(id: string, input: ProjectInput) {
      const db = load();
      const idx = db.projects.findIndex((p) => p.id === id);
      if (idx === -1) throw new Error(`project ${id} not found`);
      const existing = db.projects[idx];
      const upfrontPrice = computeUpfrontPrice(input.totalPrice);
      const nextDue = computeNextClientUpdateDueAt(
        existing.lastClientUpdateAt,
        input.clientUpdateIntervalDays,
      );
      const timestamp = now();
      const statusChanged = input.status !== existing.status;
      const updated: Project = {
        ...existing,
        ...input,
        upfrontPrice,
        nextClientUpdateDueAt: nextDue,
        updatedAt: timestamp,
        completedAt: statusChanged
          ? input.status === "completed"
            ? existing.completedAt ?? timestamp
            : null
          : existing.completedAt,
      };
      db.projects[idx] = updated;
      if (statusChanged) {
        db.history.unshift({ id: uid(), projectId: id, status: input.status, changedAt: timestamp });
      }
      save(db);
      return updated;
    },
    async remove(id: string) {
      const db = load();
      db.projects = db.projects.filter((p) => p.id !== id);
      save(db);
    },
    async setStatus(id: string, status: ProjectStatus) {
      const db = load();
      const idx = db.projects.findIndex((p) => p.id === id);
      if (idx === -1) throw new Error(`project ${id} not found`);
      const timestamp = now();
      db.projects[idx] = {
        ...db.projects[idx],
        status,
        updatedAt: timestamp,
        completedAt:
          status === "completed" ? db.projects[idx].completedAt ?? timestamp : null,
      };
      db.history.unshift({
        id: uid(),
        projectId: id,
        status,
        changedAt: timestamp,
      });
      save(db);
      return db.projects[idx];
    },
    async markClientUpdateSent(id: string) {
      const db = load();
      const idx = db.projects.findIndex((p) => p.id === id);
      if (idx === -1) throw new Error(`project ${id} not found`);
      const timestamp = now();
      const nextDue = computeNextClientUpdateDueAt(
        timestamp,
        db.projects[idx].clientUpdateIntervalDays,
      );
      db.projects[idx] = {
        ...db.projects[idx],
        lastClientUpdateAt: timestamp,
        nextClientUpdateDueAt: nextDue,
        updatedAt: timestamp,
      };
      db.reminders.unshift({
        id: uid(),
        projectId: id,
        type: "client_update_sent",
        triggeredAt: timestamp,
        acknowledgedAt: timestamp,
      });
      save(db);
      return db.projects[idx];
    },
  },
  references: {
    /** In-browser preview: `sourcePath` is actually a data: URL produced by
     * reading the picked File via FileReader (no real filesystem access). */
    async import(projectId: string, sourcePath: string) {
      const db = load();
      const ext = sourcePath.startsWith("data:")
        ? sourcePath.slice(5, sourcePath.indexOf(";")).split("/")[1] ?? "bin"
        : (sourcePath.split(".").pop() ?? "bin");
      const ref: ProjectReference = {
        id: uid(),
        projectId,
        filePath: sourcePath,
        fileType: ext,
        addedAt: now(),
        source: "upload",
      };
      db.references.unshift(ref);
      save(db);
      return ref;
    },
    async addClipboardImage(projectId: string, bytes: number[]) {
      const db = load();
      const ref: ProjectReference = {
        id: uid(),
        projectId,
        filePath: bytesToDataUrl(bytes),
        fileType: "png",
        addedAt: now(),
        source: "clipboard",
      };
      db.references.unshift(ref);
      save(db);
      return ref;
    },
    async list(projectId: string) {
      return load().references.filter((r) => r.projectId === projectId);
    },
    async remove(id: string) {
      const db = load();
      db.references = db.references.filter((r) => r.id !== id);
      save(db);
    },
  },
  history: {
    async list(projectId: string) {
      return load().history.filter((h) => h.projectId === projectId);
    },
  },
  checklist: {
    async list(projectId: string) {
      return load().checklist.filter((c) => c.projectId === projectId).sort((a, b) => a.position - b.position);
    },
    async add(projectId: string, label: string) {
      const db = load();
      const items = db.checklist.filter((c) => c.projectId === projectId);
      const item: ChecklistItem = {
        id: uid(),
        projectId,
        label,
        done: false,
        position: items.length,
        createdAt: now(),
        completedAt: null,
        description: null,
        dueDate: null,
        estimateHours: null,
      };
      db.checklist.push(item);
      save(db);
      return item;
    },
    async toggle(id: string) {
      const db = load();
      const idx = db.checklist.findIndex((c) => c.id === id);
      if (idx === -1) throw new Error(`checklist item ${id} not found`);
      const done = !db.checklist[idx].done;
      db.checklist[idx] = { ...db.checklist[idx], done, completedAt: done ? now() : null };
      save(db);
      return db.checklist[idx];
    },
    async remove(id: string) {
      const db = load();
      db.checklist = db.checklist.filter((c) => c.id !== id);
      save(db);
    },
  },
  reminders: {
    async logTriggered(projectId: string | null, kind: ReminderType) {
      const db = load();
      const entry: ReminderLogEntry = {
        id: uid(),
        projectId,
        type: kind,
        triggeredAt: now(),
        acknowledgedAt: null,
      };
      db.reminders.unshift(entry);
      save(db);
      return entry;
    },
    async acknowledge(id: string) {
      const db = load();
      const idx = db.reminders.findIndex((r) => r.id === id);
      if (idx === -1) throw new Error(`reminder ${id} not found`);
      db.reminders[idx] = { ...db.reminders[idx], acknowledgedAt: now() };
      save(db);
      return db.reminders[idx];
    },
    /** No-op: the hourly scheduler only runs in the real backend, so there's
     * never an active reminder to acknowledge in browser preview mode. */
    async acknowledgeActive() {},
    /** No-op: no persistent alarm system to reuse outside the real backend. */
    async completeFocusSession() {},
    async list(limit = 200) {
      return load().reminders.slice(0, limit);
    },
  },
  settings: {
    async get(key: string) {
      return load().settings[key] ?? null;
    },
    async set(key: string, value: string) {
      const db = load();
      db.settings[key] = value;
      save(db);
    },
    async getAll() {
      return load().settings;
    },
  },
  analytics: {
    async revenueByMonth(from: string | null, to: string | null): Promise<MonthlyRevenue[]> {
      const projects = load().projects.filter((p) => inRange(p.createdAt, from, to));
      const byMonth = new Map<string, number>();
      for (const p of projects) {
        const month = p.createdAt.slice(0, 7);
        byMonth.set(month, (byMonth.get(month) ?? 0) + p.totalPrice);
      }
      return [...byMonth.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, amount]) => ({ month, amount }));
    },
    async projectDistribution(from: string | null, to: string | null): Promise<ProjectDistribution> {
      const projects = load().projects.filter((p) => inRange(p.createdAt, from, to));
      const bucket = (key: (p: Project) => string) => {
        const counts = new Map<string, number>();
        for (const p of projects) counts.set(key(p), (counts.get(key(p)) ?? 0) + 1);
        return [...counts.entries()]
          .sort(([, a], [, b]) => b - a)
          .map(([key, count]) => ({ key, count }));
      };
      return {
        byStatus: bucket((p) => p.status),
        bySize: bucket((p) => p.size),
        byDifficulty: bucket((p) => p.difficulty),
      };
    },
    async deliveryTimeStats(from: string | null, to: string | null): Promise<DeliveryTimeStats> {
      const projects = load().projects.filter(
        (p) => inRange(p.createdAt, from, to) && p.completedAt && p.estimatedDeliveryDate,
      );
      if (projects.length === 0) {
        return { avgEstimatedDays: null, avgActualDays: null, sampleSize: 0 };
      }
      const days = (a: string, b: string) => (new Date(a).getTime() - new Date(b).getTime()) / 86_400_000;
      const avgEstimatedDays =
        projects.reduce((sum, p) => sum + days(p.estimatedDeliveryDate!, p.createdAt), 0) / projects.length;
      const avgActualDays =
        projects.reduce((sum, p) => sum + days(p.completedAt!, p.createdAt), 0) / projects.length;
      return { avgEstimatedDays, avgActualDays, sampleSize: projects.length };
    },
    async revenueByClient(from: string | null, to: string | null): Promise<ClientRevenue[]> {
      const projects = load().projects.filter((p) => inRange(p.createdAt, from, to));
      const byClient = new Map<string, number>();
      for (const p of projects) byClient.set(p.client, (byClient.get(p.client) ?? 0) + p.totalPrice);
      return [...byClient.entries()]
        .sort(([, a], [, b]) => b - a)
        .slice(0, 10)
        .map(([client, amount]) => ({ client, amount }));
    },
  },
  backup: {
    /** Real export/import needs the filesystem + a zip writer, so it only
     * runs against the actual Tauri backend — nothing meaningful to preview
     * here beyond not crashing the Settings page. */
    async export(): Promise<string> {
      throw new Error("El backup solo está disponible en la app de escritorio.");
    },
    async import(): Promise<void> {
      throw new Error("El backup solo está disponible en la app de escritorio.");
    },
  },
  quickCapture: {
    async add(text: string) {
      const db = load();
      const capture: QuickCapture = {
        id: uid(),
        text,
        createdAt: now(),
        projectId: null,
        resolvedAt: null,
      };
      db.quickCaptures.unshift(capture);
      save(db);
      return capture;
    },
    async list(includeResolved = false) {
      const captures = load().quickCaptures;
      return includeResolved ? captures : captures.filter((c) => !c.resolvedAt);
    },
    async classify(id: string, projectId: string) {
      const db = load();
      const idx = db.quickCaptures.findIndex((c) => c.id === id);
      if (idx === -1) throw new Error(`quick capture ${id} not found`);
      db.quickCaptures[idx] = { ...db.quickCaptures[idx], projectId, resolvedAt: now() };
      save(db);
      return db.quickCaptures[idx];
    },
    async dismiss(id: string) {
      const db = load();
      const idx = db.quickCaptures.findIndex((c) => c.id === id);
      if (idx === -1) throw new Error(`quick capture ${id} not found`);
      db.quickCaptures[idx] = { ...db.quickCaptures[idx], resolvedAt: now() };
      save(db);
      return db.quickCaptures[idx];
    },
  },
};

function inRange(date: string, from: string | null, to: string | null): boolean {
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}
