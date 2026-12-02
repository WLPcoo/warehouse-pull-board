import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { DEPARTMENTS } from '../shared/departments.ts';
import type {
  ActivityAction,
  ActivityEntry,
  BoardSettings,
  CreatePullSheetInput,
  DepartmentId,
  GoogleDriveBackupSettings,
  PullComment,
  PullItem,
  PullPriority,
  PullSheet,
  PullSource,
  PullStatus,
  RentmanSettings,
  UpdatePullSheetInput,
} from '../shared/types.ts';

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'pullboard.db');

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS pull_sheets (
    id TEXT PRIMARY KEY,
    job_name TEXT NOT NULL,
    job_number TEXT NOT NULL DEFAULT '',
    client_name TEXT DEFAULT '',
    department TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'to_pull',
    priority TEXT NOT NULL DEFAULT 'normal',
    load_out_at TEXT NOT NULL,
    dock_bay TEXT DEFAULT '',
    assigned_to TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    source TEXT NOT NULL DEFAULT 'manual',
    external_id TEXT DEFAULT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    loaded_at TEXT DEFAULT NULL
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_pull_sheets_external
    ON pull_sheets(source, external_id)
    WHERE external_id IS NOT NULL;

  CREATE TABLE IF NOT EXISTS pull_items (
    id TEXT PRIMARY KEY,
    pull_sheet_id TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    name TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    pulled INTEGER NOT NULL DEFAULT 0,
    pulled_by TEXT DEFAULT '',
    pulled_at TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    FOREIGN KEY (pull_sheet_id) REFERENCES pull_sheets(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS activity_log (
    id TEXT PRIMARY KEY,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    pull_sheet_id TEXT DEFAULT '',
    job_name TEXT NOT NULL DEFAULT '',
    department TEXT NOT NULL DEFAULT 'audio',
    item_name TEXT DEFAULT '',
    item_quantity INTEGER DEFAULT NULL,
    details TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_activity_created_at
    ON activity_log(created_at DESC);

  CREATE TABLE IF NOT EXISTS pull_comments (
    id TEXT PRIMARY KEY,
    pull_sheet_id TEXT NOT NULL,
    author TEXT NOT NULL,
    message TEXT NOT NULL,
    flagged INTEGER NOT NULL DEFAULT 0,
    resolved INTEGER NOT NULL DEFAULT 0,
    resolved_by TEXT DEFAULT '',
    resolved_at TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (pull_sheet_id) REFERENCES pull_sheets(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_pull_comments_sheet
    ON pull_comments(pull_sheet_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL
  );
`);

// Safe online schema migration for existing SQLite databases (preserves all live Railway /data rows)
{
  const cols = db.prepare('PRAGMA table_info(pull_items)').all() as Array<{ name: string }>;
  const colNames = new Set(cols.map((c) => c.name));
  if (!colNames.has('pulled_by')) {
    db.exec("ALTER TABLE pull_items ADD COLUMN pulled_by TEXT DEFAULT ''");
  }
  if (!colNames.has('pulled_at')) {
    db.exec("ALTER TABLE pull_items ADD COLUMN pulled_at TEXT DEFAULT ''");
  }

  const sheetCols = db.prepare('PRAGMA table_info(pull_sheets)').all() as Array<{ name: string }>;
  const sheetColNames = new Set(sheetCols.map((c) => c.name));
  if (!sheetColNames.has('archived')) {
    db.exec('ALTER TABLE pull_sheets ADD COLUMN archived INTEGER NOT NULL DEFAULT 0');
  }
  if (!sheetColNames.has('archived_at')) {
    db.exec('ALTER TABLE pull_sheets ADD COLUMN archived_at TEXT DEFAULT NULL');
  }
}

export interface StoredSettings {
  warehouseName: string;
  timeZone: string;
  tvPageIntervalSeconds: number;
  tvRotateIntervalSeconds: number;
  hideLoadedAfterHours: number;
  tvFontScale: 'normal' | 'large' | 'xlarge';
  tvTouchCheckoff: boolean;
  shopPin: string;
  rentman: RentmanSettings;
  googleDrive: GoogleDriveBackupSettings;
}

const DEFAULT_KEYWORDS = Object.fromEntries(
  DEPARTMENTS.map((d) => [d.id, d.defaultKeywords])
) as Record<DepartmentId, string[]>;

const DEFAULT_SETTINGS: StoredSettings = {
  warehouseName: 'MAIN WAREHOUSE',
  timeZone: process.env.TZ || 'America/New_York',
  tvPageIntervalSeconds: 18,
  tvRotateIntervalSeconds: 20,
  hideLoadedAfterHours: 12,
  tvFontScale: 'normal',
  tvTouchCheckoff: false,
  shopPin: '',
  rentman: {
    enabled: false,
    apiToken: process.env.RENTMAN_API_TOKEN || '',
    lastSyncedAt: null,
    lastSyncError: null,
    autoSyncMinutes: 5,
    departmentKeywords: DEFAULT_KEYWORDS,
  },
  googleDrive: {
    enabled: Boolean(process.env.GOOGLE_DRIVE_WEBHOOK_URL),
    webAppUrl: process.env.GOOGLE_DRIVE_WEBHOOK_URL || '',
    secret: process.env.GOOGLE_DRIVE_WEBHOOK_SECRET || '',
    folderId: process.env.GOOGLE_DRIVE_FOLDER_ID || '17JaIoirbX-_RJ2xhedkXfpn4axAF5H6s',
    inboxFolderId:
      process.env.GOOGLE_DRIVE_INBOX_FOLDER_ID || '1g0ZJ4fUlM62zf03KB3Q_c0w7ZLxOL5km',
    inboxAutoImport: true,
    autoBackupHours: 24,
    lastBackedUpAt: null,
    lastBackupError: null,
    lastInboxSyncAt: null,
    lastInboxError: null,
  },
};

export function getStoredSettings(): StoredSettings {
  const row = db
    .prepare('SELECT value_json FROM app_settings WHERE key = ?')
    .get('board_settings') as { value_json: string } | undefined;

  if (!row) {
    saveStoredSettings(DEFAULT_SETTINGS);
    return structuredClone(DEFAULT_SETTINGS);
  }

  try {
    const parsed = JSON.parse(row.value_json) as Partial<StoredSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      rentman: {
        ...DEFAULT_SETTINGS.rentman,
        ...(parsed.rentman || {}),
        departmentKeywords: {
          ...DEFAULT_KEYWORDS,
          ...(parsed.rentman?.departmentKeywords || {}),
        },
      },
      googleDrive: {
        ...DEFAULT_SETTINGS.googleDrive,
        ...(parsed.googleDrive || {}),
      },
    };
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function getEffectiveShopPin(): string {
  const stored = getStoredSettings();
  return (stored.shopPin || process.env.SHOP_PIN || '').trim();
}

export function getPublicSettings(): BoardSettings {
  const stored = getStoredSettings();
  const effectiveToken = stored.rentman.apiToken || process.env.RENTMAN_API_TOKEN || '';
  const effectiveDriveSecret =
    stored.googleDrive.secret || process.env.GOOGLE_DRIVE_WEBHOOK_SECRET || '';
  const effectiveDriveUrl =
    stored.googleDrive.webAppUrl || process.env.GOOGLE_DRIVE_WEBHOOK_URL || '';
  const { apiToken: _hidden, ...rentmanPublic } = stored.rentman;
  const { secret: _hiddenSecret, ...drivePublic } = stored.googleDrive;
  return {
    warehouseName: stored.warehouseName,
    timeZone: stored.timeZone || 'America/New_York',
    tvPageIntervalSeconds: stored.tvPageIntervalSeconds,
    tvRotateIntervalSeconds: stored.tvRotateIntervalSeconds,
    hideLoadedAfterHours: stored.hideLoadedAfterHours,
    tvFontScale: stored.tvFontScale,
    tvTouchCheckoff: stored.tvTouchCheckoff,
    pinEnabled: Boolean(getEffectiveShopPin()),
    rentman: {
      ...rentmanPublic,
      hasToken: Boolean(effectiveToken),
    },
    googleDrive: {
      ...drivePublic,
      webAppUrl: effectiveDriveUrl,
      hasSecret: Boolean(effectiveDriveSecret),
    },
  };
}

export function saveStoredSettings(next: StoredSettings): StoredSettings {
  db.prepare(
    `INSERT INTO app_settings (key, value_json) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`
  ).run('board_settings', JSON.stringify(next));
  return next;
}

export function updateSettings(
  patch: Partial<Omit<StoredSettings, 'rentman' | 'googleDrive'>> & {
    rentman?: Partial<RentmanSettings>;
    googleDrive?: Partial<GoogleDriveBackupSettings>;
  }
): BoardSettings {
  const current = getStoredSettings();
  const merged: StoredSettings = {
    ...current,
    ...patch,
    shopPin:
      patch.shopPin !== undefined ? String(patch.shopPin).trim() : current.shopPin,
    rentman: {
      ...current.rentman,
      ...(patch.rentman || {}),
      // Only overwrite apiToken if explicitly supplied as non-undefined
      apiToken:
        patch.rentman && patch.rentman.apiToken !== undefined
          ? patch.rentman.apiToken
          : current.rentman.apiToken,
      departmentKeywords: {
        ...current.rentman.departmentKeywords,
        ...(patch.rentman?.departmentKeywords || {}),
      },
    },
    googleDrive: {
      ...current.googleDrive,
      ...(patch.googleDrive || {}),
      secret:
        patch.googleDrive && patch.googleDrive.secret !== undefined
          ? patch.googleDrive.secret
          : current.googleDrive.secret,
    },
  };
  saveStoredSettings(merged);
  return getPublicSettings();
}

interface PullRow {
  id: string;
  job_name: string;
  job_number: string;
  client_name: string;
  department: DepartmentId;
  status: PullStatus;
  priority: PullPriority;
  load_out_at: string;
  dock_bay: string;
  assigned_to: string;
  notes: string;
  source: PullSource;
  external_id: string | null;
  created_at: string;
  updated_at: string;
  loaded_at: string | null;
  archived?: number;
  archived_at?: string | null;
}

interface ItemRow {
  id: string;
  pull_sheet_id: string;
  sort_order: number;
  name: string;
  quantity: number;
  pulled: number;
  pulled_by: string;
  pulled_at: string;
  notes: string;
}

interface CommentRow {
  id: string;
  pull_sheet_id: string;
  author: string;
  message: string;
  flagged: number;
  resolved: number;
  resolved_by: string;
  resolved_at: string;
  created_at: string;
}

function hydratePulls(rows: PullRow[]): PullSheet[] {
  if (rows.length === 0) return [];
  const itemRows = db
    .prepare('SELECT * FROM pull_items ORDER BY sort_order ASC')
    .all() as unknown as ItemRow[];

  const commentRows = db
    .prepare('SELECT * FROM pull_comments ORDER BY created_at DESC')
    .all() as unknown as CommentRow[];

  const itemsBySheet = new Map<string, PullItem[]>();
  for (const r of itemRows) {
    const list = itemsBySheet.get(r.pull_sheet_id) || [];
    list.push({
      id: r.id,
      name: r.name,
      quantity: r.quantity,
      pulled: Boolean(r.pulled),
      pulledBy: r.pulled_by || undefined,
      pulledAt: r.pulled_at || undefined,
      notes: r.notes || undefined,
    });
    itemsBySheet.set(r.pull_sheet_id, list);
  }

  const commentsBySheet = new Map<string, PullComment[]>();
  for (const c of commentRows) {
    const list = commentsBySheet.get(c.pull_sheet_id) || [];
    list.push({
      id: c.id,
      pullSheetId: c.pull_sheet_id,
      author: c.author,
      message: c.message,
      flagged: Boolean(c.flagged),
      resolved: Boolean(c.resolved),
      resolvedBy: c.resolved_by || undefined,
      resolvedAt: c.resolved_at || undefined,
      createdAt: c.created_at,
    });
    commentsBySheet.set(c.pull_sheet_id, list);
  }

  return rows.map((row) => ({
    id: row.id,
    jobName: row.job_name,
    jobNumber: row.job_number,
    clientName: row.client_name || undefined,
    department: row.department,
    status: row.status,
    priority: row.priority,
    loadOutAt: row.load_out_at,
    dockBay: row.dock_bay || undefined,
    assignedTo: row.assigned_to || undefined,
    notes: row.notes || undefined,
    source: row.source,
    externalId: row.external_id || undefined,
    items: itemsBySheet.get(row.id) || [],
    comments: commentsBySheet.get(row.id) || [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    loadedAt: row.loaded_at,
    archived: Boolean(row.archived),
    archivedAt: row.archived_at ?? null,
  }));
}

export function listPullSheets(includeArchived = false): PullSheet[] {
  const sql = includeArchived
    ? 'SELECT * FROM pull_sheets ORDER BY archived ASC, load_out_at DESC, created_at DESC'
    : 'SELECT * FROM pull_sheets WHERE archived = 0 ORDER BY load_out_at ASC, created_at ASC';
  const rows = db.prepare(sql).all() as unknown as PullRow[];
  return hydratePulls(rows);
}

export function setPullSheetArchived(
  id: string,
  archived: boolean,
  actor?: string
): PullSheet | null {
  const existing = getPullSheet(id);
  if (!existing) return null;
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE pull_sheets SET archived = ?, archived_at = ?, updated_at = ? WHERE id = ?'
  ).run(archived ? 1 : 0, archived ? now : null, now, id);

  if (archived) {
    recordActivity({
      actor: (actor || 'Manager').trim(),
      action: 'pull_archived',
      pullSheetId: existing.id,
      jobName: existing.jobName,
      department: existing.department,
      details: 'Archived to permanent pull records',
    });
  }
  return getPullSheet(id);
}

export function getDataDir(): string {
  return DATA_DIR;
}

export function exportFullBackupPayload() {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    pulls: listPullSheets(true),
    activity: listActivity(2000),
    settings: getStoredSettings(),
  };
}

export function restoreFromBackupPayload(payload: {
  pulls?: PullSheet[];
  activity?: ActivityEntry[];
}): { pullsRestored: number; activityRestored: number } {
  const pulls = Array.isArray(payload.pulls) ? payload.pulls : [];
  const activity = Array.isArray(payload.activity) ? payload.activity : [];

  const insertSheet = db.prepare(
    `INSERT OR REPLACE INTO pull_sheets (
      id, job_name, job_number, client_name, department, status, priority,
      load_out_at, dock_bay, assigned_to, notes, source, external_id,
      created_at, updated_at, loaded_at, archived, archived_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const delItems = db.prepare('DELETE FROM pull_items WHERE pull_sheet_id = ?');
  const insertItem = db.prepare(
    `INSERT OR REPLACE INTO pull_items (
      id, pull_sheet_id, sort_order, name, quantity, pulled, pulled_by, pulled_at, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const delComments = db.prepare('DELETE FROM pull_comments WHERE pull_sheet_id = ?');
  const insertComment = db.prepare(
    `INSERT OR REPLACE INTO pull_comments (
      id, pull_sheet_id, author, message, flagged, resolved, resolved_by, resolved_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  let pullsRestored = 0;
  for (const p of pulls) {
    if (!p?.id || !p?.jobName || !p?.department) continue;
    insertSheet.run(
      p.id,
      p.jobName,
      p.jobNumber || '',
      p.clientName || '',
      p.department,
      p.status || 'to_pull',
      p.priority || 'normal',
      p.loadOutAt || new Date().toISOString(),
      p.dockBay || '',
      p.assignedTo || '',
      p.notes || '',
      p.source || 'manual',
      p.externalId || null,
      p.createdAt || new Date().toISOString(),
      p.updatedAt || new Date().toISOString(),
      p.loadedAt ?? null,
      p.archived ? 1 : 0,
      p.archivedAt ?? null
    );
    delItems.run(p.id);
    (p.items || []).forEach((item, idx) => {
      insertItem.run(
        item.id || crypto.randomUUID(),
        p.id,
        idx,
        item.name,
        Math.max(1, Math.round(item.quantity || 1)),
        item.pulled ? 1 : 0,
        item.pulledBy || '',
        item.pulledAt || '',
        item.notes || ''
      );
    });
    delComments.run(p.id);
    (p.comments || []).forEach((c) => {
      insertComment.run(
        c.id || crypto.randomUUID(),
        p.id,
        c.author || 'Warehouse Crew',
        c.message || '',
        c.flagged ? 1 : 0,
        c.resolved ? 1 : 0,
        c.resolvedBy || '',
        c.resolvedAt || '',
        c.createdAt || new Date().toISOString()
      );
    });
    pullsRestored += 1;
  }

  const insertAct = db.prepare(
    `INSERT OR IGNORE INTO activity_log (
      id, actor, action, pull_sheet_id, job_name, department,
      item_name, item_quantity, details, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  let activityRestored = 0;
  for (const a of activity) {
    if (!a?.id || !a?.actor || !a?.action) continue;
    insertAct.run(
      a.id,
      a.actor,
      a.action,
      a.pullSheetId || '',
      a.jobName || '',
      a.department || 'audio',
      a.itemName || '',
      a.itemQuantity ?? null,
      a.details || '',
      a.createdAt || new Date().toISOString()
    );
    activityRestored += 1;
  }

  return { pullsRestored, activityRestored };
}

export function getPullSheet(id: string): PullSheet | null {
  const row = db
    .prepare('SELECT * FROM pull_sheets WHERE id = ?')
    .get(id) as unknown as PullRow | undefined;
  if (!row) return null;
  return hydratePulls([row])[0] || null;
}

export function createPullSheet(input: CreatePullSheetInput): PullSheet {
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const status: PullStatus = input.status || 'to_pull';
  const loadedAt = status === 'loaded' ? now : null;

  db.prepare(
    `INSERT INTO pull_sheets (
      id, job_name, job_number, client_name, department, status, priority,
      load_out_at, dock_bay, assigned_to, notes, source, external_id,
      created_at, updated_at, loaded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.jobName.trim(),
    (input.jobNumber || '').trim(),
    (input.clientName || '').trim(),
    input.department,
    status,
    input.priority || 'normal',
    input.loadOutAt,
    (input.dockBay || '').trim(),
    (input.assignedTo || '').trim(),
    (input.notes || '').trim(),
    input.source || 'manual',
    input.externalId || null,
    now,
    now,
    loadedAt
  );

  const insertItem = db.prepare(
    `INSERT INTO pull_items (id, pull_sheet_id, sort_order, name, quantity, pulled, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  input.items.forEach((item, idx) => {
    insertItem.run(
      item.id || crypto.randomUUID(),
      id,
      idx,
      item.name.trim(),
      Math.max(1, Math.round(item.quantity || 1)),
      item.pulled ? 1 : 0,
      (item.notes || '').trim()
    );
  });

  return getPullSheet(id)!;
}

export function updatePullSheet(id: string, patch: UpdatePullSheetInput): PullSheet | null {
  const existing = getPullSheet(id);
  if (!existing) return null;

  const now = new Date().toISOString();
  const nextStatus = patch.status ?? existing.status;
  let loadedAt = existing.loadedAt ?? null;
  if (nextStatus === 'loaded' && existing.status !== 'loaded') {
    loadedAt = now;
  } else if (nextStatus !== 'loaded') {
    loadedAt = null;
  }

  db.prepare(
    `UPDATE pull_sheets SET
      job_name = ?,
      job_number = ?,
      client_name = ?,
      department = ?,
      status = ?,
      priority = ?,
      load_out_at = ?,
      dock_bay = ?,
      assigned_to = ?,
      notes = ?,
      source = ?,
      updated_at = ?,
      loaded_at = ?
     WHERE id = ?`
  ).run(
    (patch.jobName ?? existing.jobName).trim(),
    (patch.jobNumber ?? existing.jobNumber).trim(),
    (patch.clientName ?? existing.clientName ?? '').trim(),
    patch.department ?? existing.department,
    nextStatus,
    patch.priority ?? existing.priority,
    patch.loadOutAt ?? existing.loadOutAt,
    (patch.dockBay ?? existing.dockBay ?? '').trim(),
    (patch.assignedTo ?? existing.assignedTo ?? '').trim(),
    (patch.notes ?? existing.notes ?? '').trim(),
    patch.source ?? existing.source,
    now,
    loadedAt,
    id
  );

  if (patch.items) {
    const prevById = new Map(existing.items.map((i) => [i.id, i]));
    db.prepare('DELETE FROM pull_items WHERE pull_sheet_id = ?').run(id);
    const insertItem = db.prepare(
      `INSERT INTO pull_items (id, pull_sheet_id, sort_order, name, quantity, pulled, pulled_by, pulled_at, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    patch.items.forEach((item, idx) => {
      const prev = item.id ? prevById.get(item.id) : undefined;
      const isPulled = Boolean(item.pulled);
      insertItem.run(
        item.id || crypto.randomUUID(),
        id,
        idx,
        item.name.trim(),
        Math.max(1, Math.round(item.quantity || 1)),
        isPulled ? 1 : 0,
        isPulled ? prev?.pulledBy || '' : '',
        isPulled ? prev?.pulledAt || '' : '',
        (item.notes || '').trim()
      );
    });
  }

  return getPullSheet(id);
}

export function upsertExternalPullSheet(input: CreatePullSheetInput): PullSheet {
  if (!input.externalId || !input.source) {
    return createPullSheet(input);
  }
  const existing = db
    .prepare('SELECT id FROM pull_sheets WHERE source = ? AND external_id = ?')
    .get(input.source, input.externalId) as { id: string } | undefined;

  if (!existing) {
    return createPullSheet(input);
  }

  const current = getPullSheet(existing.id)!;
  // Preserve local pulled checkboxes by item name when syncing from Rentman
  const pulledByName = new Map(
    current.items.map((item) => [item.name.toLowerCase(), item.pulled])
  );
  const mergedItems = input.items.map((item) => ({
    ...item,
    pulled: item.pulled ?? pulledByName.get(item.name.toLowerCase()) ?? false,
  }));

  return updatePullSheet(existing.id, {
    ...input,
    items: mergedItems,
  })!;
}

export function recordActivity(entry: {
  actor: string;
  action: ActivityAction;
  pullSheetId?: string;
  jobName: string;
  department: DepartmentId;
  itemName?: string;
  itemQuantity?: number;
  details?: string;
}): ActivityEntry {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const cleanActor = (entry.actor || 'Warehouse Crew').trim().slice(0, 60);

  db.prepare(
    `INSERT INTO activity_log (
      id, actor, action, pull_sheet_id, job_name, department,
      item_name, item_quantity, details, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    cleanActor,
    entry.action,
    entry.pullSheetId || '',
    entry.jobName,
    entry.department,
    entry.itemName || '',
    entry.itemQuantity ?? null,
    entry.details || '',
    createdAt
  );

  return {
    id,
    actor: cleanActor,
    action: entry.action,
    pullSheetId: entry.pullSheetId,
    jobName: entry.jobName,
    department: entry.department,
    itemName: entry.itemName,
    itemQuantity: entry.itemQuantity,
    details: entry.details,
    createdAt,
  };
}

interface ActivityRow {
  id: string;
  actor: string;
  action: ActivityAction;
  pull_sheet_id: string;
  job_name: string;
  department: DepartmentId;
  item_name: string;
  item_quantity: number | null;
  details: string;
  created_at: string;
}

export function listActivity(limit = 150): ActivityEntry[] {
  const rows = db
    .prepare('SELECT * FROM activity_log ORDER BY created_at DESC LIMIT ?')
    .all(Math.min(500, Math.max(1, limit))) as unknown as ActivityRow[];

  return rows.map((r) => ({
    id: r.id,
    actor: r.actor,
    action: r.action,
    pullSheetId: r.pull_sheet_id || undefined,
    jobName: r.job_name,
    department: r.department,
    itemName: r.item_name || undefined,
    itemQuantity: r.item_quantity ?? undefined,
    details: r.details || undefined,
    createdAt: r.created_at,
  }));
}

export function listKnownCrewNames(): string[] {
  const names = new Set<string>();
  const actRows = db
    .prepare('SELECT DISTINCT actor FROM activity_log ORDER BY created_at DESC LIMIT 30')
    .all() as Array<{ actor: string }>;
  for (const r of actRows) {
    if (r.actor && r.actor !== 'Warehouse Crew') names.add(r.actor);
  }
  const sheetRows = db
    .prepare("SELECT DISTINCT assigned_to FROM pull_sheets WHERE assigned_to != '' LIMIT 30")
    .all() as Array<{ assigned_to: string }>;
  for (const r of sheetRows) {
    if (r.assigned_to) names.add(r.assigned_to);
  }
  return Array.from(names).slice(0, 20);
}

export function clearActivityLog(): void {
  db.prepare('DELETE FROM activity_log').run();
}

export function addPullComment(
  sheetId: string,
  author: string,
  message: string,
  flagged: boolean
): PullSheet | null {
  const sheet = getPullSheet(sheetId);
  if (!sheet) return null;

  const cleanMsg = message.trim();
  if (!cleanMsg) return sheet;

  const cleanAuthor = (author || 'Warehouse Crew').trim().slice(0, 60);
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  db.prepare(
    `INSERT INTO pull_comments (
      id, pull_sheet_id, author, message, flagged, resolved, resolved_by, resolved_at, created_at
    ) VALUES (?, ?, ?, ?, ?, 0, '', '', ?)`
  ).run(id, sheetId, cleanAuthor, cleanMsg, flagged ? 1 : 0, now);

  db.prepare('UPDATE pull_sheets SET updated_at = ? WHERE id = ?').run(now, sheetId);

  recordActivity({
    actor: cleanAuthor,
    action: 'comment_added',
    pullSheetId: sheet.id,
    jobName: sheet.jobName,
    department: sheet.department,
    details: `${flagged ? '[FLAGGED MANAGER] ' : ''}${cleanMsg}`,
  });

  return getPullSheet(sheetId);
}

export function resolvePullComment(
  sheetId: string,
  commentId: string,
  resolvedBy: string,
  resolved = true
): PullSheet | null {
  const sheet = getPullSheet(sheetId);
  if (!sheet) return null;

  const comment = (sheet.comments || []).find((c) => c.id === commentId);
  if (!comment) return null;

  const now = new Date().toISOString();
  const cleanResolver = (resolvedBy || 'Manager').trim().slice(0, 60);

  db.prepare(
    'UPDATE pull_comments SET resolved = ?, resolved_by = ?, resolved_at = ? WHERE id = ? AND pull_sheet_id = ?'
  ).run(resolved ? 1 : 0, resolved ? cleanResolver : '', resolved ? now : '', commentId, sheetId);

  db.prepare('UPDATE pull_sheets SET updated_at = ? WHERE id = ?').run(now, sheetId);

  if (resolved) {
    recordActivity({
      actor: cleanResolver,
      action: 'flag_resolved',
      pullSheetId: sheet.id,
      jobName: sheet.jobName,
      department: sheet.department,
      details: `Resolved flag from ${comment.author}: "${comment.message}"`,
    });
  }

  return getPullSheet(sheetId);
}

export function deletePullComment(sheetId: string, commentId: string): PullSheet | null {
  const sheet = getPullSheet(sheetId);
  if (!sheet) return null;
  db.prepare('DELETE FROM pull_comments WHERE id = ? AND pull_sheet_id = ?').run(commentId, sheetId);
  db.prepare('UPDATE pull_sheets SET updated_at = ? WHERE id = ?').run(
    new Date().toISOString(),
    sheetId
  );
  return getPullSheet(sheetId);
}

export function togglePullItem(
  sheetId: string,
  itemId: string,
  forcedState?: boolean,
  actor?: string
): PullSheet | null {
  const sheet = getPullSheet(sheetId);
  if (!sheet) return null;

  const target = sheet.items.find((i) => i.id === itemId);
  if (!target) return null;

  const nextPulled = forcedState !== undefined ? forcedState : !target.pulled;
  const now = new Date().toISOString();
  const cleanActor = (actor || '').trim();

  db.prepare(
    'UPDATE pull_items SET pulled = ?, pulled_by = ?, pulled_at = ? WHERE id = ? AND pull_sheet_id = ?'
  ).run(
    nextPulled ? 1 : 0,
    nextPulled ? cleanActor : '',
    nextPulled ? now : '',
    itemId,
    sheetId
  );

  // Auto-advance from to_pull -> pulling when the first item is checked
  let nextStatus = sheet.status;
  if (nextPulled && sheet.status === 'to_pull') {
    nextStatus = 'pulling';
  }

  // If no lead tech is assigned yet, tag the first crew member who starts pulling
  const nextAssignedTo =
    nextPulled && !sheet.assignedTo && cleanActor ? cleanActor : sheet.assignedTo || '';

  db.prepare(
    'UPDATE pull_sheets SET status = ?, assigned_to = ?, updated_at = ? WHERE id = ?'
  ).run(nextStatus, nextAssignedTo, now, sheetId);

  recordActivity({
    actor: cleanActor || 'Warehouse Crew',
    action: nextPulled ? 'item_pulled' : 'item_unchecked',
    pullSheetId: sheet.id,
    jobName: sheet.jobName,
    department: sheet.department,
    itemName: target.name,
    itemQuantity: target.quantity,
  });

  return getPullSheet(sheetId);
}

export function deletePullSheet(id: string): boolean {
  const res = db.prepare('DELETE FROM pull_sheets WHERE id = ?').run(id);
  return res.changes > 0;
}

export function clearAllPullSheets(): void {
  db.prepare('DELETE FROM pull_sheets').run();
}

export function seedDemoDataIfEmpty(): boolean {
  const countRow = db
    .prepare('SELECT COUNT(*) as cnt FROM pull_sheets')
    .get() as { cnt: number };

  const seededFlag = db
    .prepare('SELECT value_json FROM app_settings WHERE key = ?')
    .get('demo_seeded') as { value_json: string } | undefined;

  if (countRow.cnt > 0 || seededFlag) {
    return false;
  }

  seedDemoData();
  db.prepare(
    `INSERT INTO app_settings (key, value_json) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`
  ).run('demo_seeded', 'true');
  return true;
}

export function seedDemoData(): void {
  const now = Date.now();
  const hoursFromNow = (h: number) => new Date(now + h * 3600 * 1000).toISOString();

  const demos: CreatePullSheetInput[] = [
    {
      jobName: 'Downtown Civic Gala — Main Ballroom',
      jobNumber: 'JOB-2641',
      clientName: 'Metro Arts Council',
      department: 'audio',
      status: 'pulling',
      priority: 'urgent',
      loadOutAt: hoursFromNow(1.5),
      dockBay: 'Dock Bay 2 • Box 1',
      assignedTo: 'Marcus',
      notes: 'Verify RF frequencies on Ch 4-8 & pack fresh AA lithiums',
      source: 'keep_import',
      items: [
        { name: 'L-Acoustics K2 Tops (6/side)', quantity: 12, pulled: true },
        { name: 'L-Acoustics KS28 Subs', quantity: 4, pulled: true },
        { name: 'LA-RAK II Amp Racks', quantity: 2, pulled: true },
        { name: 'Yamaha Rivage PM5 Console', quantity: 1, pulled: false },
        { name: 'Shure Axient AD4Q 4-Ch Rack', quantity: 2, pulled: false },
        { name: 'Shure KSM9 Handheld Transmitters', quantity: 6, pulled: false },
        { name: 'DPA 4088 Earset Kits', quantity: 4, pulled: false },
      ],
    },
    {
      jobName: 'TechSummit Keynote — Breakout B',
      jobNumber: 'JOB-2644',
      clientName: 'Apex Cloud Corp',
      department: 'audio',
      status: 'to_pull',
      priority: 'normal',
      loadOutAt: hoursFromNow(5),
      dockBay: 'Dock Bay 1 • Sprinter 2',
      assignedTo: 'Devon',
      notes: 'Include 2x podium mics + 3.5mm laptop DI kit',
      source: 'manual',
      items: [
        { name: 'QSC K12.2 Powered Speakers', quantity: 4, pulled: false },
        { name: 'Allen & Heath SQ-5 Mixer', quantity: 1, pulled: false },
        { name: 'Shure ULXD Dual Receiver Kit', quantity: 2, pulled: false },
        { name: 'Radial JPC Stereo Laptop DI', quantity: 2, pulled: false },
        { name: 'Ultimate Speaker Stands', quantity: 4, pulled: false },
      ],
    },
    {
      jobName: 'Downtown Civic Gala — Stage Wash',
      jobNumber: 'JOB-2641',
      clientName: 'Metro Arts Council',
      department: 'lighting',
      status: 'pulling',
      priority: 'urgent',
      loadOutAt: hoursFromNow(-0.5),
      dockBay: 'Dock Bay 2 • Box 1',
      assignedTo: 'Elena',
      notes: 'OVERDUE PULL — Staging waiting on uplight roadcases before truck pack',
      source: 'keep_import',
      items: [
        { name: 'Martin MAC Ultra Performance', quantity: 8, pulled: true },
        { name: 'Astera Titan Tube 8-Pack Charging Case', quantity: 3, pulled: true },
        { name: 'Chauvet Rogue Outcast 2X Wash', quantity: 12, pulled: false },
        { name: 'grandMA3 Light Console', quantity: 1, pulled: true },
        { name: 'MDG ATMe Haze Generator + CO2', quantity: 1, pulled: false },
        { name: 'ETC Source Four LED Series 3 Lustr', quantity: 6, pulled: false },
      ],
    },
    {
      jobName: 'Riviera Hotel Wedding Uplighting',
      jobNumber: 'JOB-2648',
      clientName: 'Luxe Events',
      department: 'lighting',
      status: 'prepped',
      priority: 'normal',
      loadOutAt: hoursFromNow(7),
      dockBay: 'Bay 4 • Van 3',
      assignedTo: 'Chris',
      notes: 'Confirm all battery fixtures charged to 100%',
      source: 'manual',
      items: [
        { name: 'Astera AX5 TriplePAR Cases (6/case)', quantity: 4, pulled: true },
        { name: 'Pinspot Battery Pack (12-unit)', quantity: 2, pulled: true },
        { name: 'CRMX Wireless DMX Transmitter', quantity: 1, pulled: true },
        { name: 'Black Pipe & Base Uplight Covers', quantity: 24, pulled: true },
      ],
    },
    {
      jobName: 'Downtown Civic Gala — 24ft LED Wall',
      jobNumber: 'JOB-2641',
      clientName: 'Metro Arts Council',
      department: 'video',
      status: 'pulling',
      priority: 'high',
      loadOutAt: hoursFromNow(2),
      dockBay: 'Dock Bay 3 • 26ft Box',
      assignedTo: 'Jordan',
      notes: 'Include 4x spare ROE BP2 tiles + extra Novastar sending card',
      source: 'keep_import',
      items: [
        { name: 'ROE Black Pearl BP2 V2 (8-panel case)', quantity: 9, pulled: true },
        { name: 'Brompton Tessera SX40 Processor', quantity: 2, pulled: true },
        { name: 'Brompton XD 10G Data Distro', quantity: 2, pulled: true },
        { name: 'Barco E2 Gen 2 Screen Switcher', quantity: 1, pulled: false },
        { name: 'Sony FX6 Camera Package + Tripod', quantity: 3, pulled: false },
        { name: '75" Confidence Monitors w/ Rolling Cart', quantity: 2, pulled: false },
      ],
    },
    {
      jobName: 'TechSummit — IMAG & Projection',
      jobNumber: 'JOB-2644',
      clientName: 'Apex Cloud Corp',
      department: 'video',
      status: 'to_pull',
      priority: 'normal',
      loadOutAt: hoursFromNow(18),
      dockBay: 'Dock Bay 1 • Box 2',
      assignedTo: 'Sam',
      notes: 'Pack 1.2-1.8 standard throw lenses + spare HDMI fiber',
      source: 'manual',
      items: [
        { name: 'Panasonic PT-RQ25K 20K Laser Projector', quantity: 2, pulled: false },
        { name: 'AV Stumpfl 9x16 Fast-Fold Screen Kit', quantity: 2, pulled: false },
        { name: 'Blackmagic ATEM Constellation 2 M/E', quantity: 1, pulled: false },
        { name: 'Decimator MD-HX Cross Converters', quantity: 6, pulled: false },
      ],
    },
    {
      jobName: 'Civic Gala — 40ft Goalpost & Stage Deck',
      jobNumber: 'JOB-2641',
      clientName: 'Metro Arts Council',
      department: 'staging-rigging',
      status: 'pulling',
      priority: 'high',
      loadOutAt: hoursFromNow(2.5),
      dockBay: 'Dock Bay 3 • Semi 1',
      assignedTo: 'Trey',
      notes: 'Check current annual inspection tags on all 1-ton motors',
      source: 'manual',
      items: [
        { name: 'Tomcat 12" Box Truss 10ft Black', quantity: 8, pulled: true },
        { name: 'CM Lodestar 1-Ton Chain Hoist', quantity: 4, pulled: true },
        { name: '4x8 Bil-Jax Stage Decks (Carpet Top)', quantity: 16, pulled: false },
        { name: '24" Adjustable Stage Legs (Set of 64)', quantity: 1, pulled: false },
        { name: '3-Step Stage Stairs w/ Handrails', quantity: 2, pulled: false },
        { name: 'Rigging Hardware Basket (Shackles / Spansets)', quantity: 2, pulled: true },
      ],
    },
    {
      jobName: 'Civic Gala — Main Power & Socapex',
      jobNumber: 'JOB-2641',
      clientName: 'Metro Arts Council',
      department: 'power-cable',
      status: 'to_pull',
      priority: 'high',
      loadOutAt: hoursFromNow(2),
      dockBay: 'Dock Bay 2 • Box 1',
      assignedTo: 'Nina',
      notes: 'Venue tie-in is 200A 3-phase Camlock — pack turnarounds',
      source: 'keep_import',
      items: [
        { name: '200A 3-Phase Camlock Distro Rack', quantity: 1, pulled: false },
        { name: '2/0 Camlock Feeder Cable 50ft (5-Wire Set)', quantity: 2, pulled: false },
        { name: 'Socapex 19-Pin Cable 100ft', quantity: 6, pulled: false },
        { name: 'Socapex to True1 Breakouts', quantity: 6, pulled: false },
        { name: '5-Channel Yellow Jacket Cable Ramps', quantity: 12, pulled: false },
        { name: 'Quad Box 20A Edison 25ft', quantity: 16, pulled: false },
      ],
    },
    {
      jobName: 'Civic Gala — Dock Load & Truck Pack',
      jobNumber: 'JOB-2641',
      clientName: 'Metro Arts Council',
      department: 'trucking',
      status: 'to_pull',
      priority: 'urgent',
      loadOutAt: hoursFromNow(3),
      dockBay: 'Dock Bay 2 & 3',
      assignedTo: 'Ray',
      notes: 'Load Staging first (nose), then Audio/Lighting, Video last (tail)',
      source: 'manual',
      items: [
        { name: '26ft Box Truck #1 — Pre-Trip Inspection & Fuel', quantity: 1, pulled: true },
        { name: 'E-Track Ratchet Straps (Bin of 24)', quantity: 2, pulled: true },
        { name: 'Load Bars & Moving Blankets Stack', quantity: 1, pulled: false },
        { name: '4x8 Dock Plate & Ramp Lock', quantity: 1, pulled: false },
        { name: 'Verify Audio + Lighting + Power Signed Off', quantity: 1, pulled: false },
      ],
    },
    {
      jobName: 'Airport Expo — Morning Freight Dispatch',
      jobNumber: 'JOB-2639',
      clientName: 'Skyline Trade Show',
      department: 'trucking',
      status: 'loaded',
      priority: 'normal',
      loadOutAt: hoursFromNow(-2),
      dockBay: 'Dock Bay 1 • Box 2',
      assignedTo: 'Ray',
      notes: 'BOL signed by site super — departed on schedule',
      source: 'manual',
      items: [
        { name: 'Audio & Video Carts Strapped', quantity: 6, pulled: true },
        { name: 'Manifest & Packing Slip in Cab', quantity: 1, pulled: true },
      ],
    },
  ];

  for (const d of demos) {
    createPullSheet(d);
  }
}
