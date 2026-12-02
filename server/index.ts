import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import {
  addPullComment,
  clearActivityLog,
  clearAllPullSheets,
  createPullSheet,
  deletePullComment,
  deletePullSheet,
  exportFullBackupPayload,
  getEffectiveShopPin,
  getPublicSettings,
  getPullSheet,
  listActivity,
  listKnownCrewNames,
  listPullSheets,
  recordActivity,
  resolvePullComment,
  restoreFromBackupPayload,
  seedDemoData,
  seedDemoDataIfEmpty,
  setPullSheetArchived,
  togglePullItem,
  updatePullSheet,
  updateSettings,
} from './db.ts';
import {
  buildActivityCsv,
  buildPullAuditCsv,
  getSnapshotFilePath,
  listSavedSnapshots,
  writeDailyBackupSnapshot,
} from './backup.ts';
import { parseKeepText } from './keepParser.ts';
import { classifyItemDepartment } from './classifier.ts';
import { syncFromRentman, testRentmanConnection } from './adapters/rentmanAdapter.ts';
import {
  backupToGoogleDriveNow,
  listGoogleDriveBackups,
  restoreFromGoogleDriveFile,
  syncGoogleDriveInbox,
  testGoogleDriveConnection,
} from './adapters/googleDriveAdapter.ts';
import { buildRokuBoardPayload } from './rokuPayload.ts';
import { DEPARTMENTS } from '../shared/departments.ts';
import type { CreatePullSheetInput, DepartmentId, UpdatePullSheetInput } from '../shared/types.ts';

const app = express();
app.set('trust proxy', 1);
const IS_PROD = process.env.NODE_ENV === 'production' || fs.existsSync(path.resolve(process.cwd(), 'dist/index.html'));
const PORT = Number(process.env.PORT || (process.env.npm_lifecycle_event === 'dev:server' ? 3001 : 3000));

app.use(cors());
app.use(express.json({ limit: '2mb' }));

// Seed demo data on very first launch so TV boards immediately showcase all departments
seedDemoDataIfEmpty();

// Automatic daily rotating JSON backups saved to DATA_DIR/backups (14-day retention)
// + automatic daily Google Drive backup whenever Google Drive bridge is enabled
async function runScheduledBackups() {
  try {
    writeDailyBackupSnapshot();
  } catch {
    // ignore local snapshot errors
  }
  try {
    const settings = getPublicSettings();
    if (settings.googleDrive.enabled && settings.googleDrive.webAppUrl) {
      await backupToGoogleDriveNow();
    }
  } catch {
    // ignore scheduled Drive errors
  }
}

runScheduledBackups();
setInterval(runScheduledBackups, 24 * 3600 * 1000);

// Automatic Google Drive Pull Sheets Inbox poller (checks every 2 minutes)
async function pollDriveInbox() {
  try {
    const settings = getPublicSettings();
    if (settings.googleDrive.webAppUrl && settings.googleDrive.inboxAutoImport) {
      const res = await syncGoogleDriveInbox('Drive Auto-Import');
      if (res.ok && res.filesImported > 0) {
        broadcastEvent('pulls_updated');
        broadcastEvent('settings_updated');
      }
    }
  } catch {
    // ignore background polling errors
  }
}
setTimeout(pollDriveInbox, 15000);
setInterval(pollDriveInbox, 2 * 60 * 1000);

// --- Server-Sent Events (SSE) for instant live TV sync ---
const sseClients = new Set<Response>();

function broadcastEvent(type: 'pulls_updated' | 'settings_updated', payload?: Record<string, unknown>) {
  const data = JSON.stringify({
    type,
    timestamp: new Date().toISOString(),
    ...(payload || {}),
  });
  for (const res of sseClients) {
    try {
      res.write(`data: ${data}\n\n`);
    } catch {
      sseClients.delete(res);
    }
  }
}

