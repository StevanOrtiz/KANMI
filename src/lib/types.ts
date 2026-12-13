export type ProjectSize = "small" | "medium" | "large" | "xo";

export type ProjectStatus =
  | "waiting_payment"
  | "in_progress"
  | "in_revision"
  | "delivered"
  | "post_delivery_support"
  | "completed";

export type ProjectPriority = "low" | "medium" | "high";

export type ClientUpdateIntervalDays = 2 | 3 | 4 | 5;

export interface Project {
  id: string;
  name: string;
  client: string;
  mapType: string;
  visualStyle: string;
  size: ProjectSize;
  difficulty: string;
  status: ProjectStatus;
  priority: ProjectPriority;
  clientUpdateIntervalDays: ClientUpdateIntervalDays;
  totalPrice: number;
  upfrontPrice: number;
  estimatedDeliveryDate: string | null;
  shortDescription: string | null;
  clientContact: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  lastClientUpdateAt: string | null;
  nextClientUpdateDueAt: string | null;
}

export interface ProjectInput {
  name: string;
  client: string;
  mapType: string;
  visualStyle: string;
  size: ProjectSize;
  difficulty: string;
  status: ProjectStatus;
  priority: ProjectPriority;
  clientUpdateIntervalDays: ClientUpdateIntervalDays;
  totalPrice: number;
  estimatedDeliveryDate: string | null;
  shortDescription: string | null;
  clientContact: string | null;
}

export type ReferenceSource = "clipboard" | "upload";

export interface ProjectReference {
  id: string;
  projectId: string;
  filePath: string;
  fileType: string;
  addedAt: string;
  source: ReferenceSource;
}

export interface ProjectStatusHistoryEntry {
  id: string;
  projectId: string;
  status: ProjectStatus;
  changedAt: string;
}

export interface ChecklistItem {
  id: string;
  projectId: string;
  label: string;
  done: boolean;
  position: number;
  createdAt: string;
  completedAt: string | null;
  description: string | null;
  dueDate: string | null;
  estimateHours: number | null;
}

export type ReminderType =
  | "hourly_focus"
  | "client_update_due"
  | "client_update_overdue"
  | "client_update_sent"
  | "focus_session_complete";

export interface QuickCapture {
  id: string;
  text: string;
  createdAt: string;
  projectId: string | null;
  resolvedAt: string | null;
}

export interface ReminderLogEntry {
  id: string;
  projectId: string | null;
  type: ReminderType;
  triggeredAt: string;
  acknowledgedAt: string | null;
}

export interface MonthlyRevenue {
  month: string;
  amount: number;
}

export interface DistributionBucket {
  key: string;
  count: number;
}

export interface ProjectDistribution {
  byStatus: DistributionBucket[];
  bySize: DistributionBucket[];
  byDifficulty: DistributionBucket[];
}

export interface DeliveryTimeStats {
  avgEstimatedDays: number | null;
  avgActualDays: number | null;
  sampleSize: number;
}

export interface ClientRevenue {
  client: string;
  amount: number;
}

export interface DateRange {
  from: string | null;
  to: string | null;
}
