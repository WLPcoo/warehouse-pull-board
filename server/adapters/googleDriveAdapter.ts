import type { DepartmentId, DriveBackupFile } from '../../shared/types.ts';
import { buildPullAuditCsv } from '../backup.ts';
import {
  createPullSheet,
  exportFullBackupPayload,
  getStoredSettings,
  recordActivity,
  restoreFromBackupPayload,
  updateSettings,
} from '../db.ts';
import { parseKeepText } from '../keepParser.ts';

function getDriveConfig(overrides?: {
  webAppUrl?: string;
  secret?: string;
  folderId?: string;
  inboxFolderId?: string;
}) {
  const stored = getStoredSettings().googleDrive;
  return {
    enabled: stored.enabled,
    inboxAutoImport: stored.inboxAutoImport !== false,
    webAppUrl: (overrides?.webAppUrl ?? stored.webAppUrl ?? process.env.GOOGLE_DRIVE_WEBHOOK_URL ?? '').trim(),
    secret: (overrides?.secret ?? stored.secret ?? process.env.GOOGLE_DRIVE_WEBHOOK_SECRET ?? '').trim(),
    folderId: (overrides?.folderId ?? stored.folderId ?? process.env.GOOGLE_DRIVE_FOLDER_ID ?? '17JaIoirbX-_RJ2xhedkXfpn4axAF5H6s').trim(),
    inboxFolderId: (
      overrides?.inboxFolderId ??
      stored.inboxFolderId ??
      process.env.GOOGLE_DRIVE_INBOX_FOLDER_ID ??
      '1g0ZJ4fUlM62zf03KB3Q_c0w7ZLxOL5km'
    ).trim(),
  };
}

async function callDriveBridge<T>(
  payload: Record<string, unknown>,
  overrides?: { webAppUrl?: string; secret?: string; folderId?: string; inboxFolderId?: string }
): Promise<T> {
  const cfg = getDriveConfig(overrides);
  if (!cfg.webAppUrl) {
    throw new Error('Google Drive Apps Script Web App URL is not configured yet.');
  }

  const res = await fetch(cfg.webAppUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    redirect: 'follow',
    body: JSON.stringify({
      ...payload,
      secret: cfg.secret,
      folderId: cfg.folderId,
      inboxFolderId: cfg.inboxFolderId,
    }),
  });

  const text = await res.text();
  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(
      `Unexpected response from Google Apps Script (HTTP ${res.status}). Make sure Web App access is set to "Anyone".`
    );
  }

  if (!res.ok || parsed?.ok === false) {
    throw new Error(parsed?.error || `Google Drive bridge error (HTTP ${res.status})`);
  }

  return parsed as T;
}

export async function testGoogleDriveConnection(overrides?: {
  webAppUrl?: string;
  secret?: string;
  folderId?: string;
}): Promise<{ ok: boolean; message: string; folderName?: string }> {
  try {
    const res = await callDriveBridge<{ ok: boolean; folderName?: string; fileCount?: number }>(
      { action: 'ping' },
      overrides
    );
    return {
      ok: true,
      folderName: res.folderName,
      message: `Connected to Google Drive folder "${res.folderName || 'Pulls Backup'}" (${res.fileCount ?? 0} backup files).`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Failed to connect to Google Drive bridge.',
    };
  }
}