setInterval(() => {
  for (const res of sseClients) {
    try {
      res.write(`: heartbeat\n\n`);
    } catch {
      sseClients.delete(res);
    }
  }
}, 25000);

function getLanAddresses(): string[] {
  const nets = os.networkInterfaces();
  const addrs: string[] = [];
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const net of list) {
      if (net.family === 'IPv4' && !net.internal) {
        addrs.push(net.address);
      }
    }
  }
  const score = (ip: string) => {
    if (ip.startsWith('192.168.')) return 0;
    if (ip.startsWith('10.')) return 1;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return 2;
    return 3;
  };
  return addrs.sort((a, b) => score(a) - score(b));
}

// --- Shop PIN Verification (protects Manager, Hub & all API writes while keeping Roku TVs hands-free) ---
function pinsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getProvidedPin(req: Request): string {
  const headerPin =
    typeof req.headers['x-shop-pin'] === 'string' ? req.headers['x-shop-pin'].trim() : '';
  const queryPin = typeof req.query.pin === 'string' ? req.query.pin.trim() : '';
  return headerPin || queryPin;
}

const PUBLIC_API_PATHS = new Set([
  '/api/health',
  '/api/auth/status',
  '/api/auth/verify',
  '/api/roku/board',
  '/api/qr',
]);

app.use((req: Request, res: Response, next: NextFunction) => {
  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }
  if (PUBLIC_API_PATHS.has(req.path)) {
    next();
    return;
  }
  const activePin = getEffectiveShopPin();
  if (!activePin) {
    next();
    return;
  }
  const provided = getProvidedPin(req);
  if (provided && pinsMatch(provided, activePin)) {
    next();
    return;
  }
  res.status(401).json({ error: 'Shop PIN required', pinRequired: true });
});

// --- API Routes ---
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString(), clients: sseClients.size });
});

app.get('/api/auth/status', (req, res) => {
  const activePin = getEffectiveShopPin();
  if (!activePin) {
    res.json({ pinEnabled: false, authorized: true });
    return;
  }
  const provided = getProvidedPin(req);
  res.json({
    pinEnabled: true,
    authorized: Boolean(provided && pinsMatch(provided, activePin)),
  });
});

app.post('/api/auth/verify', (req, res) => {
  const activePin = getEffectiveShopPin();
  if (!activePin) {
    res.json({ ok: true, pinEnabled: false });
    return;
  }
  const candidate = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
  if (candidate && pinsMatch(candidate, activePin)) {
    res.json({ ok: true, pinEnabled: true });
    return;
  }
  res.status(401).json({ ok: false, error: 'Incorrect Shop PIN. Please try again.' });
});

app.get('/api/network-info', (_req, res) => {
  res.json({
    port: PORT,
    addresses: getLanAddresses(),
  });
});

app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  sseClients.add(res);
  res.write(`data: ${JSON.stringify({ type: 'connected', timestamp: new Date().toISOString() })}\n\n`);

  req.on('close', () => {
    sseClients.delete(res);
  });
});

function getActorFromReq(req: Request): string {
  const fromBody = typeof req.body?.actor === 'string' ? req.body.actor.trim() : '';
  const fromHeader =
    typeof req.headers['x-crew-name'] === 'string' ? req.headers['x-crew-name'].trim() : '';
  return (fromBody || fromHeader).slice(0, 60);
}

app.get('/api/activity', (req, res) => {
  const limit = Number(req.query.limit) || 150;
  res.json({
    activity: listActivity(limit),
    crewNames: listKnownCrewNames(),
  });
});

app.delete('/api/activity', (_req, res) => {
  clearActivityLog();
  broadcastEvent('pulls_updated');
  res.json({ ok: true });
});

app.get('/api/pulls', (req, res) => {
  const deptFilter = typeof req.query.department === 'string' ? req.query.department : null;
  const includeArchived = req.query.includeArchived === 'true';
  let pulls = listPullSheets(includeArchived);
  if (deptFilter && deptFilter !== 'all') {
    const allowed = new Set(deptFilter.split(',').map((s) => s.trim()));
    pulls = pulls.filter((p) => allowed.has(p.department));
  }
  res.json({ pulls });
});

