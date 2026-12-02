export type DepartmentId =
  | 'audio'
  | 'lighting'
  | 'video'
  | 'staging-rigging'
  | 'power-cable'
  | 'backline'
  | 'trucking';

export type PullStatus = 'to_pull' | 'pulling' | 'prepped' | 'loaded';

export type PullPriority = 'normal' | 'high' | 'urgent';

export type PullSource = 'manual' | 'keep_import' | 'rentman';

export interface PullItem {
  id: string;
  name: string;
  quantity: number;
  pulled: boolean;
  pulledBy?: string;
  pulledAt?: string;
  notes?: string;
}

export interface PullComment {
  id: string;
  pullSheetId: string;
  author: string;
  message: string;
  flagged: boolean;
  resolved: boolean;
  resolvedBy?: string;
  resolvedAt?: string;
  createdAt: string;
}

export type ActivityAction =
  | 'item_pulled'
  | 'item_unchecked'
  | 'status_changed'
  | 'pull_created'
  | 'pull_updated'
  | 'pull_split'
  | 'pull_deleted'
  | 'pull_archived'
  | 'comment_added'
  | 'flag_resolved';

export interface ActivityEntry {
  id: string;
  actor: string;
  action: ActivityAction;
  pullSheetId?: string;
  jobName: string;
  department: DepartmentId;
  itemName?: string;
  itemQuantity?: number;
  details?: string;
  createdAt: string;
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
  comments?: PullComment[];
  createdAt: string;
  updatedAt: string;
  loadedAt?: string | null;
  archived?: boolean;
  archivedAt?: string | null;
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

export interface GoogleDriveBackupSettings {
  enabled: boolean;
  webAppUrl: string;
  secret: string;
  folderId: string;
  inboxFolderId: string;
  inboxAutoImport: boolean;
  autoBackupHours: number;
  lastBackedUpAt?: string | null;
  lastBackupError?: string | null;
  lastInboxSyncAt?: string | null;
  lastInboxError?: string | null;
}

export interface DriveBackupFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  modifiedAt: string;
  url: string;
}

export interface BoardSettings {
  warehouseName: string;
  timeZone: string;
  tvPageIntervalSeconds: number;
  tvRotateIntervalSeconds: number;
  hideLoadedAfterHours: number;
  tvFontScale: 'normal' | 'large' | 'xlarge';
  tvTouchCheckoff: boolean;
  pinEnabled: boolean;
  rentman: Omit<RentmanSettings, 'apiToken'> & { hasToken: boolean };
  googleDrive: Omit<GoogleDriveBackupSettings, 'secret'> & { hasSecret: boolean };
}

export interface NetworkInfo {
  port: number;
  addresses: string[];
}
