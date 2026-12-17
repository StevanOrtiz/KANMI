import { invoke, type InvokeArgs } from "@tauri-apps/api/core";
import { mockApi } from "@/lib/mockApi";
import { isTauri } from "@/lib/platform";
import { toast } from "@/stores/toastStore";
import type {
  Activity,
  Analytics,
  AppInfo,
  Background,
  Conversion,
  ConversionTarget,
  BackupPreview,
  ChecklistItem,
  ChecklistTemplate,
  Client,
  FolderEntry,
  Game,
  GameInput,
  GameItem,
  GameItemInput,
  ImageResult,
  ModelReport,
  MoneySummary,
  Payment,
  PaymentInput,
  Project,
  ProjectInput,
  ProjectReference,
  ProjectStatus,
  QuickCapture,
  RenameItem,
  RenameOutcome,
  ScanResult,
  SearchResult,
  StudioInfo,
  TimeEntry,
} from "@/lib/types";

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (typeof e === "object" && e !== null && "message" in e) {
    const { code, message } = e as { code?: string; message: string };
    return new ApiError(code ?? "unknown", message);
  }
  return new ApiError("unknown", String(e));
}

/** Every command goes through here so no failure is ever silent. */
async function call<T>(command: string, args?: InvokeArgs): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (e) {
    const error = toApiError(e);
    toast.error(error.message, {
      detail: `${command} (${error.code}): ${error.message}`,
      // Validation errors won't succeed on a blind retry.
      retry:
        error.code === "validation" || error.code === "not_found"
          ? undefined
          : () => void call<T>(command, args).catch(() => {}),
    });
    throw error;
  }
}