export async function backupToGoogleDriveNow(): Promise<{
  ok: boolean;
  message: string;
  files?: Array<{ name: string; id: string; url: string }>;
}> {
  const cfg = getDriveConfig();
  if (!cfg.webAppUrl) {
    return { ok: false, message: 'Google Drive Web App URL is not configured.' };
  }

  try {
    const stamp = new Date().toISOString().slice(0, 10);
    const full = exportFullBackupPayload();
    const safeJson = JSON.stringify(
      {
        version: full.version,
        exportedAt: full.exportedAt,
        pulls: full.pulls,
        activity: full.activity,
        routingKeywords: full.settings.rentman.departmentKeywords,
      },
      null,
      2
    );
    const auditCsv = buildPullAuditCsv();

    const [jsonRes, csvRes] = await Promise.all([
      callDriveBridge<{ ok: boolean; id: string; name: string; url: string }>({
        action: 'upload',
        filename: `pullboard-backup-${stamp}.json`,
        mimeType: 'application/json',
        content: safeJson,
      }),
      callDriveBridge<{ ok: boolean; id: string; name: string; url: string }>({
        action: 'upload',
        filename: `pull-audit-${stamp}.csv`,
        mimeType: 'text/csv',
        content: auditCsv,
      }),
    ]);

    const backedUpAt = new Date().toISOString();
    updateSettings({
      googleDrive: {
        lastBackedUpAt: backedUpAt,
        lastBackupError: null,
      },
    });

    return {
      ok: true,
      message: `Backed up ${jsonRes.name} and ${csvRes.name} to Google Drive.`,
      files: [
        { name: jsonRes.name, id: jsonRes.id, url: jsonRes.url },
        { name: csvRes.name, id: csvRes.id, url: csvRes.url },
      ],
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Google Drive backup failed.';
    updateSettings({
      googleDrive: {
        lastBackupError: msg,
      },
    });
    return { ok: false, message: msg };
  }
}

export async function listGoogleDriveBackups(): Promise<{
  ok: boolean;
  files: DriveBackupFile[];
  error?: string;
}> {
  const cfg = getDriveConfig();
  if (!cfg.webAppUrl) {
    return { ok: false, files: [], error: 'Google Drive not configured yet.' };
  }
  try {
    const res = await callDriveBridge<{ ok: boolean; files?: DriveBackupFile[] }>({
      action: 'list',
    });
    return { ok: true, files: res.files || [] };
  } catch (err) {
    return {
      ok: false,
      files: [],
      error: err instanceof Error ? err.message : 'Failed to list Google Drive backups.',
    };
  }
}

export async function restoreFromGoogleDriveFile(fileId: string): Promise<{
  ok: boolean;
  pullsRestored: number;
  activityRestored: number;
  filename?: string;
  message: string;
}> {
  try {
    const res = await callDriveBridge<{
      ok: boolean;
      name?: string;
      content?: string;
    }>({
      action: 'download',
      fileId,
    });

    if (!res.content) {
      throw new Error('Downloaded backup file was empty.');
    }

    const parsed = JSON.parse(res.content);
    const restored = restoreFromBackupPayload(parsed);
    return {
      ok: true,
      pullsRestored: restored.pullsRestored,
      activityRestored: restored.activityRestored,
      filename: res.name,
      message: `Restored ${restored.pullsRestored} pull sheet(s) and ${restored.activityRestored} activity entry(ies) from ${res.name || 'Google Drive'}.`,
    };
  } catch (err) {
    return {
      ok: false,
      pullsRestored: 0,
      activityRestored: 0,
      message: err instanceof Error ? err.message : 'Failed to restore backup from Google Drive.',
    };
  }
}

interface InboxFileEntry {
  id: string;
  name: string;
  mimeType: string;
  modifiedAt: string;
  url: string;
  text: string;
}

let inboxSyncInFlight = false;

export async function syncGoogleDriveInbox(actor = 'Drive Inbox'): Promise<{
  ok: boolean;
  filesImported: number;
  sheetsCreated: number;
  message: string;
}> {
  if (inboxSyncInFlight) {
    return {
      ok: true,
      filesImported: 0,
      sheetsCreated: 0,
      message: 'Inbox sync already in progress.',
    };
  }

  const cfg = getDriveConfig();
  if (!cfg.webAppUrl || !cfg.inboxFolderId) {
    return {
      ok: false,
      filesImported: 0,
      sheetsCreated: 0,
      message: 'Google Drive Inbox is not configured yet.',
    };
  }

  inboxSyncInFlight = true;
  try {
    const res = await callDriveBridge<{
      ok: boolean;
      folderName?: string;
      files?: InboxFileEntry[];
      skipped?: Array<{ name: string; mimeType: string; reason: string }>;
    }>({ action: 'listInbox' });

    const files = res.files || [];
    const skipped = res.skipped || [];
    const parseSkipped: string[] = [];
    let filesImported = 0;
    let sheetsCreated = 0;

    for (const file of files) {
      const cleanTitle = file.name.replace(/\.(txt|csv|md|docx?|gdoc)$/i, '').trim();
      const parsed = parseKeepText(file.text || '', undefined, {
        hasExplicitTitle: Boolean(cleanTitle),
        explicitTitle: cleanTitle,
      });
      if (parsed.items.length === 0) {
        parseSkipped.push(`${file.name}: no equipment/checklist lines detected`);
        continue;
      }

      const jobName = (cleanTitle || parsed.suggestedJobName || 'Imported Pull Sheet').trim();
      const defaultLoadOut = new Date(Date.now() + 18 * 3600 * 1000).toISOString();

      // Group parsed items by their Auto-Split department
      const byDept = new Map<DepartmentId, typeof parsed.items>();
      for (const item of parsed.items) {
        const list = byDept.get(item.department) || [];
        list.push(item);
        byDept.set(item.department, list);
      }

      for (const [deptId, deptItems] of byDept.entries()) {
        createPullSheet({
          jobName,
          jobNumber: parsed.suggestedJobNumber || '',
          department: deptId,
          status: deptItems.some((i) => i.pulled) ? 'pulling' : 'to_pull',
          priority: 'normal',
          loadOutAt: defaultLoadOut,
          dockBay: parsed.suggestedDockBay,
          assignedTo: parsed.suggestedAssignedTo,
          notes: parsed.suggestedNotes,
          source: 'keep_import',
          items: deptItems.map((i) => ({
            name: i.name,
            quantity: i.quantity,
            pulled: i.pulled,
            notes: i.notes,
          })),
        });
        sheetsCreated += 1;
      }

      recordActivity({
        actor,
        action: 'pull_created',
        jobName,
        department: Array.from(byDept.keys())[0] || 'audio',
        details: `Auto-imported from Drive Inbox (${parsed.items.length} items across ${byDept.size} dept(s))`,
      });

      // Move processed file into Pull Sheets Inbox / Imported so it never imports twice
      await callDriveBridge({
        action: 'markImported',
        fileId: file.id,
      });

      filesImported += 1;
    }

    const now = new Date().toISOString();
    updateSettings({
      googleDrive: {
        lastInboxSyncAt: now,
        lastInboxError: null,
      },
    });

    const skipReasons = [
      ...skipped.map((s) => `${s.name}: ${s.reason}`),
      ...parseSkipped,
    ];

    return {
      ok: skipReasons.length === 0 || filesImported > 0,
      filesImported,
      sheetsCreated,
      message:
        filesImported > 0
          ? `Imported ${filesImported} file(s) into ${sheetsCreated} department pull sheet(s) and moved them to Imported.${skipReasons.length > 0 ? ` Skipped: ${skipReasons.join('; ')}` : ''}`
          : skipReasons.length > 0
            ? `Found file(s) in "${res.folderName || 'Pull Sheets Inbox'}" but could not import: ${skipReasons.join('; ')}`
            : `Drive Inbox ("${res.folderName || 'Pull Sheets Inbox'}") checked — no new pull sheets waiting.`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Google Drive Inbox sync failed.';
    updateSettings({
      googleDrive: {
        lastInboxError: msg,
      },
    });
    return {
      ok: false,
      filesImported: 0,
      sheetsCreated: 0,
      message: msg,
    };
  } finally {
    inboxSyncInFlight = false;
  }
}
