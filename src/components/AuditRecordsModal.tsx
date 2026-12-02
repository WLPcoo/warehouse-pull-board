import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  DatabaseBackup,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Flag,
  HardDriveDownload,
  Search,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { DEPARTMENT_MAP, DEPARTMENTS, STATUS_MAP } from '../../shared/departments';
import type { DepartmentId, DriveBackupFile, PullSheet } from '../../shared/types';

interface AuditRecordsModalProps {
  shopPin: string;
  fetchAllRecords: () => Promise<PullSheet[]>;
  onArchivePull: (id: string, archived: boolean) => Promise<void>;
  onRestoreBackup: (
    payload: unknown
  ) => Promise<{ ok: boolean; pullsRestored: number; activityRestored: number }>;
  onClose: () => void;
}

interface SnapshotInfo {
  filename: string;
  sizeBytes: number;
  modifiedAt: string;
}

export function AuditRecordsModal({
  shopPin,
  fetchAllRecords,
  onArchivePull,
  onRestoreBackup,
  onClose,
}: AuditRecordsModalProps) {
  const [records, setRecords] = useState<PullSheet[]>([]);
  const [snapshots, setSnapshots] = useState<SnapshotInfo[]>([]);
  const [driveFiles, setDriveFiles] = useState<DriveBackupFile[]>([]);
  const [driveConfigured, setDriveConfigured] = useState(false);
  const [driveBusy, setDriveBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<'all' | 'archived' | 'active' | 'flagged'>('all');
  const [deptFilter, setDeptFilter] = useState<DepartmentId | 'all'>('all');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const pinQuery = shopPin ? `?pin=${encodeURIComponent(shopPin)}` : '';
  const authHeader: Record<string, string> = shopPin ? { 'X-Shop-Pin': shopPin } : {};

  const loadData = async () => {
    setLoading(true);
    try {
      const [allPulls, snapRes, driveRes] = await Promise.all([
        fetchAllRecords(),
        fetch('/api/backup/snapshots', { headers: authHeader })
          .then((r) => (r.ok ? r.json() : { snapshots: [] }))
          .catch(() => ({ snapshots: [] })),
        fetch('/api/backup/drive/list', { headers: authHeader })
          .then((r) => (r.ok ? r.json() : { ok: false, files: [] }))
          .catch(() => ({ ok: false, files: [] })),
      ]);
      setRecords(allPulls);
      setSnapshots((snapRes as { snapshots?: SnapshotInfo[] }).snapshots || []);
      const dRes = driveRes as { ok?: boolean; files?: DriveBackupFile[] };
      setDriveConfigured(Boolean(dRes.ok));
      setDriveFiles(dRes.files || []);
    } finally {
      setLoading(false);
    }
  };

  const handleBackupToDriveNow = async () => {
    setDriveBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/backup/drive/upload', {
        method: 'POST',
        headers: authHeader,
      });
      const data = (await res.json()) as { ok: boolean; message: string };
      setStatusMsg(data.message);
      if (data.ok) await loadData();
    } finally {
      setDriveBusy(false);
    }
  };

  const handleRestoreFromDrive = async (file: DriveBackupFile) => {
    if (
      !window.confirm(
        `Restore pull sheets & crew history from Google Drive file "${file.name}"?`
      )
    ) {
      return;
    }
    setDriveBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/backup/drive/restore/${encodeURIComponent(file.id)}`, {
        method: 'POST',
        headers: authHeader,
      });
      const data = (await res.json()) as { ok: boolean; message: string };
      setStatusMsg(data.message);
      if (data.ok) await loadData();
    } finally {
      setDriveBusy(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((p) => {
      if (scope === 'archived' && !p.archived) return false;
      if (scope === 'active' && p.archived) return false;
      if (scope === 'flagged' && !(p.comments || []).some((c) => c.flagged)) return false;
      if (deptFilter !== 'all' && p.department !== deptFilter) return false;
      if (q) {
        const hay = [
          p.jobName,
          p.jobNumber,
          p.clientName,
          p.assignedTo,
          p.dockBay,
          p.notes,
          ...p.items.map((i) => `${i.name} ${i.pulledBy || ''}`),
          ...(p.comments || []).map((c) => `${c.author} ${c.message} ${c.resolvedBy || ''}`),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, scope, deptFilter, search]);

  const handleSnapshotNow = async () => {
    setStatusMsg(null);
    const res = await fetch('/api/backup/snapshot-now', {
      method: 'POST',
      headers: authHeader,
    });
    if (res.ok) {
      const data = (await res.json()) as { filename: string; snapshots: SnapshotInfo[] };
      setSnapshots(data.snapshots || []);
      setStatusMsg(`Saved server snapshot: ${data.filename}`);
    }
  };

  const handleRestoreFile = async (file: File) => {
    setStatusMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await onRestoreBackup(parsed);
      setStatusMsg(
        `Restored ${res.pullsRestored} pull sheet(s) and ${res.activityRestored} activity log entry(ies).`
      );
      await loadData();
    } catch {
      setStatusMsg('Could not restore file — make sure you selected a Pull Board .json backup.');
    }
  };

  const formatDateTime = (iso?: string | null) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/70 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
              <DatabaseBackup className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-white">
                Pull History, Audit Records &amp; Backups
              </h2>
              <p className="text-xs text-slate-400">
                Trace who pulled any item on active or archived shows, export Excel/Sheets CSVs, or
                download full backups.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Export & Backup Action Bar */}
        <div className="border-b border-slate-800 bg-slate-950/40 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/api/export/audit.csv${pinQuery}`}
              download
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3 py-2 text-xs font-extrabold text-slate-950"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Export Pull Audit (CSV)
            </a>
            <a
              href={`/api/export/activity.csv${pinQuery}`}
              download
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-2 text-xs font-bold text-emerald-200"
            >
              <Download className="h-3.5 w-3.5" />
              Export Activity Log (CSV)
            </a>
            <a
              href={`/api/backup/json${pinQuery}`}
              download
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 px-3 py-2 text-xs font-bold text-sky-200"
            >
              <HardDriveDownload className="h-3.5 w-3.5" />
              Download Full Backup (.json)
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {driveConfigured && (
              <button
                type="button"
                disabled={driveBusy}
                onClick={handleBackupToDriveNow}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 px-3 py-2 text-xs font-extrabold text-slate-950"
                title="Upload today's JSON backup + Audit CSV to Google Drive (Work / Pulls Backup)"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                {driveBusy ? 'Syncing Drive...' : 'Back Up to Drive'}
              </button>
            )}
            <button
              type="button"
              onClick={handleSnapshotNow}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-bold text-slate-200"
              title="Write a backup snapshot to Railway /data/backups now"
            >
              <DatabaseBackup className="h-3.5 w-3.5 text-sky-400" />
              Snapshot Now ({snapshots.length})
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleRestoreFile(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-300"
            >
              <Upload className="h-3.5 w-3.5" />
              Restore JSON
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="mx-5 mt-3 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-200">
            {statusMsg}
          </div>
        )}

        {/* Search & Filter Row */}
        <div className="border-b border-slate-800 px-5 py-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${records.length})` },
                { id: 'archived', label: `Archived (${records.filter((r) => r.archived).length})` },
                { id: 'active', label: `Active (${records.filter((r) => !r.archived).length})` },
                {
                  id: 'flagged',
                  label: `Had Flags (${records.filter((r) => (r.comments || []).some((c) => c.flagged)).length})`,
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                onClick={() => setScope(opt.id)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                  scope === opt.id
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}

            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value as DepartmentId | 'all')}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-slate-200"
            >
              <option value="all">All Depts</option>
              {DEPARTMENTS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div className="relative sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search show, item, or crew member..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>
        </div>

        {/* Records List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-400">Loading pull records...</div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 p-12 text-center text-sm text-slate-500">
              No matching pull records found.
            </div>
          ) : (
            filtered.map((p) => {
              const dept = DEPARTMENT_MAP[p.department];
              const status = STATUS_MAP[p.status];
              const pulledCount = p.items.filter((i) => i.pulled).length;
              const comments = p.comments || [];

              return (
                <div
                  key={p.id}
                  className="rounded-2xl border border-slate-800 bg-slate-950/80 overflow-hidden"
                >
                  <div className="p-4 border-b border-slate-800/80 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {dept && (
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-extrabold ${dept.badgeBg} ${dept.badgeText}`}
                          >
                            {dept.name}
                          </span>
                        )}
                        <span
                          className={`rounded border px-2 py-0.5 text-[10px] font-bold ${status.pillClass}`}
                        >
                          {status.label}
                        </span>
                        {p.archived && (
                          <span className="inline-flex items-center gap-1 rounded bg-slate-800 border border-slate-700 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                            <Archive className="h-3 w-3" />
                            ARCHIVED {p.archivedAt ? formatDateTime(p.archivedAt) : ''}
                          </span>
                        )}
                        {p.jobNumber && (
                          <span className="font-mono text-[11px] font-bold text-slate-400">
                            {p.jobNumber}
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-extrabold text-white">{p.jobName}</h3>
                      <div className="text-xs text-slate-400">
                        Load-out: <span className="text-slate-200">{formatDateTime(p.loadOutAt)}</span>
                        {p.dockBay ? ` • ${p.dockBay}` : ''}
                        {p.assignedTo ? ` • Lead: ${p.assignedTo}` : ''}
                        {` • ${pulledCount}/${p.items.length} pulled`}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={async () => {
                        await onArchivePull(p.id, !p.archived);
                        await loadData();
                      }}
                      className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200"
                    >
                      {p.archived ? (
                        <>
                          <ArchiveRestore className="h-3.5 w-3.5 text-sky-400" />
                          Restore to Active
                        </>
                      ) : (
                        <>
                          <Archive className="h-3.5 w-3.5 text-amber-300" />
                          Archive Sheet
                        </>
                      )}
                    </button>
                  </div>

                  {/* Item-by-Item Accountability Table */}
                  <div className="p-3.5 space-y-1.5">
                    {p.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900/80 px-3 py-1.5 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {item.pulled ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                          ) : (
                            <XCircle className="h-4 w-4 text-rose-400/70 shrink-0" />
                          )}
                          <span className="font-mono font-bold text-amber-300">
                            {item.quantity}x
                          </span>
                          <span className="text-slate-100 font-semibold">{item.name}</span>
                        </div>
                        <div className="text-[11px] font-mono">
                          {item.pulled ? (
                            <span className="text-emerald-300">
                              Pulled by <strong>{item.pulledBy || 'Unknown'}</strong>
                              {item.pulledAt ? ` • ${formatDateTime(item.pulledAt)}` : ''}
                            </span>
                          ) : (
                            <span className="text-rose-300/80 font-bold">NOT PULLED</span>
                          )}
                        </div>
                      </div>
                    ))}

                    {comments.length > 0 && (
                      <div className="pt-2 space-y-1">
                        {comments.map((c) => (
                          <div
                            key={c.id}
                            className={`rounded-lg border px-3 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                              c.flagged
                                ? 'border-rose-500/35 bg-rose-950/25 text-rose-100'
                                : 'border-slate-800 bg-slate-900 text-slate-300'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              {c.flagged && <Flag className="h-3 w-3 text-rose-400 shrink-0" />}
                              <strong className="text-white">{c.author}:</strong>
                              <span>{c.message}</span>
                            </div>
                            <span className="font-mono text-[10px] text-slate-400">
                              {formatDateTime(c.createdAt)}
                              {c.resolved && c.resolvedBy ? ` • Resolved by ${c.resolvedBy}` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {/* Google Drive Backups (Work / Pulls Backup) */}
          <div className="rounded-2xl border border-sky-500/35 bg-sky-950/20 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
                Google Drive Backups (Work / Pulls Backup)
              </div>
              {driveConfigured ? (
                <button
                  type="button"
                  disabled={driveBusy}
                  onClick={handleBackupToDriveNow}
                  className="inline-flex items-center gap-1 rounded-lg bg-sky-500/20 border border-sky-400/40 hover:bg-sky-500/30 px-2.5 py-1 text-[11px] font-bold text-sky-200"
                >
                  <CloudUpload className="h-3 w-3" />
                  Sync Backup to Drive Now
                </button>
              ) : (
                <span className="text-[11px] text-slate-400">
                  Configure under Settings → Google Drive to enable automatic Drive backups &amp; 1-click restore.
                </span>
              )}
            </div>

            {driveConfigured && driveFiles.length === 0 && (
              <p className="text-xs text-slate-400">
                Connected to Google Drive! Click “Sync Backup to Drive Now” to save your first backup.
              </p>
            )}

            {driveFiles.length > 0 && (
              <div className="space-y-1.5">
                {driveFiles.slice(0, 12).map((f) => {
                  const isJson = f.name.toLowerCase().endsWith('.json');
                  return (
                    <div
                      key={f.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-white truncate">{f.name}</div>
                        <div className="text-[11px] text-slate-400">
                          {formatDateTime(f.modifiedAt)} • {(f.sizeBytes / 1024).toFixed(1)} KB
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isJson && (
                          <button
                            type="button"
                            disabled={driveBusy}
                            onClick={() => handleRestoreFromDrive(f)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 px-2.5 py-1 text-[11px] font-extrabold text-slate-950"
                          >
                            <CloudDownload className="h-3 w-3" />
                            Restore from Drive
                          </button>
                        )}
                        <a
                          href={f.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-sky-300"
                        >
                          Open in Drive
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Automated Server Daily Snapshots Footer */}
          {snapshots.length > 0 && (
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                Automatic Daily Server Snapshots (Saved on Railway /data/backups)
              </div>
              <div className="flex flex-wrap gap-2">
                {snapshots.map((snap) => (
                  <a
                    key={snap.filename}
                    href={`/api/backup/snapshots/${encodeURIComponent(snap.filename)}${pinQuery}`}
                    download={snap.filename}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 px-2.5 py-1.5 font-mono text-[11px] text-sky-300"
                  >
                    <Download className="h-3 w-3" />
                    {snap.filename.replace('pullboard-backup-', '').replace('.json', '')} (
                    {(snap.sizeBytes / 1024).toFixed(1)} KB)
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