const tauriApi = {
  projects: {
    list: () => call<Project[]>("list_projects"),
    create: (input: ProjectInput, templateId: string | null = null) =>
      call<Project>("create_project", { input, templateId }),
    update: (id: string, input: ProjectInput) => call<Project>("update_project", { id, input }),
    remove: (id: string) => call<void>("delete_project", { id }),
    restore: (id: string) => call<void>("restore_project", { id }),
    purge: (id: string) => call<void>("purge_project", { id }),
    trash: () => call<Project[]>("list_trash"),
    setStatus: (id: string, status: ProjectStatus) =>
      call<Project>("set_project_status", { id, status }),
    markClientUpdateSent: (id: string) => call<Project>("mark_client_update_sent", { id }),
    duplicate: (id: string) => call<Project>("duplicate_project", { id }),
    activity: (id: string) => call<Activity[]>("project_activity", { id }),
    search: (query: string) => call<SearchResult[]>("search", { query }),
    setTags: (id: string, tags: string[]) => call<Project>("set_project_tags", { id, tags }),
  },
  references: {
    list: (projectId: string) => call<ProjectReference[]>("list_project_references", { projectId }),
    import: (projectId: string, sourcePath: string) =>
      call<ProjectReference>("import_project_reference", { projectId, sourcePath }),
    paste: (projectId: string, data: string) =>
      call<ProjectReference>("add_clipboard_image_reference", { projectId, data }),
    remove: (id: string) => call<void>("delete_project_reference", { id }),
  },
  checklist: {
    list: (projectId: string) => call<ChecklistItem[]>("list_checklist_items", { projectId }),
    add: (projectId: string, label: string, parentId: string | null = null) =>
      call<ChecklistItem>("add_checklist_item", { projectId, label, parentId }),
    toggle: (id: string) => call<ChecklistItem>("toggle_checklist_item", { id }),
    rename: (id: string, label: string) =>
      call<ChecklistItem>("rename_checklist_item", { id, label }),
    reorder: (projectId: string, ids: string[]) =>
      call<void>("reorder_checklist_items", { projectId, ids }),
    remove: (id: string) => call<void>("delete_checklist_item", { id }),
  },
  templates: {
    list: () => call<ChecklistTemplate[]>("list_templates"),
    save: (template: ChecklistTemplate) => call<void>("save_template", { template }),
    remove: (id: string) => call<void>("delete_template", { id }),
  },
  payments: {
    list: (projectId: string) => call<Payment[]>("list_payments", { projectId }),
    add: (input: PaymentInput) => call<void>("add_payment", { input }),
    remove: (id: string) => call<void>("delete_payment", { id }),
  },
  time: {
    list: (projectId: string) => call<TimeEntry[]>("list_time_entries", { projectId }),
    add: (projectId: string, stepId: string | null, seconds: number, startedAt: string) =>
      call<void>("add_time_entry", { projectId, stepId, seconds, startedAt }),
  },
  clients: {
    list: () => call<Client[]>("list_clients"),
    update: (id: string, contact: string, notes: string) =>
      call<void>("update_client", { id, contact, notes }),
  },
  tags: { list: () => call<string[]>("list_tags") },
  stats: {
    money: () => call<MoneySummary>("money_summary"),
    streak: () => call<number>("checkin_streak"),
    analytics: (from: string | null, to: string | null) =>
      call<Analytics>("analytics", { from, to }),
    exportCsv: (
      destinationPath: string,
      from: string | null,
      to: string | null,
      completedOnly: boolean,
    ) => call<void>("export_csv", { destinationPath, from, to, completedOnly }),
  },
  reminders: {
    acknowledgeActive: () => call<void>("acknowledge_active_reminder"),
    completeFocusSession: () => call<void>("complete_focus_session"),
  },
  settings: {
    set: (key: string, value: string) => call<void>("set_setting", { key, value }),
    getAll: () => call<Record<string, string>>("get_all_settings"),
  },
  app: {
    info: () => call<AppInfo>("app_info"),
    setAutostart: (enabled: boolean) => call<void>("set_autostart", { enabled }),
    setShortcut: (shortcut: string) => call<void>("set_shortcut", { shortcut }),
    openLogs: () => call<void>("open_logs_folder"),
    // Bypasses `call`: a failing error logger must not raise more errors.
    logError: (message: string) => invoke<void>("log_error", { message }).catch(() => {}),
    checkUpdate: () => call<string | null>("check_update"),
    installUpdate: () => call<void>("install_update"),
  },
  converter: {
    targets: (extension: string) => call<ConversionTarget[]>("converter_targets", { extension }),
    convert: (job: string, inputPath: string, to: string) =>
      call<Conversion>("convert_file", { job, inputPath, to }),
    list: () => call<Conversion[]>("list_conversions"),
    save: (id: string, targetPath: string) => call<void>("save_conversion", { id, targetPath }),
    remove: (id: string) => call<void>("delete_conversion", { id }),
    clear: () => call<void>("clear_conversions"),
  },
  backgrounds: {
    list: () => call<Background[]>("list_backgrounds"),
    add: (sourcePath: string) => call<Background>("add_background", { sourcePath }),
    remove: (name: string) => call<void>("delete_background", { name }),
    openFolder: () => call<void>("open_backgrounds_folder"),
  },
  backup: {
    export: (destinationPath: string) => call<string>("export_backup", { destinationPath }),
    preview: (sourcePath: string) => call<BackupPreview>("preview_backup", { sourcePath }),
    import: (sourcePath: string) => call<void>("import_backup", { sourcePath }),
  },
  games: {
    list: () => call<Game[]>("list_games"),
    save: (input: GameInput) => call<Game>("save_game", { input }),
    remove: (id: string) => call<void>("delete_game", { id }),
    items: (gameId: string) => call<GameItem[]>("list_game_items", { gameId }),
    saveItem: (input: GameItemInput) => call<GameItem>("save_game_item", { input }),
    removeItem: (id: string) => call<void>("delete_game_item", { id }),
    lastScan: (gameId: string) => call<ScanResult | null>("last_scan", { gameId }),
  },
  assets: {
    inspect: (path: string) => call<ModelReport>("inspect_model", { path }),
    inspectFolder: (dir: string) => call<FolderEntry[]>("inspect_folder", { dir }),
    exportForRoblox: (input: string, output: string) =>
      call<ModelReport>("export_for_roblox", { input, output }),
    prepareImages: (files: string[], preset: string, outDir: string) =>
      call<ImageResult[]>("prepare_images", { files, preset, outDir }),
    renameFiles: (items: RenameItem[]) => call<RenameOutcome[]>("rename_files", { items }),
  },
  studio: {
    list: () => call<StudioInfo[]>("studio_list"),
    scan: (gameId: string) => call<ScanResult>("studio_scan", { gameId }),
  },
  quickCapture: {
    add: (text: string) => call<QuickCapture>("add_quick_capture", { text }),
    list: () => call<QuickCapture[]>("list_quick_captures"),
    classify: (id: string, projectId: string, asStep: boolean) =>
      call<QuickCapture>("classify_quick_capture", { id, projectId, asStep }),
    setDismissed: (id: string, dismissed: boolean) =>
      call<void>("set_quick_capture_dismissed", { id, dismissed }),
  },
};

export type Api = typeof tauriApi;

export const api: Api = isTauri ? tauriApi : mockApi;
