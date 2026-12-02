import fs from 'node:fs';
import path from 'node:path';
import { DEPARTMENT_MAP, STATUS_MAP } from '../shared/departments.ts';
import {
  exportFullBackupPayload,
  getDataDir,
  getPublicSettings,
  listActivity,
  listPullSheets,
} from './db.ts';

function csvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatLocalTimestamp(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return d.toLocaleString('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return d.toLocaleString('en-US');
  }
}

export function buildPullAuditCsv(): string {
  const settings = getPublicSettings();
  const tz = settings.timeZone || 'America/New_York';
  const pulls = listPullSheets(true);

  const headers = [
    'Show / Event Name',
    'Job #',
    'Client',
    'Department',
    'Archived',
    'Stage',
    'Load-Out Time',
    'Dock / Truck',
    'Lead Tech',
    'Item Qty',
    'Equipment Item',
    'Pulled?',
    'Pulled By',
    'Pulled At',
    'Warehouse Notes',
    'Crew Comments / Flags',
  ];

  const lines: string[] = [headers.map(csvCell).join(',')];

  for (const p of pulls) {
    const deptName = DEPARTMENT_MAP[p.department]?.name || p.department;
    const stageLabel = STATUS_MAP[p.status]?.label || p.status;
    const commentsText = (p.comments || [])
      .map(
        (c) =>
          `${c.flagged ? (c.resolved ? '[RESOLVED FLAG] ' : '[OPEN FLAG] ') : ''}${c.author}: ${c.message}`
      )
      .join(' | ');

    const rows = p.items.length > 0 ? p.items : [null];
    for (const item of rows) {
      lines.push(
        [
          p.jobName,
          p.jobNumber,
          p.clientName || '',
          deptName,
          p.archived ? 'Yes' : 'No',
          stageLabel,
          formatLocalTimestamp(p.loadOutAt, tz),
          p.dockBay || '',
          p.assignedTo || '',
          item ? item.quantity : '',
          item ? item.name : '(No items)',
          item ? (item.pulled ? 'YES' : 'NO') : '',
          item?.pulledBy || '',
          formatLocalTimestamp(item?.pulledAt, tz),
          p.notes || '',
          commentsText,
        ]
          .map(csvCell)
          .join(',')
      );
    }
  }

  return lines.join('\r\n');
}

export function buildActivityCsv(): string {
  const settings = getPublicSettings();
  const tz = settings.timeZone || 'America/New_York';
  const entries = listActivity(2000);

  const headers = [
    'Timestamp',
    'Crew Member',
    'Action',
    'Department',
    'Show / Event Name',
    'Item Qty',
    'Item Name',
    'Details',
  ];

  const lines: string[] = [headers.map(csvCell).join(',')];
  for (const e of entries) {
    const deptName = DEPARTMENT_MAP[e.department]?.name || e.department;
    lines.push(
      [
        formatLocalTimestamp(e.createdAt, tz),
        e.actor,
        e.action,
        deptName,
        e.jobName,
        e.itemQuantity ?? '',
        e.itemName || '',
        e.details || '',
      ]
        .map(csvCell)
        .join(',')
    );
  }

  return lines.join('\r\n');
}

const BACKUPS_DIR = path.join(getDataDir(), 'backups');

export function writeDailyBackupSnapshot(): { filename: string; bytes: number } {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  const dateStamp = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  const filename = `pullboard-backup-${dateStamp}.json`;
  const fullPath = path.join(BACKUPS_DIR, filename);

  // Exclude sensitive tokens/pins from automated backups on disk
  const payload = exportFullBackupPayload();
  const safePayload = {
    version: payload.version,
    exportedAt: payload.exportedAt,
    pulls: payload.pulls,
    activity: payload.activity,
    routingKeywords: payload.settings.rentman.departmentKeywords,
  };

  const json = JSON.stringify(safePayload, null, 2);
  fs.writeFileSync(fullPath, json, 'utf8');

  // Keep the 14 most recent daily backups
  const files = fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => f.startsWith('pullboard-backup-') && f.endsWith('.json'))
    .sort()
    .reverse();

  for (const stale of files.slice(14)) {
    try {
      fs.unlinkSync(path.join(BACKUPS_DIR, stale));
    } catch {
      // ignore
    }
  }

  return { filename, bytes: Buffer.byteLength(json, 'utf8') };
}

export function listSavedSnapshots(): Array<{ filename: string; sizeBytes: number; modifiedAt: string }> {
  if (!fs.existsSync(BACKUPS_DIR)) return [];
  return fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => f.startsWith('pullboard-backup-') && f.endsWith('.json'))
    .sort()
    .reverse()
    .map((filename) => {
      const st = fs.statSync(path.join(BACKUPS_DIR, filename));
      return {
        filename,
        sizeBytes: st.size,
        modifiedAt: st.mtime.toISOString(),
      };
    });
}

export function getSnapshotFilePath(filename: string): string | null {
  if (!/^pullboard-backup-\d{4}-\d{2}-\d{2}\.json$/.test(filename)) return null;
  const fullPath = path.join(BACKUPS_DIR, filename);
  return fs.existsSync(fullPath) ? fullPath : null;
}
