#!/usr/bin/env node
// Commission Suite MCP server: lets an AI read project context and create
// fully-specified projects (tasks, dates, references) in the app's SQLite DB.
// Talks to the same data.db the Tauri app uses. The app owns the schema: this
// server only reads and writes it, and business rules come from shared/rules.json.
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const DATA_DIR =
  process.env.COMMISSION_SUITE_DATA ||
  path.join(process.env.APPDATA || "", "com.darpa.commissionsuite");
const DB_PATH = path.join(DATA_DIR, "data.db");

if (!fs.existsSync(DB_PATH)) {
  console.error(`Commission Suite DB not found at ${DB_PATH}. Open the app once, or set COMMISSION_SUITE_DATA.`);
  process.exit(1);
}

const RULES = JSON.parse(fs.readFileSync(new URL("../shared/rules.json", import.meta.url), "utf8"));
const SCHEMA_VERSION = 5;

const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");

const { user_version: version } = db.prepare("PRAGMA user_version").get();
if (version < SCHEMA_VERSION) {
  console.error("This database is from an older Commission Suite. Open the app (0.3.0 or newer) once first.");
  process.exit(1);
}
db.exec("PRAGMA journal_mode = WAL;");

const now = () => new Date().toISOString();
const uid = () => randomUUID();
const text = (obj) => ({ content: [{ type: "text", text: typeof obj === "string" ? obj : JSON.stringify(obj, null, 2) }] });
const fail = (msg) => ({ isError: true, content: [{ type: "text", text: msg }] });

const SIZES = RULES.sizes;
const STATUSES = RULES.statuses;
const ACTIVE = RULES.openStatuses;
const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"];
const MAX_REFERENCE_BYTES = 25 * 1024 * 1024;

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

