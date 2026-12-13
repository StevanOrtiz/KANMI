import { invoke } from "@tauri-apps/api/core";
import { mockApi } from "@/lib/mockApi";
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

const tauriApi = {
  projects: {
    create: (input: ProjectInput) =>
      invoke<Project>("create_project", { input }),
    get: (id: string) => invoke<Project | null>("get_project", { id }),
    list: () => invoke<Project[]>("list_projects"),
    update: (id: string, input: ProjectInput) =>
      invoke<Project>("update_project", { id, input }),
    remove: (id: string) => invoke<void>("delete_project", { id }),
    setStatus: (id: string, status: ProjectStatus) =>
      invoke<Project>("set_project_status", { id, status }),
    markClientUpdateSent: (id: string) =>
      invoke<Project>("mark_client_update_sent", { id }),
  },
  references: {
    import: (projectId: string, sourcePath: string) =>
      invoke<ProjectReference>("import_project_reference", {
        projectId,
        sourcePath,
      }),
    addClipboardImage: (projectId: string, bytes: number[]) =>
      invoke<ProjectReference>("add_clipboard_image_reference", {
        projectId,
        bytes,
      }),
    list: (projectId: string) =>
      invoke<ProjectReference[]>("list_project_references", { projectId }),
    remove: (id: string) => invoke<void>("delete_project_reference", { id }),
  },
  history: {
    list: (projectId: string) =>
      invoke<ProjectStatusHistoryEntry[]>("list_project_status_history", {
        projectId,
      }),
  },
  checklist: {
    list: (projectId: string) =>
      invoke<ChecklistItem[]>("list_checklist_items", { projectId }),
    add: (projectId: string, label: string) =>
      invoke<ChecklistItem>("add_checklist_item", { projectId, label }),
    toggle: (id: string) => invoke<ChecklistItem>("toggle_checklist_item", { id }),
    remove: (id: string) => invoke<void>("delete_checklist_item", { id }),
  },
  reminders: {
    logTriggered: (projectId: string | null, kind: ReminderType) =>
      invoke<ReminderLogEntry>("log_reminder_triggered", {
        projectId,
        kind,
      }),
    acknowledge: (id: string) =>
      invoke<ReminderLogEntry>("acknowledge_reminder", { id }),
    acknowledgeActive: () => invoke<void>("acknowledge_active_reminder"),
    completeFocusSession: () => invoke<void>("complete_focus_session"),
    list: (limit?: number) =>
      invoke<ReminderLogEntry[]>("list_reminders_log", { limit }),
  },
  settings: {
    get: (key: string) => invoke<string | null>("get_setting", { key }),
    set: (key: string, value: string) =>
      invoke<void>("set_setting", { key, value }),
    getAll: () => invoke<Record<string, string>>("get_all_settings"),
  },
  analytics: {
    revenueByMonth: (from: string | null, to: string | null) =>
      invoke<MonthlyRevenue[]>("revenue_by_month", { from, to }),
    projectDistribution: (from: string | null, to: string | null) =>
      invoke<ProjectDistribution>("project_distribution", { from, to }),
    deliveryTimeStats: (from: string | null, to: string | null) =>
      invoke<DeliveryTimeStats>("delivery_time_stats", { from, to }),
    revenueByClient: (from: string | null, to: string | null) =>
      invoke<ClientRevenue[]>("revenue_by_client", { from, to }),
  },
  backup: {
    export: (destinationPath: string | null) =>
      invoke<string>("export_backup", { destinationPath }),
    import: (sourcePath: string) => invoke<void>("import_backup", { sourcePath }),
  },
  quickCapture: {
    add: (text: string) => invoke<QuickCapture>("add_quick_capture", { text }),
    list: (includeResolved?: boolean) =>
      invoke<QuickCapture[]>("list_quick_captures", { includeResolved }),
    classify: (id: string, projectId: string) =>
      invoke<QuickCapture>("classify_quick_capture", { id, projectId }),
    dismiss: (id: string) => invoke<QuickCapture>("dismiss_quick_capture", { id }),
  },
};

// Outside the real Tauri webview (e.g. previewing the UI in a plain browser)
// `__TAURI_INTERNALS__` is absent and every invoke() call would reject — fall
// back to the in-memory mock so the UI stays exercisable during development.
// The packaged app always runs inside Tauri and never touches this branch.
const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const api = isTauri ? tauriApi : mockApi;