app.post('/api/pulls/:id/archive', (req, res) => {
  const archived = typeof req.body?.archived === 'boolean' ? req.body.archived : true;
  const actor = getActorFromReq(req) || 'Manager';
  const updated = setPullSheetArchived(req.params.id, archived, actor);
  if (!updated) {
    res.status(404).json({ error: 'Pull sheet not found' });
    return;
  }
  broadcastEvent('pulls_updated', { id: updated.id });
  res.json({ pull: updated });
});

app.post('/api/events-global/archive', (req, res) => {
  const pullIds = Array.isArray(req.body?.pullIds) ? (req.body.pullIds as string[]) : [];
  const archived = typeof req.body?.archived === 'boolean' ? req.body.archived : true;
  const actor = getActorFromReq(req) || 'Manager';
  let count = 0;
  for (const id of pullIds) {
    if (setPullSheetArchived(id, archived, actor)) count += 1;
  }
  broadcastEvent('pulls_updated');
  res.json({ ok: true, archivedCount: count });
});

// --- Audit Records CSV Exports & Full JSON Backups ---
app.get('/api/export/audit.csv', (_req, res) => {
  const csv = buildPullAuditCsv();
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="pull-audit-${stamp}.csv"`);
  res.send(csv);
});

app.get('/api/export/activity.csv', (_req, res) => {
  const csv = buildActivityCsv();
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="crew-activity-${stamp}.csv"`);
  res.send(csv);
});