function tx(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const r = fn();
    db.exec("COMMIT");
    return r;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

// ---- date planning -------------------------------------------------------

function isWorkday(d, workWeekends) {
  const day = d.getDay();
  return workWeekends || (day !== 0 && day !== 6);
}

/** Adds `days` (fractional rounded up) working days to `start`. */
function addWorkdays(start, days, workWeekends) {
  const d = new Date(start);
  let left = Math.ceil(days);
  while (left > 0) {
    d.setDate(d.getDate() + 1);
    if (isWorkday(d, workWeekends)) left--;
  }
  return d;
}

// Calendar dates are local: UTC would move them a day west of Greenwich.
const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDate = (value) => new Date(`${value}T00:00:00`);

function remainingHours(projectId) {
  const r = db
    .prepare("SELECT COALESCE(SUM(COALESCE(estimate_hours, 0)), 0) AS h FROM project_checklist_items WHERE project_id = ? AND done = 0")
    .get(projectId);
  return r.h;
}

/** Hours already committed to active projects (queue ahead of a new one). */
function queuedHours() {
  const rows = db
    .prepare(`SELECT id, name, estimated_delivery_date FROM projects WHERE deleted_at IS NULL AND status IN (${ACTIVE.map(() => "?").join(",")})`)
    .all(...ACTIVE);
  return rows.map((p) => ({ id: p.id, name: p.name, estimatedDeliveryDate: p.estimated_delivery_date, remainingHours: remainingHours(p.id) }));
}

function planDelivery({ totalHours, hoursPerDay, bufferPct, workWeekends, includeQueue, startDate }) {
  const queue = includeQueue ? queuedHours() : [];
  const queueHours = queue.reduce((s, p) => s + p.remainingHours, 0);
  const buffered = (totalHours + queueHours) * (1 + bufferPct / 100);
  const workdays = buffered / hoursPerDay;
  const start = startDate ? parseDate(startDate) : new Date();
  const end = addWorkdays(start, workdays, workWeekends);
  return { start, end, queue, queueHours, workdays: Math.ceil(workdays), buffered };
}

/** Spreads task due dates proportionally across the plan, in order. */
function scheduleTasks(tasks, start, hoursPerDay, bufferPct, workWeekends, queueHours) {
  let cumulative = queueHours;
  return tasks.map((t) => {
    cumulative += t.estimateHours ?? 0;
    if (t.dueDate) return t.dueDate;
    if (t.estimateHours == null) return null;
    const days = (cumulative * (1 + bufferPct / 100)) / hoursPerDay;
    return iso(addWorkdays(start, days, workWeekends));
  });
}

// ---- references ----------------------------------------------------------

function checkImage(file) {
  if (!fs.existsSync(file)) return `File not found: ${file}`;
  const ext = path.extname(file).slice(1).toLowerCase();
  if (!IMAGE_EXTENSIONS.includes(ext)) return `Only images can be references: ${file}`;
  if (fs.statSync(file).size > MAX_REFERENCE_BYTES) return `Image over 25 MB: ${file}`;
  return null;
}

/** Stored relative to the data dir so backups work on another PC. */
function attachReference(projectId, srcPath) {
  const ext = path.extname(srcPath).slice(1).toLowerCase();
  const relative = `projects/${projectId}/references/${uid()}.${ext}`;
  const dest = path.join(DATA_DIR, ...relative.split("/"));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(srcPath, dest);
  const id = uid();
  db.prepare("INSERT INTO project_references (id, project_id, file_path, file_type, added_at, source) VALUES (?,?,?,?,?,'upload')")
    .run(id, projectId, relative, ext, now());
  return { id, file: dest };
}

function linkClient(projectId, name) {
  db.prepare("INSERT OR IGNORE INTO clients (id, name) VALUES (?, ?)").run(uid(), name.trim());
  db.prepare("UPDATE projects SET client_id = (SELECT id FROM clients WHERE name = ? COLLATE NOCASE) WHERE id = ?")
    .run(name.trim(), projectId);
}

const exists = (id) => !!db.prepare("SELECT 1 FROM projects WHERE id = ? AND deleted_at IS NULL").get(id);

// ---- reads ---------------------------------------------------------------

function mapTask(r) {
  return {
    id: r.id, label: r.label, description: r.description, done: !!r.done,
    position: r.position, dueDate: r.due_date, estimateHours: r.estimate_hours, completedAt: r.completed_at,
  };
}

function fullProject(id) {
  const p = db.prepare("SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL").get(id);
  if (!p) return null;
  return {
    id: p.id, name: p.name, client: p.client, mapType: p.map_type, visualStyle: p.visual_style,
    size: p.size, difficulty: p.difficulty, status: p.status, priority: p.priority,
    clientUpdateIntervalDays: p.client_update_interval_days, totalPrice: p.total_price,
    upfrontPrice: p.upfront_price, upfrontPercent: p.upfront_percent, currency: p.currency,
    payments: db.prepare("SELECT amount, currency, paid_at, method FROM payments WHERE project_id = ? ORDER BY paid_at").all(id), estimatedDeliveryDate: p.estimated_delivery_date,
    shortDescription: p.short_description, clientContact: p.client_contact,
    createdAt: p.created_at, completedAt: p.completed_at,
    nextClientUpdateDueAt: p.next_client_update_due_at,
    tasks: db.prepare("SELECT * FROM project_checklist_items WHERE project_id = ? ORDER BY position").all(id).map(mapTask),
    references: db.prepare("SELECT id, file_path, file_type, source, added_at FROM project_references WHERE project_id = ?").all(id),
    statusHistory: db.prepare("SELECT status, changed_at FROM project_status_history WHERE project_id = ? ORDER BY changed_at").all(id),
  };
}

// ---- server --------------------------------------------------------------

const server = new McpServer({ name: "commission-suite", version: "0.3.0" });

server.registerTool(
  "get_overview",
  {
    description:
      "Start here. Returns the user's active projects with remaining task hours and delivery dates, plus capacity settings. Use it to understand current workload before planning a new project.",
    inputSchema: {},
  },
  async () => {
    const queue = queuedHours();
    return text({
      today: iso(new Date()),
      activeProjects: queue,
      totalRemainingHours: queue.reduce((s, p) => s + p.remainingHours, 0),
      allowedSizes: SIZES,
      allowedStatuses: STATUSES,
      notes: "Tasks without estimateHours count as 0h. Dates are YYYY-MM-DD.",
    });
  },
);

server.registerTool(
  "list_projects",
  {
    description: "List projects (summary). Optionally filter by status.",
    inputSchema: { status: z.enum(STATUSES).optional() },
  },
  async ({ status }) => {
    const rows = status
      ? db.prepare("SELECT * FROM projects WHERE deleted_at IS NULL AND status = ? ORDER BY created_at DESC").all(status)
      : db.prepare("SELECT * FROM projects WHERE deleted_at IS NULL ORDER BY created_at DESC").all();
    return text(rows.map((p) => ({
      id: p.id, name: p.name, client: p.client, status: p.status, size: p.size,
      priority: p.priority, estimatedDeliveryDate: p.estimated_delivery_date, totalPrice: p.total_price,
    })));
  },
);

server.registerTool(
  "get_project",
  {
    description: "Full detail of one project: fields, all tasks (with descriptions/dates/hours), references and status history.",
    inputSchema: { id: z.string() },
  },
  async ({ id }) => {
    const p = fullProject(id);
    return p ? text(p) : fail(`Project ${id} not found`);
  },
);

server.registerTool(
  "suggest_delivery_date",
  {
    description:
      "Compute a realistic delivery date from estimated hours, the user's daily capacity, a safety buffer and (optionally) the hours already queued in active projects. Call before create_project if unsure about hours.",
    inputSchema: {
      totalHours: z.number().positive().describe("Total estimated work hours of the new project"),
      hoursPerDay: z.number().positive().max(16).default(4).describe("Realistic focused hours per working day"),
      bufferPct: z.number().min(0).max(200).default(25).describe("Safety margin on top, e.g. 25 = +25%"),
      workWeekends: z.boolean().default(false),
      includeQueue: z.boolean().default(true).describe("Add remaining hours of active projects ahead of this one"),
      startDate: dateSchema.optional().describe("YYYY-MM-DD, default today"),
    },
  },
  async (a) => {
    const plan = planDelivery(a);
    return text({
      suggestedDeliveryDate: iso(plan.end),
      workingDays: plan.workdays,
      hoursIncludingBufferAndQueue: Math.round(plan.buffered * 10) / 10,
      queueHoursAhead: plan.queueHours,
      queue: plan.queue,
    });
  },
);

const taskSchema = z.object({
  label: z.string().min(1).describe("Short task name"),
  description: z.string().optional().describe("What exactly to do, acceptance criteria, tips"),
  estimateHours: z.number().positive().optional().describe("Realistic hours for this task"),
  dueDate: dateSchema.optional().describe("YYYY-MM-DD; omitted = auto-scheduled from hours"),
});

server.registerTool(
  "create_project",
  {
    description:
      "Create a project with its own task list (replaces the default template), a realistic delivery date and optional reference files. If estimatedDeliveryDate is omitted it is computed from task hours + current workload. Task due dates are auto-spread when omitted. Returns the created project.",
    inputSchema: {
      name: z.string().min(1),
      client: z.string().min(1),
      size: z.enum(SIZES),
      difficulty: z.enum(RULES.difficulties).default("medium"),
      priority: z.enum(RULES.priorities).default("medium"),
      status: z.enum(STATUSES).default("waiting_payment"),
      mapType: z.string().default(""),
      visualStyle: z.string().default(""),
      clientUpdateIntervalDays: z.number().refine((n) => RULES.updateIntervals.includes(n)).default(3),
      totalPrice: z.number().min(0).default(0),
      currency: z.string().length(3).default(RULES.defaultCurrency),
      upfrontPercent: z.number().min(0).max(100).default(RULES.defaultUpfrontPercent),
      description: z.string().optional().describe("Long brief: scope, requirements, context, links/URLs, notes"),
      clientContact: z.string().optional(),
      estimatedDeliveryDate: dateSchema.optional().describe("YYYY-MM-DD; omit to auto-compute"),
      tasks: z.array(taskSchema).min(1),
      referenceFiles: z.array(z.string()).default([]).describe("Absolute local image paths (max 25 MB) to copy in as references"),
      hoursPerDay: z.number().positive().max(16).default(4),
      bufferPct: z.number().min(0).max(200).default(25),
      workWeekends: z.boolean().default(false),
    },
  },
  async (a) => {
    for (const f of a.referenceFiles) {
      const problem = checkImage(f);
      if (problem) return fail(problem);
    }
    const totalHours = a.tasks.reduce((s, t) => s + (t.estimateHours ?? 0), 0);
    const plan = planDelivery({
      totalHours, hoursPerDay: a.hoursPerDay, bufferPct: a.bufferPct,
      workWeekends: a.workWeekends, includeQueue: true,
    });
    const delivery = a.estimatedDeliveryDate ?? (totalHours > 0 ? iso(plan.end) : null);
    const dues = scheduleTasks(a.tasks, plan.start, a.hoursPerDay, a.bufferPct, a.workWeekends, plan.queueHours);

    const id = uid();
    const ts = now();
    const next = new Date(Date.now() + a.clientUpdateIntervalDays * 86400000).toISOString();
    const refs = [];
    tx(() => {
      db.prepare(
        `INSERT INTO projects (id,name,client,map_type,visual_style,size,difficulty,status,priority,
          client_update_interval_days,total_price,upfront_price,estimated_delivery_date,short_description,
          client_contact,created_at,updated_at,completed_at,last_client_update_at,next_client_update_due_at,
          currency,upfront_percent)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,?,?,?,?)`,
      ).run(
        id, a.name, a.client, a.mapType, a.visualStyle, a.size, a.difficulty, a.status, a.priority,
        a.clientUpdateIntervalDays, a.totalPrice, Math.round(a.totalPrice * a.upfrontPercent) / 100, delivery,
        a.description ?? null, a.clientContact ?? null, ts, ts, ts, next, a.currency, a.upfrontPercent,
      );
      db.prepare("INSERT INTO project_status_history (id,project_id,status,changed_at) VALUES (?,?,?,?)").run(uid(), id, a.status, ts);
      const ins = db.prepare(
        "INSERT INTO project_checklist_items (id,project_id,label,done,position,created_at,description,due_date,estimate_hours) VALUES (?,?,?,0,?,?,?,?,?)",
      );
      a.tasks.forEach((t, i) => ins.run(uid(), id, t.label, i, ts, t.description ?? null, dues[i], t.estimateHours ?? null));
      linkClient(id, a.client);
      for (const f of a.referenceFiles) refs.push(attachReference(id, f));
    });
    return text({ created: fullProject(id), planning: { totalHours, workingDays: plan.workdays, queueHoursAhead: plan.queueHours } });
  },
);

server.registerTool(
  "add_tasks",
  {
    description: "Append tasks (name, description, hours, due date) to an existing project. Due dates auto-spread from today if omitted.",
    inputSchema: {
      projectId: z.string(),
      tasks: z.array(taskSchema).min(1),
      hoursPerDay: z.number().positive().max(16).default(4),
      workWeekends: z.boolean().default(false),
    },
  },
  async (a) => {
    if (!exists(a.projectId)) return fail(`Project ${a.projectId} not found`);
    const start = new Date();
    const dues = scheduleTasks(a.tasks, start, a.hoursPerDay, 0, a.workWeekends, remainingHours(a.projectId));
    tx(() => {
      let pos = db.prepare("SELECT COALESCE(MAX(position),-1)+1 AS p FROM project_checklist_items WHERE project_id = ?").get(a.projectId).p;
      const ins = db.prepare(
        "INSERT INTO project_checklist_items (id,project_id,label,done,position,created_at,description,due_date,estimate_hours) VALUES (?,?,?,0,?,?,?,?,?)",
      );
      a.tasks.forEach((t, i) => ins.run(uid(), a.projectId, t.label, pos++, now(), t.description ?? null, dues[i], t.estimateHours ?? null));
    });
    return text(fullProject(a.projectId).tasks);
  },
);

server.registerTool(
  "update_task",
  {
    description: "Edit a task's name, description, hours or due date, or mark it done/undone.",
    inputSchema: {
      taskId: z.string(),
      label: z.string().optional(),
      description: z.string().nullable().optional(),
      estimateHours: z.number().positive().nullable().optional(),
      dueDate: dateSchema.nullable().optional(),
      done: z.boolean().optional(),
    },
  },
  async (a) => {
    const row = db.prepare("SELECT * FROM project_checklist_items WHERE id = ?").get(a.taskId);
    if (!row) return fail(`Task ${a.taskId} not found`);
    const done = a.done ?? !!row.done;
    db.prepare(
      "UPDATE project_checklist_items SET label=?, description=?, estimate_hours=?, due_date=?, done=?, completed_at=? WHERE id=?",
    ).run(
      a.label ?? row.label,
      a.description !== undefined ? a.description : row.description,
      a.estimateHours !== undefined ? a.estimateHours : row.estimate_hours,
      a.dueDate !== undefined ? a.dueDate : row.due_date,
      done ? 1 : 0,
      done ? (row.completed_at ?? now()) : null,
      a.taskId,
    );
    return text(mapTask(db.prepare("SELECT * FROM project_checklist_items WHERE id = ?").get(a.taskId)));
  },
);

server.registerTool(
  "update_project",
  {
    description: "Edit project fields: delivery date, description/brief, priority, status, price, etc.",
    inputSchema: {
      id: z.string(),
      estimatedDeliveryDate: dateSchema.nullable().optional(),
      description: z.string().nullable().optional(),
      priority: z.enum(RULES.priorities).optional(),
      status: z.enum(STATUSES).optional(),
      totalPrice: z.number().min(0).optional(),
      difficulty: z.enum(RULES.difficulties).optional(),
    },
  },
  async (a) => {
    const p = db.prepare("SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL").get(a.id);
    if (!p) return fail(`Project ${a.id} not found`);
    const ts = now();
    const price = a.totalPrice ?? p.total_price;
    tx(() => {
      db.prepare(
        "UPDATE projects SET estimated_delivery_date=?, short_description=?, priority=?, status=?, total_price=?, upfront_price=?, difficulty=?, updated_at=? WHERE id=?",
      ).run(
        a.estimatedDeliveryDate !== undefined ? a.estimatedDeliveryDate : p.estimated_delivery_date,
        a.description !== undefined ? a.description : p.short_description,
        a.priority ?? p.priority, a.status ?? p.status, price, Math.round(price * p.upfront_percent) / 100,
        a.difficulty ?? p.difficulty, ts, a.id,
      );
      if (a.status && a.status !== p.status) {
        db.prepare("INSERT INTO project_status_history (id,project_id,status,changed_at) VALUES (?,?,?,?)").run(uid(), a.id, a.status, ts);
        db.prepare("UPDATE projects SET completed_at = ? WHERE id = ?").run(a.status === "completed" ? ts : null, a.id);
      }
    });
    return text(fullProject(a.id));
  },
);

server.registerTool(
  "add_reference",
  {
    description: "Copy a local image (max 25 MB) into a project's references.",
    inputSchema: { projectId: z.string(), filePath: z.string().describe("Absolute local path") },
  },
  async ({ projectId, filePath }) => {
    if (!exists(projectId)) return fail(`Project ${projectId} not found`);
    const problem = checkImage(filePath);
    if (problem) return fail(problem);
    return text(attachReference(projectId, filePath));
  },
);

await server.connect(new StdioServerTransport());
