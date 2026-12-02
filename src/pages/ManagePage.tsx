import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  Copy,
  DatabaseBackup,
  Edit3,
  ExternalLink,
  Flag,
  Globe,
  Home,
  Inbox,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Split,
  StickyNote,
  Trash2,
  Truck,
  Tv,
  User,
  UserCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { DEPARTMENT_MAP, DEPARTMENTS, STATUSES } from '../../shared/departments';
import type {
  CreatePullSheetInput,
  DepartmentId,
  PullSheet,
  PullStatus,
} from '../../shared/types';
import { usePullBoard } from '../hooks/usePullBoard';
import { getLoadOutTiming } from '../utils/time';
import { PullEditorModal } from '../components/PullEditorModal';
import { KeepImportModal } from '../components/KeepImportModal';
import { SettingsModal } from '../components/SettingsModal';
import { CrewSignInModal } from '../components/CrewSignInModal';
import { ActivityLogModal } from '../components/ActivityLogModal';
import { AuditRecordsModal } from '../components/AuditRecordsModal';
import {
  GlobalEventModal,
  getEventGroupKey,
  groupPullsByEvent,
} from '../components/GlobalEventModal';

export function ManagePage() {
  const {
    pulls,
    activity,
    knownCrewNames,
    crewName,
    setCrewName,
    shopPin,
    authChecked,
    pinEnabled,
    pinAuthorized,
    verifyAndSavePin,
    settings,
    connected,
    createPull,
    updatePull,
    toggleItem,
    duplicatePull,
    autoSplitPull,
    deletePull,
    updateEventGlobal,
    deleteEventGlobal,
    addComment,
    resolveComment,
    deleteComment,
    archivePull,
    archiveEventGlobal,
    fetchAllRecords,
    restoreBackupJson,
    clearActivity,
    parseKeepText,
    updateBoardSettings,
    seedDemo,
    clearAllPulls,
    testRentman,
    syncRentman,
    syncDriveInbox,
  } = usePullBoard();

  const [searchParams, setSearchParams] = useSearchParams();
  const initialDeptParam = searchParams.get('dept');
  const initialDept: DepartmentId | 'all' =
    initialDeptParam && initialDeptParam in DEPARTMENT_MAP
      ? (initialDeptParam as DepartmentId)
      : 'all';

  const [deptFilter, setDeptFilterState] = useState<DepartmentId | 'all'>(initialDept);
  const [statusFilter, setStatusFilter] = useState<PullStatus | 'active' | 'flagged' | 'all'>('active');
  const [search, setSearch] = useState('');
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [postingCommentId, setPostingCommentId] = useState<string | null>(null);

  useEffect(() => {
    const param = searchParams.get('dept');
    if (param && param in DEPARTMENT_MAP) {
      setDeptFilterState(param as DepartmentId);
    } else if (!param) {
      setDeptFilterState('all');
    }
  }, [searchParams]);

  const setDeptFilter = (next: DepartmentId | 'all') => {
    setDeptFilterState(next);
    const updated = new URLSearchParams(searchParams);
    if (next === 'all') updated.delete('dept');
    else updated.set('dept', next);
    setSearchParams(updated, { replace: true });
  };

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPull, setEditingPull] = useState<PullSheet | null>(null);
  const [keepOpen, setKeepOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [recordsOpen, setRecordsOpen] = useState(false);
  const [switchUserOpen, setSwitchUserOpen] = useState(false);
  const [globalEventsOpen, setGlobalEventsOpen] = useState(false);
  const [globalEventKey, setGlobalEventKey] = useState<string | null>(null);
  const [syncingInbox, setSyncingInbox] = useState(false);
  const [inboxNotice, setInboxNotice] = useState<{ ok: boolean; message: string } | null>(null);

  const handleSyncDriveInbox = async () => {
    setSyncingInbox(true);
    setInboxNotice(null);
    try {
      const res = await syncDriveInbox();
      setInboxNotice({ ok: res.ok, message: res.message });
    } catch {
      setInboxNotice({ ok: false, message: 'Failed to check Google Drive Inbox.' });
    } finally {
      setSyncingInbox(false);
    }
  };

  const groupedEvents = useMemo(() => groupPullsByEvent(pulls), [pulls]);
  const eventDeptCountByKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const ev of groupedEvents) {
      map.set(ev.key, ev.sheets.length);
    }
    return map;
  }, [groupedEvents]);

  const openFlags = useMemo(() => {
    const list: Array<{
      sheet: PullSheet;
      comment: NonNullable<PullSheet['comments']>[number];
    }> = [];
    for (const sheet of pulls) {
      for (const comment of sheet.comments || []) {
        if (comment.flagged && !comment.resolved) {
          list.push({ sheet, comment });
        }
      }
    }
    return list.sort(
      (a, b) => Date.parse(b.comment.createdAt) - Date.parse(a.comment.createdAt)
    );
  }, [pulls]);

  const submitFloorComment = async (sheetId: string, flagged: boolean) => {
    const text = (commentDrafts[sheetId] || '').trim();
    if (!text) return;
    setPostingCommentId(sheetId);
    try {
      await addComment(sheetId, text, flagged);
      setCommentDrafts((prev) => ({ ...prev, [sheetId]: '' }));
    } finally {
      setPostingCommentId(null);
    }
  };

  const filteredPulls = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...pulls]
      .filter((p) => {
        if (deptFilter !== 'all' && p.department !== deptFilter) return false;
        if (statusFilter === 'active' && p.status === 'loaded') return false;
        if (statusFilter === 'flagged') {
          const hasFlag = (p.comments || []).some((c) => c.flagged && !c.resolved);
          if (!hasFlag) return false;
        } else if (
          statusFilter !== 'active' &&
          statusFilter !== 'all' &&
          p.status !== statusFilter
        ) {
          return false;
        }
        if (q) {
          const hay = [
            p.jobName,
            p.jobNumber,
            p.clientName,
            p.assignedTo,
            p.dockBay,
            p.notes,
            ...p.items.map((i) => i.name),
            ...(p.comments || []).map((c) => `${c.author} ${c.message}`),
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => Date.parse(a.loadOutAt) - Date.parse(b.loadOutAt));
  }, [pulls, deptFilter, statusFilter, search]);

  const deptCounts = useMemo(() => {
    const map: Record<string, number> = { all: 0 };
    for (const d of DEPARTMENTS) map[d.id] = 0;
    for (const p of pulls) {
      if (p.status !== 'loaded') {
        map.all += 1;
        map[p.department] = (map[p.department] || 0) + 1;
      }
    }
    return map;
  }, [pulls]);

  const handleSavePull = async (data: CreatePullSheetInput, existingId?: string) => {
    if (existingId) {
      await updatePull(existingId, data);
    } else {
      await createPull(data);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Sticky Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white"
              title="Back to TV Hub"
            >
              <Home className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-black tracking-tight text-white">
                  Floor & Dispatch Manager
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    connected
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  }`}
                >
                  {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                  {connected ? 'TVs Synced' : 'Offline'}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Check off items or update stages here — warehouse TVs update automatically.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {crewName && (
              <button
                onClick={() => setSwitchUserOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-2 text-xs font-bold text-emerald-200"
                title="Switch crew member"
              >
                <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>{crewName}</span>
                <span className="text-[10px] text-emerald-400/80 underline ml-0.5">Switch</span>
              </button>
            )}
            <button
              onClick={() => {
                setGlobalEventKey(null);
                setGlobalEventsOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/15 hover:bg-indigo-500/25 px-3 py-2 text-xs sm:text-sm font-bold text-indigo-200"
              title="Edit show details globally across all departments"
            >
              <Globe className="h-4 w-4 text-indigo-300" />
              <span>Events</span>
              {groupedEvents.filter((e) => !e.allLoaded).length > 0 && (
                <span className="rounded-md bg-indigo-500/25 px-1.5 py-0.5 font-mono text-[10px] text-indigo-200">
                  {groupedEvents.filter((e) => !e.allLoaded).length}
                </span>
              )}
            </button>
            <button
              onClick={() => setRecordsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-2 text-xs sm:text-sm font-bold text-emerald-200"
              title="Search archived pull records, export CSVs, and download backups"
            >
              <DatabaseBackup className="h-4 w-4 text-emerald-400" />
              <span className="hidden sm:inline">Records</span>
            </button>
            <button
              onClick={() => setActivityOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 px-3 py-2 text-xs sm:text-sm font-bold text-slate-200"
              title="View crew pull activity log"
            >
              <Activity className="h-4 w-4 text-sky-400" />
              <span className="hidden sm:inline">Activity</span>
              {activity.length > 0 && (
                <span className="rounded-md bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                  {activity.length}
                </span>
              )}
            </button>
            {settings.googleDrive?.webAppUrl && (
              <button
                onClick={handleSyncDriveInbox}
                disabled={syncingInbox}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-50 px-3 py-2 text-xs sm:text-sm font-bold text-emerald-200"
                title="Import new pull sheets from Google Drive (Work / Pull Sheets Inbox)"
              >
                {syncingInbox ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <Inbox className="h-4 w-4 text-emerald-300" />
                )}
                <span className="hidden md:inline">
                  {syncingInbox ? 'Checking Inbox...' : 'Sync Drive Inbox'}
                </span>
              </button>
            )}
            <button
              onClick={() => setKeepOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 px-3.5 py-2 text-xs sm:text-sm font-bold text-amber-200"
            >
              <ClipboardPaste className="h-4 w-4" />
              Paste from Keep
            </button>
            <button
              onClick={() => {
                setEditingPull(null);
                setEditorOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 px-3.5 py-2 text-xs sm:text-sm font-extrabold text-slate-950"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              New Pull Sheet
            </button>
            <Link
              to={deptFilter === 'all' ? '/tv/all' : `/tv/${deptFilter}`}
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 px-3 py-2 text-xs sm:text-sm font-bold text-slate-200"
            >
              <Tv className="h-4 w-4 text-sky-400" />
              <span className="hidden sm:inline">Open TV</span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
            </Link>
            <button
              onClick={() => setSettingsOpen(true)}
              className="rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 p-2 text-slate-300 hover:text-white"
              title="Board Settings & Rentman Sync"
            >
              <Settings className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-5 space-y-5">
        {inboxNotice && (
          <div
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-semibold ${
              inboxNotice.ok
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                : 'border-rose-500/40 bg-rose-500/15 text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <Inbox className="h-4 w-4 shrink-0" />
              <span>{inboxNotice.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setInboxNotice(null)}
              className="rounded-lg px-2 py-0.5 text-[11px] font-bold hover:bg-black/20"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Live Manager Flag Alert Banner */}
        {openFlags.length > 0 && (
          <section className="rounded-2xl border border-rose-500/60 bg-rose-950/35 p-4 space-y-3 shadow-lg shadow-rose-950/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-rose-200">
                <Flag className="h-5 w-5 text-rose-400" />
                <h2 className="text-sm sm:text-base font-black uppercase tracking-wider">
                  {openFlags.length} Floor Flag{openFlags.length === 1 ? '' : 's'} — Manager Attention Needed
                </h2>
              </div>
              <button
                onClick={() => setStatusFilter(statusFilter === 'flagged' ? 'active' : 'flagged')}
                className="rounded-lg border border-rose-400/40 bg-rose-500/20 hover:bg-rose-500/30 px-2.5 py-1 text-xs font-bold text-rose-100"
              >
                {statusFilter === 'flagged' ? 'Show All Active' : 'Filter Flagged Cards'}
              </button>
            </div>

            <div className="space-y-2">
              {openFlags.map(({ sheet, comment }) => {
                const dept = DEPARTMENT_MAP[sheet.department];
                return (
                  <div
                    key={comment.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-slate-950/80 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-extrabold ${dept.badgeBg} ${dept.badgeText}`}
                        >
                          {dept.name}
                        </span>
                        <span className="font-extrabold text-white">{sheet.jobName}</span>
                        <span className="text-slate-500">•</span>
                        <span className="font-bold text-rose-300">{comment.author}</span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {new Date(comment.createdAt).toLocaleTimeString([], {
                            hour: 'numeric',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-rose-100">{comment.message}</p>
                    </div>
                    <button
                      onClick={() => resolveComment(sheet.id, comment.id, true)}
                      className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-xs font-extrabold text-slate-950"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Resolve Flag
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Department Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setDeptFilter('all')}
            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-extrabold transition-colors ${
              deptFilter === 'all'
                ? 'border-white bg-white text-slate-950'
                : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            All Departments
            <span className="rounded-md bg-black/20 px-1.5 py-0.5 font-mono text-[11px]">
              {deptCounts.all}
            </span>
          </button>

          {DEPARTMENTS.map((d) => {
            const active = deptFilter === d.id;
            return (
              <button
                key={d.id}
                onClick={() => setDeptFilter(d.id)}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-extrabold transition-colors ${
                  active
                    ? `${d.badgeBg} ${d.badgeText}`
                    : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span className={`h-2.5 w-2.5 rounded-full ${d.dotBg}`} />
                {d.name}
                <span className="rounded-md bg-black/25 px-1.5 py-0.5 font-mono text-[11px]">
                  {deptCounts[d.id] || 0}
                </span>
              </button>
            );
          })}
        </div>

        {/* Stage Filter & Search */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'active', label: 'Active (Open)' },
                ...(openFlags.length > 0
                  ? [{ id: 'flagged' as const, label: `🚩 Flagged (${openFlags.length})` }]
                  : []),
                { id: 'to_pull', label: 'To Pull' },
                { id: 'pulling', label: 'Pulling' },
                { id: 'prepped', label: 'QC / Prepped' },
                { id: 'loaded', label: 'Loaded' },
                { id: 'all', label: 'All Stages' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                onClick={() => setStatusFilter(opt.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  statusFilter === opt.id
                    ? 'bg-sky-500/20 text-sky-200 border border-sky-400/40'
                    : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search show, gear, tech, bay..."
              className="w-full rounded-xl border border-slate-800 bg-slate-900 pl-9 pr-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Pull Sheets Grid */}
        {filteredPulls.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-12 text-center">
            <p className="text-lg font-bold text-slate-300">No pull sheets match this view.</p>
            <p className="text-sm text-slate-500 mt-1">
              Create a new pull sheet or paste a checklist from Google Keep to get started.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                onClick={() => setKeepOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 px-4 py-2 text-sm font-extrabold text-slate-950"
              >
                <ClipboardPaste className="h-4 w-4" />
                Paste from Google Keep
              </button>
              <button
                onClick={() => {
                  setEditingPull(null);
                  setEditorOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 px-4 py-2 text-sm font-extrabold text-slate-950"
              >
                <Plus className="h-4 w-4" />
                Create Pull Sheet
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredPulls.map((pull) => {
              const dept = DEPARTMENT_MAP[pull.department];
              const timing = getLoadOutTiming(pull);
              const pulledCount = pull.items.filter((i) => i.pulled).length;
              const pct = pull.items.length
                ? Math.round((pulledCount / pull.items.length) * 100)
                : 0;
              const cardComments = pull.comments || [];
              const cardOpenFlags = cardComments.filter((c) => c.flagged && !c.resolved);

              return (
                <div
                  key={pull.id}
                  className={`flex flex-col rounded-2xl border bg-slate-900/90 overflow-hidden shadow-lg ${
                    cardOpenFlags.length > 0
                      ? 'border-rose-500/70 shadow-rose-950/30'
                      : 'border-slate-800'
                  }`}
                >
                  <div className="h-1.5 w-full" style={{ backgroundColor: dept.accentHex }} />

                  {/* Header */}
                  <div className="p-4 border-b border-slate-800/80 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-extrabold ${dept.badgeBg} ${dept.badgeText}`}
                          >
                            <span className={`h-2 w-2 rounded-full ${dept.dotBg}`} />
                            {dept.name}
                          </span>
                          {pull.jobNumber && (
                            <span className="font-mono text-[11px] font-bold text-slate-400 bg-slate-800 px-1.5 py-0.5 rounded">
                              {pull.jobNumber}
                            </span>
                          )}
                          {pull.priority === 'urgent' && pull.status !== 'loaded' && (
                            <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 border border-rose-500/50 px-1.5 py-0.5 text-[11px] font-extrabold text-rose-200">
                              <AlertTriangle className="h-3 w-3" />
                              URGENT
                            </span>
                          )}
                          {cardOpenFlags.length > 0 && (
                            <span className="inline-flex items-center gap-1 rounded bg-rose-500 px-2 py-0.5 text-[11px] font-black text-white">
                              <Flag className="h-3 w-3" />
                              {cardOpenFlags.length} FLAG{cardOpenFlags.length === 1 ? '' : 'S'}
                            </span>
                          )}
                          {pull.source === 'keep_import' && (
                            <span className="rounded bg-amber-500/15 border border-amber-500/30 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                              KEEP
                            </span>
                          )}
                          {pull.source === 'rentman' && (
                            <span className="rounded bg-indigo-500/20 border border-indigo-400/40 px-1.5 py-0.5 text-[10px] font-bold text-indigo-300">
                              RENTMAN
                            </span>
                          )}
                        </div>
                        <h3 className="text-base sm:text-lg font-extrabold text-white leading-snug">
                          {pull.jobName}
                        </h3>
                      </div>

                      {/* Card Actions */}
                      <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
                        {(eventDeptCountByKey.get(getEventGroupKey(pull)) || 1) > 1 && (
                          <button
                            onClick={() => {
                              setGlobalEventKey(getEventGroupKey(pull));
                              setGlobalEventsOpen(true);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 hover:bg-indigo-500/25 px-2 py-1 text-[11px] font-bold text-indigo-200"
                            title="Edit this event globally across all departments"
                          >
                            <Globe className="h-3.5 w-3.5" />
                            Edit All ({eventDeptCountByKey.get(getEventGroupKey(pull))})
                          </button>
                        )}
                        <button
                          onClick={async () => {
                            if (
                              window.confirm(
                                `Auto-sort "${pull.jobName}" items into their matching department TVs?`
                              )
                            ) {
                              await autoSplitPull(pull.id);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 px-2 py-1 text-[11px] font-bold text-sky-300"
                          title="Auto-sort items into their matching department TVs"
                        >
                          <Split className="h-3.5 w-3.5" />
                          Auto-Split
                        </button>
                        <button
                          onClick={() => {
                            setEditingPull(pull);
                            setEditorOpen(true);
                          }}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                          title="Edit pull sheet"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => duplicatePull(pull.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-sky-300"
                          title="Duplicate as template"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => {
                            if (
                              window.confirm(
                                `Archive "${pull.jobName}"? It will clear from TVs while keeping full pull records & crew history searchable.`
                              )
                            ) {
                              archivePull(pull.id, true);
                            }
                          }}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-amber-500/15 hover:text-amber-300"
                          title="Archive sheet (keeps permanent audit record)"
                        >
                          <Archive className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => {
                            if (window.confirm(`Permanently delete "${pull.jobName}"? (Use Archive to keep records.)`)) {
                              deletePull(pull.id);
                            }
                          }}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                          title="Delete pull sheet"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Schedule & Logistics */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
                      <span
                        className={`inline-flex items-center gap-1 font-mono font-bold px-2 py-0.5 rounded ${
                          timing.urgency === 'overdue'
                            ? 'bg-rose-500 text-white'
                            : timing.urgency === 'soon'
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-slate-800 text-slate-200'
                        }`}
                      >
                        <Clock className="h-3 w-3" />
                        {timing.countdownLabel}
                      </span>
                      <span>{timing.formattedDateTime}</span>
                      {pull.dockBay && (
                        <span className="inline-flex items-center gap-1 text-slate-300">
                          <Truck className="h-3.5 w-3.5 text-slate-500" />
                          {pull.dockBay}
                        </span>
                      )}
                      {pull.assignedTo && (
                        <span className="inline-flex items-center gap-1 text-slate-300">
                          <User className="h-3.5 w-3.5 text-slate-500" />
                          {pull.assignedTo}
                        </span>
                      )}
                    </div>

                    {/* One-Tap Stage Selector */}
                    <div className="grid grid-cols-4 gap-1.5 pt-1">
                      {STATUSES.map((st) => {
                        const active = pull.status === st.id;
                        return (
                          <button
                            key={st.id}
                            onClick={() => updatePull(pull.id, { status: st.id })}
                            className={`rounded-lg border px-2 py-1.5 text-[11px] font-extrabold transition-all ${
                              active
                                ? st.pillClass
                                : 'border-slate-800 bg-slate-950/60 text-slate-500 hover:bg-slate-800 hover:text-slate-200'
                            }`}
                          >
                            {st.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Progress Bar */}
                    <div className="flex items-center gap-2.5 pt-0.5">
                      <div className="h-2 flex-1 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: pct === 100 ? '#10b981' : dept.accentHex,
                          }}
                        />
                      </div>
                      <span className="font-mono text-xs font-bold text-slate-300 tabular-nums">
                        {pulledCount}/{pull.items.length} ({pct}%)
                      </span>
                    </div>
                  </div>

                  {/* Interactive Tap-to-Check Equipment List */}
                  <div className="p-3.5 space-y-1.5 flex-1">
                    {pull.items.length === 0 ? (
                      <p className="text-xs text-slate-500 italic px-1 py-2">
                        No items yet — click Edit to add equipment.
                      </p>
                    ) : (
                      pull.items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => toggleItem(pull.id, item.id)}
                          className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors ${
                            item.pulled
                              ? 'bg-emerald-950/30 text-slate-500 hover:bg-emerald-950/50'
                              : 'bg-slate-800/50 text-slate-100 hover:bg-slate-800'
                          }`}
                        >
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                              item.pulled
                                ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400'
                                : 'border-slate-500 bg-slate-950'
                            }`}
                          >
                            {item.pulled && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                          </span>
                          <span
                            className={`font-mono text-xs font-extrabold px-1.5 py-0.5 rounded shrink-0 ${
                              item.pulled
                                ? 'bg-slate-800 text-slate-500'
                                : 'bg-slate-950 text-white border border-slate-700'
                            }`}
                          >
                            {item.quantity}x
                          </span>
                          <span
                            className={`text-sm font-semibold flex-1 ${
                              item.pulled ? 'line-through text-slate-500' : 'text-slate-100'
                            }`}
                          >
                            {item.name}
                          </span>
                          {item.pulled && item.pulledBy && (
                            <span className="shrink-0 inline-flex items-center gap-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                              ✓ {item.pulledBy}
                              {item.pulledAt && (
                                <span className="font-mono text-[10px] text-emerald-300/75">
                                  {new Date(item.pulledAt).toLocaleTimeString([], {
                                    hour: 'numeric',
                                    minute: '2-digit',
                                  })}
                                </span>
                              )}
                            </span>
                          )}
                        </button>
                      ))
                    )}
                  </div>

                  {pull.notes && (
                    <div className="mx-3.5 mb-3 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 flex items-start gap-2">
                      <StickyNote className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                      <p className="text-xs font-medium text-amber-100">{pull.notes}</p>
                    </div>
                  )}

                  {/* Floor Crew Comments & Manager Flag Section */}
                  <div className="border-t border-slate-800/90 bg-slate-950/50 p-3.5 space-y-2.5">
                    {cardComments.length > 0 && (
                      <div className="space-y-1.5">
                        {cardComments.map((c) => {
                          const isOpenFlag = c.flagged && !c.resolved;
                          return (
                            <div
                              key={c.id}
                              className={`rounded-xl border px-3 py-2 text-xs ${
                                isOpenFlag
                                  ? 'border-rose-500/50 bg-rose-500/12 text-rose-100'
                                  : c.flagged && c.resolved
                                    ? 'border-emerald-500/30 bg-emerald-950/25 text-slate-400'
                                    : 'border-slate-800 bg-slate-900/90 text-slate-200'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 mb-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-extrabold text-white">{c.author}</span>
                                  <span className="font-mono text-[10px] text-slate-400">
                                    {new Date(c.createdAt).toLocaleTimeString([], {
                                      hour: 'numeric',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                  {isOpenFlag && (
                                    <span className="inline-flex items-center gap-0.5 rounded bg-rose-500 px-1.5 py-0.5 text-[10px] font-black text-white">
                                      <Flag className="h-2.5 w-2.5" />
                                      FLAGGED
                                    </span>
                                  )}
                                  {c.flagged && c.resolved && (
                                    <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/20 border border-emerald-500/35 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                      ✓ Resolved{c.resolvedBy ? ` by ${c.resolvedBy}` : ''}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  {isOpenFlag && (
                                    <button
                                      type="button"
                                      onClick={() => resolveComment(pull.id, c.id, true)}
                                      className="rounded-md bg-emerald-500 hover:bg-emerald-400 px-2 py-0.5 text-[10px] font-extrabold text-slate-950"
                                    >
                                      Resolve
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => deleteComment(pull.id, c.id)}
                                    className="rounded p-0.5 text-slate-500 hover:text-rose-400"
                                    title="Delete comment"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                              <p className="leading-snug">{c.message}</p>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Quick Phone Input to Add Floor Note or Flag Manager */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5">
                      <div className="relative flex-1">
                        <MessageSquarePlus className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
                        <input
                          value={commentDrafts[pull.id] || ''}
                          onChange={(e) =>
                            setCommentDrafts((prev) => ({ ...prev, [pull.id]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && (commentDrafts[pull.id] || '').trim()) {
                              e.preventDefault();
                              submitFloorComment(pull.id, true);
                            }
                          }}
                          placeholder="Report shortage, swap, or pull note (e.g., short 2x 25' DMX)..."
                          className="w-full rounded-xl border border-slate-800 bg-slate-900 pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                        />
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={
                            postingCommentId === pull.id || !(commentDrafts[pull.id] || '').trim()
                          }
                          onClick={() => submitFloorComment(pull.id, false)}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-2.5 py-2 text-xs font-bold text-slate-200"
                          title="Add normal note"
                        >
                          <Send className="h-3.5 w-3.5" />
                          Note
                        </button>
                        <button
                          type="button"
                          disabled={
                            postingCommentId === pull.id || !(commentDrafts[pull.id] || '').trim()
                          }
                          onClick={() => submitFloorComment(pull.id, true)}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1 rounded-xl bg-rose-500 hover:bg-rose-400 disabled:opacity-40 px-3 py-2 text-xs font-extrabold text-white"
                          title="Post shortage/issue to TV Notification Bar & Manager Dashboard"
                        >
                          <Flag className="h-3.5 w-3.5" />
                          Flag Shortage
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {editorOpen && (
        <PullEditorModal
          initial={editingPull}
          defaultDepartment={deptFilter === 'all' ? 'audio' : deptFilter}
          onClose={() => setEditorOpen(false)}
          onSave={handleSavePull}
        />
      )}

      {keepOpen && (
        <KeepImportModal
          defaultDepartment={deptFilter === 'all' ? 'audio' : deptFilter}
          onParse={parseKeepText}
          onCreate={createPull}
          onClose={() => setKeepOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          shopPin={shopPin}
          onUpdateSettings={updateBoardSettings}
          onParseKeep={parseKeepText}
          onTestRentman={testRentman}
          onSyncRentman={syncRentman}
          onSeedDemo={seedDemo}
          onClearAll={clearAllPulls}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {activityOpen && (
        <ActivityLogModal
          activity={activity}
          onClearActivity={clearActivity}
          onClose={() => setActivityOpen(false)}
        />
      )}

      {recordsOpen && (
        <AuditRecordsModal
          shopPin={shopPin}
          fetchAllRecords={fetchAllRecords}
          onArchivePull={archivePull}
          onRestoreBackup={restoreBackupJson}
          onClose={() => setRecordsOpen(false)}
        />
      )}

      {globalEventsOpen && (
        <GlobalEventModal
          pulls={pulls}
          initialEventKey={globalEventKey}
          onUpdateGlobal={updateEventGlobal}
          onArchiveGlobal={archiveEventGlobal}
          onDeleteGlobal={deleteEventGlobal}
          onClose={() => {
            setGlobalEventsOpen(false);
            setGlobalEventKey(null);
          }}
        />
      )}

      {authChecked && ((pinEnabled && !pinAuthorized) || !crewName || switchUserOpen) && (
        <CrewSignInModal
          currentName={crewName}
          knownCrewNames={knownCrewNames}
          department={deptFilter}
          requireName={true}
          requirePin={pinEnabled && !pinAuthorized}
          allowCancel={Boolean(crewName) && (!pinEnabled || pinAuthorized)}
          onVerifyPin={verifyAndSavePin}
          onConfirm={(enteredName) => {
            setCrewName(enteredName);
            setSwitchUserOpen(false);
          }}
          onClose={() => setSwitchUserOpen(false)}
        />
      )}
    </div>
  );
}