app.get('/api/backup/json', (_req, res) => {
  const payload = exportFullBackupPayload();
  const safePayload = {
    version: payload.version,
    exportedAt: payload.exportedAt,
    pulls: payload.pulls,
    activity: payload.activity,
    routingKeywords: payload.settings.rentman.departmentKeywords,
  };
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="pullboard-backup-${stamp}.json"`);
  res.send(JSON.stringify(safePayload, null, 2));
});

app.get('/api/backup/snapshots', (_req, res) => {
  res.json({ snapshots: listSavedSnapshots() });
});

app.post('/api/backup/snapshot-now', (_req, res) => {
  const created = writeDailyBackupSnapshot();
  res.json({ ok: true, ...created, snapshots: listSavedSnapshots() });
});

app.get('/api/backup/snapshots/:filename', (req, res) => {
  const filePath = getSnapshotFilePath(req.params.filename);
  if (!filePath) {
    res.status(404).json({ error: 'Backup snapshot not found' });
    return;
  }
  res.download(filePath, req.params.filename);
});

app.post('/api/backup/restore', (req, res) => {
  const body = req.body as { pulls?: unknown[]; activity?: unknown[] };
  if (!body || (!Array.isArray(body.pulls) && !Array.isArray(body.activity))) {
    res.status(400).json({ error: 'Invalid backup JSON file.' });
    return;
  }
  const result = restoreFromBackupPayload(body as any);
  broadcastEvent('pulls_updated');
  res.json({ ok: true, ...result });
});

// --- Google Drive Backup & Restore Bridge Endpoints ---
app.post('/api/backup/drive/test', async (req, res) => {
  const { webAppUrl, secret, folderId } = (req.body || {}) as {
    webAppUrl?: string;
    secret?: string;
    folderId?: string;
  };
  const result = await testGoogleDriveConnection({
    ...(webAppUrl ? { webAppUrl } : {}),
    ...(secret ? { secret } : {}),
    ...(folderId ? { folderId } : {}),
  });
  res.json(result);
});

app.post('/api/backup/drive/upload', async (_req, res) => {
  const result = await backupToGoogleDriveNow();
  broadcastEvent('settings_updated');
  res.json(result);
});

app.get('/api/backup/drive/list', async (_req, res) => {
  const result = await listGoogleDriveBackups();
  res.json(result);
});

app.post('/api/backup/drive/restore/:fileId', async (req, res) => {
  const result = await restoreFromGoogleDriveFile(req.params.fileId);
  if (result.ok) {
    broadcastEvent('pulls_updated');
  }
  res.json(result);
});

app.post('/api/drive/inbox/sync', async (req, res) => {
  const actor = getActorFromReq(req) || 'Drive Inbox';
  const result = await syncGoogleDriveInbox(actor);
  if (result.ok && result.filesImported > 0) {
    broadcastEvent('pulls_updated');
  }
  broadcastEvent('settings_updated');
  res.json(result);
});

app.post('/api/pulls', (req, res) => {
  const body = req.body as Partial<CreatePullSheetInput>;
  if (!body.jobName || !body.department || !body.loadOutAt) {
    res.status(400).json({ error: 'jobName, department, and loadOutAt are required.' });
    return;
  }

  const created = createPullSheet({
    jobName: body.jobName,
    jobNumber: body.jobNumber,
    clientName: body.clientName,
    department: body.department as DepartmentId,
    status: body.status,
    priority: body.priority,
    loadOutAt: body.loadOutAt,
    dockBay: body.dockBay,
    assignedTo: body.assignedTo,
    notes: body.notes,
    source: body.source || 'manual',
    items: Array.isArray(body.items) ? body.items : [],
  });

  const actor = getActorFromReq(req);
  if (actor) {
    recordActivity({
      actor,
      action: 'pull_created',
      pullSheetId: created.id,
      jobName: created.jobName,
      department: created.department,
      details: `${created.items.length} item(s)`,
    });
  }

  broadcastEvent('pulls_updated', { id: created.id });
  res.status(201).json({ pull: created });
});

app.patch('/api/pulls/:id', (req, res) => {
  const id = req.params.id;
  const previous = getPullSheet(id);
  const updated = updatePullSheet(id, req.body as UpdatePullSheetInput);
  if (!updated) {
    res.status(404).json({ error: 'Pull sheet not found' });
    return;
  }

  const actor = getActorFromReq(req) || 'Warehouse Crew';
  if (previous && req.body?.status && req.body.status !== previous.status) {
    recordActivity({
      actor,
      action: 'status_changed',
      pullSheetId: updated.id,
      jobName: updated.jobName,
      department: updated.department,
      details: `${previous.status.replace('_', ' ')} → ${updated.status.replace('_', ' ')}`,
    });
  } else if (previous) {
    recordActivity({
      actor,
      action: 'pull_updated',
      pullSheetId: updated.id,
      jobName: updated.jobName,
      department: updated.department,
    });
  }

  broadcastEvent('pulls_updated', { id: updated.id });
  res.json({ pull: updated });
});

app.post('/api/pulls/:id/comments', (req, res) => {
  const { id } = req.params;
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const flagged = Boolean(req.body?.flagged);
  if (!message) {
    res.status(400).json({ error: 'Comment message is required.' });
    return;
  }
  const actor = getActorFromReq(req) || 'Warehouse Crew';
  const updated = addPullComment(id, actor, message, flagged);
  if (!updated) {
    res.status(404).json({ error: 'Pull sheet not found' });
    return;
  }
  broadcastEvent('pulls_updated', { id: updated.id });
  res.status(201).json({ pull: updated });
});

app.post('/api/pulls/:id/comments/:commentId/resolve', (req, res) => {
  const { id, commentId } = req.params;
  const resolved = typeof req.body?.resolved === 'boolean' ? req.body.resolved : true;
  const actor = getActorFromReq(req) || 'Manager';
  const updated = resolvePullComment(id, commentId, actor, resolved);
  if (!updated) {
    res.status(404).json({ error: 'Pull sheet or comment not found' });
    return;
  }
  broadcastEvent('pulls_updated', { id: updated.id });
  res.json({ pull: updated });
});

app.delete('/api/pulls/:id/comments/:commentId', (req, res) => {
  const { id, commentId } = req.params;
  const updated = deletePullComment(id, commentId);
  if (!updated) {
    res.status(404).json({ error: 'Pull sheet not found' });
    return;
  }
  broadcastEvent('pulls_updated', { id: updated.id });
  res.json({ pull: updated });
});

app.post('/api/pulls/:id/items/:itemId/toggle', (req, res) => {
  const { id, itemId } = req.params;
  const forced = typeof req.body?.pulled === 'boolean' ? req.body.pulled : undefined;
  const actor = getActorFromReq(req);
  const updated = togglePullItem(id, itemId, forced, actor);
  if (!updated) {
    res.status(404).json({ error: 'Pull sheet or item not found' });
    return;
  }
  broadcastEvent('pulls_updated', { id: updated.id });
  res.json({ pull: updated });
});

app.post('/api/pulls/:id/duplicate', (req, res) => {
  const original = getPullSheet(req.params.id);
  if (!original) {
    res.status(404).json({ error: 'Pull sheet not found' });
    return;
  }
  const copy = createPullSheet({
    jobName: `${original.jobName} (Copy)`,
    jobNumber: original.jobNumber ? `${original.jobNumber}-B` : '',
    clientName: original.clientName,
    department: original.department,
    status: 'to_pull',
    priority: original.priority,
    loadOutAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    dockBay: original.dockBay,
    assignedTo: original.assignedTo,
    notes: original.notes,
    source: 'manual',
    items: original.items.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      pulled: false,
      notes: item.notes,
    })),
  });
  broadcastEvent('pulls_updated', { id: copy.id });
  res.status(201).json({ pull: copy });
});

// Auto-split an existing pull sheet's items into their matching department TVs
app.post('/api/pulls/:id/auto-split', (req, res) => {
  const original = getPullSheet(req.params.id);
  if (!original) {
    res.status(404).json({ error: 'Pull sheet not found' });
    return;
  }

  const buckets = new Map<DepartmentId, typeof original.items>();

  for (const rawItem of original.items) {
    // Also clean legacy pasted decimal-tab quantities like "2.00\t4x8x2' stage decks"
    let cleanName = rawItem.name.replace(/\t+/g, ' ').trim();
    let cleanQty = rawItem.quantity;
    if (cleanQty === 1) {
      const m = cleanName.match(/^(\d+(?:\.\d+)?)\s+(.+)$/);
      if (m) {
        const parsed = Math.round(Number.parseFloat(m[1]));
        if (parsed > 0 && parsed <= 500) {
          cleanQty = parsed;
          cleanName = m[2].trim();
        }
      }
    }

    const dept = classifyItemDepartment(cleanName, original.department);
    const list = buckets.get(dept) || [];
    list.push({ ...rawItem, name: cleanName, quantity: cleanQty });
    buckets.set(dept, list);
  }

  const createdPulls = [];
  let updatedOriginal = null;

  const deptEntries = Array.from(buckets.entries());
  if (deptEntries.length === 0) {
    res.json({ ok: true, message: 'No items to split.', pulls: [original] });
    return;
  }

  const allSheets = listPullSheets();
  const normKey = (s: { jobName: string; jobNumber: string }) =>
    s.jobNumber.trim().toLowerCase() || s.jobName.trim().toLowerCase();
  const originalKey = normKey(original);

  const originalStillHasItems = buckets.has(original.department);
  let reusedOriginal = false;

  for (const [dept, items] of deptEntries) {
    if (dept === original.department) {
      reusedOriginal = true;
      updatedOriginal = updatePullSheet(original.id, {
        department: dept,
        items: items.map((i) => ({
          id: i.id,
          name: i.name,
          quantity: i.quantity,
          pulled: i.pulled,
          notes: i.notes,
        })),
      });
      continue;
    }

    // If another sheet for the same event ALREADY exists in this target department, merge into it!
    const existingTarget = allSheets.find(
      (s) => s.id !== original.id && s.department === dept && normKey(s) === originalKey
    );

    if (existingTarget) {
      const merged = updatePullSheet(existingTarget.id, {
        items: [
          ...existingTarget.items.map((i) => ({
            id: i.id,
            name: i.name,
            quantity: i.quantity,
            pulled: i.pulled,
            notes: i.notes,
          })),
          ...items.map((i) => ({
            name: i.name,
            quantity: i.quantity,
            pulled: i.pulled,
            notes: i.notes,
          })),
        ],
      });
      if (merged) createdPulls.push(merged);
    } else if (!originalStillHasItems && !reusedOriginal) {
      reusedOriginal = true;
      updatedOriginal = updatePullSheet(original.id, {
        department: dept,
        items: items.map((i) => ({
          id: i.id,
          name: i.name,
          quantity: i.quantity,
          pulled: i.pulled,
          notes: i.notes,
        })),
      });
    } else {
      const created = createPullSheet({
        jobName: original.jobName,
        jobNumber: original.jobNumber,
        clientName: original.clientName,
        department: dept,
        status: items.some((i) => i.pulled) ? 'pulling' : 'to_pull',
        priority: original.priority,
        loadOutAt: original.loadOutAt,
        dockBay: original.dockBay,
        assignedTo: original.assignedTo,
        notes: original.notes,
        source: original.source,
        items: items.map((i) => ({
          name: i.name,
          quantity: i.quantity,
          pulled: i.pulled,
          notes: i.notes,
        })),
      });
      createdPulls.push(created);
    }
  }

  // If every item merged into other existing department sheets, remove the now-empty original sheet
  if (!reusedOriginal) {
    deletePullSheet(original.id);
  }

  broadcastEvent('pulls_updated');
  res.json({
    ok: true,
    departmentsCount: deptEntries.length,
    pulls: [updatedOriginal, ...createdPulls].filter(Boolean),
  });
});

app.delete('/api/pulls/all', (_req, res) => {
  clearAllPullSheets();
  broadcastEvent('pulls_updated');
  res.json({ ok: true });
});

// Global Event Update: apply shared show details across multiple department pull sheets at once
app.patch('/api/events-global', (req, res) => {
  const body = req.body as {
    pullIds?: string[];
    jobName?: string;
    jobNumber?: string;
    clientName?: string;
    loadOutAt?: string;
    dockBay?: string;
    priority?: 'normal' | 'high' | 'urgent';
    status?: 'to_pull' | 'pulling' | 'prepped' | 'loaded' | '';
    assignedTo?: string;
    applyAssignedTo?: boolean;
    notes?: string;
    notesMode?: 'keep' | 'replace' | 'append';
  };

  if (!Array.isArray(body.pullIds) || body.pullIds.length === 0) {
    res.status(400).json({ error: 'pullIds array is required.' });
    return;
  }

  const actor = getActorFromReq(req) || 'Warehouse Crew';
  const updatedPulls = [];

  for (const id of body.pullIds) {
    const existing = getPullSheet(id);
    if (!existing) continue;

    let nextNotes = existing.notes || '';
    const mode = body.notesMode || 'keep';
    const incomingNote = (body.notes || '').trim();
    if (mode === 'replace') {
      nextNotes = incomingNote;
    } else if (mode === 'append' && incomingNote) {
      nextNotes = existing.notes
        ? existing.notes.includes(incomingNote)
          ? existing.notes
          : `${existing.notes} • ${incomingNote}`
        : incomingNote;
    }

    const patch: UpdatePullSheetInput = {
      ...(body.jobName !== undefined ? { jobName: body.jobName } : {}),
      ...(body.jobNumber !== undefined ? { jobNumber: body.jobNumber } : {}),
      ...(body.clientName !== undefined ? { clientName: body.clientName } : {}),
      ...(body.loadOutAt ? { loadOutAt: body.loadOutAt } : {}),
      ...(body.dockBay !== undefined ? { dockBay: body.dockBay } : {}),
      ...(body.priority ? { priority: body.priority } : {}),
      ...(body.status ? { status: body.status } : {}),
      ...(body.applyAssignedTo ? { assignedTo: body.assignedTo || '' } : {}),
      ...(mode !== 'keep' ? { notes: nextNotes } : {}),
    };

    const updated = updatePullSheet(id, patch);
    if (updated) updatedPulls.push(updated);
  }

  if (updatedPulls.length > 0) {
    recordActivity({
      actor,
      action: 'pull_updated',
      pullSheetId: updatedPulls[0].id,
      jobName: updatedPulls[0].jobName,
      department: updatedPulls[0].department,
      details: `Updated event globally across ${updatedPulls.length} department(s)`,
    });
    broadcastEvent('pulls_updated');
  }

  res.json({ ok: true, updatedCount: updatedPulls.length, pulls: updatedPulls });
});

app.post('/api/events-global/delete', (req, res) => {
  const pullIds = Array.isArray(req.body?.pullIds) ? (req.body.pullIds as string[]) : [];
  if (pullIds.length === 0) {
    res.status(400).json({ error: 'pullIds array is required.' });
    return;
  }

  const actor = getActorFromReq(req) || 'Warehouse Crew';
  let firstDeleted = null;
  let deletedCount = 0;

  for (const id of pullIds) {
    const existing = getPullSheet(id);
    if (existing && deletePullSheet(id)) {
      if (!firstDeleted) firstDeleted = existing;
      deletedCount += 1;
    }
  }

  if (deletedCount > 0 && firstDeleted) {
    recordActivity({
      actor,
      action: 'pull_deleted',
      pullSheetId: firstDeleted.id,
      jobName: firstDeleted.jobName,
      department: firstDeleted.department,
      details: `Deleted entire event (${deletedCount} department sheet(s))`,
    });
    broadcastEvent('pulls_updated');
  }

  res.json({ ok: true, deletedCount });
});

app.delete('/api/pulls/:id', (req, res) => {
  const existing = getPullSheet(req.params.id);
  const deleted = deletePullSheet(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: 'Pull sheet not found' });
    return;
  }
  if (existing) {
    recordActivity({
      actor: getActorFromReq(req) || 'Warehouse Crew',
      action: 'pull_deleted',
      pullSheetId: existing.id,
      jobName: existing.jobName,
      department: existing.department,
    });
  }
  broadcastEvent('pulls_updated', { id: req.params.id });
  res.json({ ok: true });
});

app.post('/api/pulls/parse-keep', (req, res) => {
  const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
  const customKeywords =
    req.body?.customKeywords && typeof req.body.customKeywords === 'object'
      ? (req.body.customKeywords as Record<DepartmentId, string[]>)
      : undefined;
  const parsed = parseKeepText(rawText, customKeywords);
  res.json(parsed);
});

app.post('/api/pulls/demo/seed', (_req, res) => {
  seedDemoData();
  broadcastEvent('pulls_updated');
  res.json({ ok: true, pulls: listPullSheets() });
});

app.get('/api/settings', (_req, res) => {
  res.json({ settings: getPublicSettings() });
});

app.patch('/api/settings', (req, res) => {
  const updated = updateSettings(req.body || {});
  broadcastEvent('settings_updated');
  res.json({ settings: updated });
});

app.post('/api/rentman/test', async (req, res) => {
  const token = typeof req.body?.apiToken === 'string' ? req.body.apiToken : undefined;
  const result = await testRentmanConnection(token);
  res.json(result);
});

app.post('/api/rentman/sync', async (_req, res) => {
  const result = await syncFromRentman();
  if (result.ok) {
    broadcastEvent('pulls_updated');
  }
  broadcastEvent('settings_updated');
  res.json(result);
});

function getSavedPublicBaseUrl(): string | null {
  try {
    const cfgPath = path.resolve(process.cwd(), 'roku-channel', 'source', 'config.brs');
    if (fs.existsSync(cfgPath)) {
      const content = fs.readFileSync(cfgPath, 'utf8');
      const m = content.match(/return\s+"(https?:\/\/[^"]+)"/i);
      if (m?.[1]) return m[1].replace(/\/+$/, '');
    }
  } catch {
    // ignore
  }
  return null;
}

function getRequestOrigin(req: Request): string {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto =
    typeof forwardedProto === 'string'
      ? forwardedProto.split(',')[0].trim()
      : req.protocol || 'http';
  const forwardedHost = req.headers['x-forwarded-host'];
  const host =
    typeof forwardedHost === 'string'
      ? forwardedHost.split(',')[0].trim()
      : req.get('host') || `localhost:${PORT}`;

  // If accessed from localhost/127.0.0.1 on the PC, prefer the active tunnel / LAN URL for phone QR scanning
  if (/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) {
    const saved = getSavedPublicBaseUrl();
    if (saved) return saved;
  }

  return `${proto}://${host}`;
}

// --- QR Code Endpoint (scannable phone link to Floor Manager per department) ---
app.get('/api/qr', async (req, res) => {
  const dept = typeof req.query.dept === 'string' ? req.query.dept.trim() : 'all';
  const baseOverride = typeof req.query.base === 'string' ? req.query.base.trim() : '';
  const origin = (baseOverride || getRequestOrigin(req)).replace(/\/+$/, '');
  const targetUrl =
    dept && dept !== 'all'
      ? `${origin}/manage?dept=${encodeURIComponent(dept)}`
      : `${origin}/manage`;

  try {
    const pngBuffer = await QRCode.toBuffer(targetUrl, {
      type: 'png',
      width: 260,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#020617',
        light: '#ffffff',
      },
    });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-cache');
    res.send(pngBuffer);
  } catch {
    res.status(500).json({ error: 'Failed to generate QR code' });
  }
});

