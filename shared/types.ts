export type DepartmentId =
  | 'audio'
  | 'lighting'
  | 'video'
  | 'staging-rigging'
  | 'power-cable'
  | 'trucking';

export type PullStatus = 'to_pull' | 'pulling' | 'prepped' | 'loaded';

export type PullPriority = 'normal' | 'high' | 'urgent';

export type PullSource = 'manual' | 'keep_import' | 'rentman';

export interface PullItem {
  id: string;
  name: string;
  quantity: number;
  pulled: boolean;
  notes?: string;
}

export interface PullSheet {
  id: string;
  jobName: string;
  jobNumber: string;
  clientName?: string;
  department: DepartmentId;
  status: PullStatus;
  priority: PullPriority;
  loadOutAt: string; // ISO string
  dockBay?: string;
  assignedTo?: string;
  notes?: string;
  source: PullSource;
  externalId?: string; // Rentman project/group ID for idempotent sync
  items: PullItem[];
  createdAt: string;
  updatedAt: string;
  loadedAt?: string | null;
}

export interface CreatePullSheetInput {
  jobName: string;
  jobNumber?: string;
  clientName?: string;
  department: DepartmentId;
  status?: PullStatus;
  priority?: PullPriority;
  loadOutAt: string;
  dockBay?: string;
  assignedTo?: string;
  notes?: string;
  source?: PullSource;
  externalId?: string;
  items: Array<{
    id?: string;
    name: string;
    quantity: number;
    pulled?: boolean;
    notes?: string;
  }>;
}

export interface UpdatePullSheetInput extends Partial<CreatePullSheetInput> {}

export interface RentmanSettings {
  enabled: boolean;
  apiToken: string;
  hasToken?: boolean;
  lastSyncedAt?: string | null;
  lastSyncError?: string | null;
  autoSyncMinutes: number;
  departmentKeywords: Record<DepartmentId, string[]>;
}

export interface BoardSettings {
  warehouseName: string;
  timeZone: string;
  tvPageIntervalSeconds: number;
  tvRotateIntervalSeconds: number;
  hideLoadedAfterHours: number;
  tvFontScale: 'normal' | 'large' | 'xlarge';
  tvTouchCheckoff: boolean;
  rentman: Omit<RentmanSettings, 'apiToken'> & { hasToken: boolean };
}

export interface NetworkInfo {
  port: number;
  addresses: string[];
}