// --- Native Roku Channel Endpoints ---
app.get('/api/roku/board', (req, res) => {
  const dept = typeof req.query.department === 'string' ? req.query.department : 'all';
  const origin = getRequestOrigin(req);
  res.json(buildRokuBoardPayload(dept, origin));
});

app.get('/api/roku/download', (_req, res) => {
  const zipPath = path.resolve(process.cwd(), 'roku-pull-board.zip');
  if (!fs.existsSync(zipPath)) {
    res.status(404).json({ error: 'Roku package not built yet. Run "npm run roku:build" first.' });
    return;
  }
  res.download(zipPath, 'roku-pull-board.zip');
});

// Serve production frontend if built
const distDir = path.resolve(process.cwd(), 'dist');
if (IS_PROD && fs.existsSync(path.join(distDir, 'index.html'))) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  const lanIps = getLanAddresses();
  const displayHost = lanIps[0] || 'localhost';
  console.log(`\n==================================================`);
  console.log(`  WAREHOUSE PULL BOARD SERVER RUNNING`);
  console.log(`==================================================`);
  console.log(`  Local:   http://localhost:${PORT}`);
  if (lanIps.length > 0) {
    console.log(`  LAN:     http://${displayHost}:${PORT}`);
  }
  console.log(`\n  TV Display URLs (open on Smart TV / Fire Stick / Pi):`);
  console.log(`    All Warehouse:   http://${displayHost}:${PORT}/tv/all`);
  for (const d of DEPARTMENTS) {
    console.log(`    ${d.name.padEnd(17)} http://${displayHost}:${PORT}/tv/${d.id}`);
  }
  console.log(`\n  Floor Manager:     http://${displayHost}:${PORT}/manage`);
  console.log(`==================================================\n`);
});
