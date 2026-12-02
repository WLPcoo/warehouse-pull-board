import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardList,
  ClipboardPaste,
  Copy,
  DatabaseBackup,
  Download,
  ExternalLink,
  Flag,
  Layers,
  Printer,
  QrCode,
  RefreshCw,
  Settings,
  Tv,
  Wifi,
  X,
} from 'lucide-react';
import { DEPARTMENT_MAP, DEPARTMENTS } from '../../shared/departments';
import type { DepartmentId } from '../../shared/types';
import { usePullBoard } from '../hooks/usePullBoard';
import { KeepImportModal } from '../components/KeepImportModal';
import { SettingsModal } from '../components/SettingsModal';
import { ActivityLogModal } from '../components/ActivityLogModal';
import { CrewSignInModal } from '../components/CrewSignInModal';
import { AuditRecordsModal } from '../components/AuditRecordsModal';

export function HomePage() {
  const {
    pulls,
    activity,
    knownCrewNames,
    crewName,
    shopPin,
    authChecked,
    pinEnabled,
    pinAuthorized,
    verifyAndSavePin,
    settings,
    networkInfo,
    connected,
    createPull,
    resolveComment,
    archivePull,
    fetchAllRecords,
    restoreBackupJson,
    clearActivity,
    parseKeepText,
    updateBoardSettings,
    seedDemo,
    clearAllPulls,
    testRentman,
    syncRentman,
  } = usePullBoard();

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [customDepts, setCustomDepts] = useState<DepartmentId[]>(['audio', 'lighting']);
  const [customRotate, setCustomRotate] = useState(true);
  const [keepOpen, setKeepOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [recordsOpen, setRecordsOpen] = useState(false);
  const [qrDept, setQrDept] = useState<DepartmentId | null>(null);

  const baseTvOrigin = useMemo(() => {
    if (networkInfo && networkInfo.addresses.length > 0) {
      const port = window.location.port || String(networkInfo.port);
      return `http://${networkInfo.addresses[0]}:${port}`;
    }
    return window.location.origin;
  }, [networkInfo]);

  const copyUrl = async (id: string, path: string) => {
    const full = `${baseTvOrigin}${path}`;
    try {
      await navigator.clipboard.writeText(full);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      window.prompt('Copy this TV URL:', full);
    }
  };

  const statsByDept = useMemo(() => {
    const now = Date.now();
    const map: Record<
      DepartmentId,
      { active: number; pulling: number; prepped: number; overdue: number }
    > = {
      audio: { active: 0, pulling: 0, prepped: 0, overdue: 0 },
      lighting: { active: 0, pulling: 0, prepped: 0, overdue: 0 },
      video: { active: 0, pulling: 0, prepped: 0, overdue: 0 },
      'staging-rigging': { active: 0, pulling: 0, prepped: 0, overdue: 0 },
      'power-cable': { active: 0, pulling: 0, prepped: 0, overdue: 0 },
      backline: { active: 0, pulling: 0, prepped: 0, overdue: 0 },
      trucking: { active: 0, pulling: 0, prepped: 0, overdue: 0 },
    };

    for (const p of pulls) {
      const bucket = map[p.department];
      if (!bucket || p.status === 'loaded') continue;
      bucket.active += 1;
      if (p.status === 'pulling') bucket.pulling += 1;
      if (p.status === 'prepped') bucket.prepped += 1;
      if (Date.parse(p.loadOutAt) < now) bucket.overdue += 1;
    }
    return map;
  }, [pulls]);

  const openFlags = useMemo(() => {
    const list: Array<{
      sheet: (typeof pulls)[number];
      comment: NonNullable<(typeof pulls)[number]['comments']>[number];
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

  const toggleCustomDept = (id: DepartmentId) => {
    setCustomDepts((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((d) => d !== id)
          : prev
        : [...prev, id]
    );
  };

  const customUrl = `/tv/all?depts=${customDepts.join(',')}${customRotate ? '&mode=rotate' : ''}`;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="border-b border-slate-800/90 bg-gradient-to-b from-slate-900 to-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src="/company-logo.png"
              alt="Company Logo"
              className="h-12 w-auto object-contain select-none"
            />
            <div>
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-extrabold tracking-[0.2em] text-sky-400 uppercase">
                  {settings.warehouseName}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    connected
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  <Wifi className="h-3 w-3" />
                  {connected ? 'Live Sync Active' : 'Connecting...'}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                Warehouse Pull Board Hub
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => setKeepOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 px-4 py-2.5 text-sm font-bold text-amber-200"
            >
              <ClipboardPaste className="h-4 w-4" />
              Paste from Google Keep
            </button>
            <Link
              to="/manage"
              className="inline-flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 px-4 py-2.5 text-sm font-extrabold text-slate-950"
            >
              <ClipboardList className="h-4 w-4" />
              Open Floor Manager
            </Link>
            <button
              onClick={() => setRecordsOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 px-3.5 py-2.5 text-sm font-bold text-emerald-200"
            >
              <DatabaseBackup className="h-4 w-4 text-emerald-400" />
              Records &amp; Backup
            </button>
            <button
              onClick={() => setActivityOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 px-3.5 py-2.5 text-sm font-bold text-slate-200"
            >
              <Activity className="h-4 w-4 text-sky-400" />
              Crew Log
              {activity.length > 0 && (
                <span className="rounded-md bg-sky-500/20 px-1.5 py-0.5 font-mono text-xs text-sky-300">
                  {activity.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 px-3.5 py-2.5 text-sm font-bold text-slate-200"
            >
              <Settings className="h-4 w-4" />
              Settings & Rentman
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-8 space-y-8">
        {/* Live Crew Flag Alert Banner on Manager Hub */}
        {openFlags.length > 0 && (
          <section className="rounded-2xl border border-rose-500/60 bg-rose-950/35 p-4 sm:p-5 space-y-3 shadow-lg shadow-rose-950/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-rose-200">
                <Flag className="h-5 w-5 text-rose-400" />
                <h2 className="text-sm sm:text-base font-black uppercase tracking-wider">
                  {openFlags.length} Active Floor Flag{openFlags.length === 1 ? '' : 's'} — Needs Manager Review
                </h2>
              </div>
              <Link
                to="/manage"
                className="rounded-lg border border-rose-400/40 bg-rose-500/20 hover:bg-rose-500/30 px-3 py-1 text-xs font-bold text-rose-100"
              >
                Open in Floor Manager →
              </Link>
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
                      </div>
                      <p className="text-sm font-semibold text-rose-100">{comment.message}</p>
                    </div>
                    <button
                      onClick={() => resolveComment(sheet.id, comment.id, true)}
                      className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-xs font-extrabold text-slate-950"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Resolve
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* LAN TV Setup Banner */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-extrabold text-white uppercase tracking-wider">
              Loading onto Warehouse TVs
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Open any department URL below in your Smart TV browser, Fire Stick (Silk), Raspberry
              Pi, or mini-PC on the same Wi-Fi/LAN. Every TV stays synced automatically.
            </p>
          </div>
          <div className="shrink-0 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 font-mono text-xs text-sky-300">
            Base LAN URL: <span className="font-bold text-white">{baseTvOrigin}</span>
          </div>
        </section>

        {/* Native Roku TV Channel Banner */}
        <section className="rounded-2xl border border-purple-500/35 bg-gradient-to-r from-purple-950/40 via-slate-900/90 to-slate-900/90 p-5 space-y-3">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-purple-300">
                <Tv className="h-4 w-4" />
                <span className="text-xs font-extrabold uppercase tracking-wider">
                  Native Roku TV Channel Included
                </span>
              </div>
              <h2 className="text-lg font-extrabold text-white mt-0.5">
                Install Directly on Roku TVs (No Extra Hardware)
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">
                Download <code className="font-mono text-purple-200">roku-pull-board.zip</code> and
                sideload it onto any Roku TV. Each TV remembers its own department when you press{' '}
                <strong className="text-white">OK</strong> on the remote.
              </p>
            </div>
            <a
              href={
                shopPin
                  ? `/api/roku/download?pin=${encodeURIComponent(shopPin)}`
                  : '/api/roku/download'
              }
              download="roku-pull-board.zip"
              className="shrink-0 inline-flex items-center gap-2 rounded-xl bg-purple-500 hover:bg-purple-400 px-4 py-2.5 text-xs sm:text-sm font-extrabold text-white shadow-lg shadow-purple-950/50"
            >
              <Download className="h-4 w-4" />
              Download roku-pull-board.zip
            </a>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-2 border-t border-white/10 text-xs text-slate-300">
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
              <div className="font-extrabold text-purple-300 mb-1">1. Enable Roku Dev Mode</div>
              Remote combo: <span className="font-mono text-white">Home ×3, Up ×2, R, L, R, L, R</span> → Enable Installer &amp; note the TV’s IP.
            </div>
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
              <div className="font-extrabold text-purple-300 mb-1">2. Upload the Zip</div>
              Open <span className="font-mono text-white">http://&lt;roku-tv-ip&gt;</span> in your PC browser (user: <code className="font-mono">rokudev</code>) and install <code className="font-mono">roku-pull-board.zip</code>.
            </div>
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
              <div className="font-extrabold text-purple-300 mb-1">3. Assign Department on TV</div>
              Press <strong className="text-white">OK</strong> to pick that TV’s department, or <strong className="text-white">*</strong> (Options) to update the server URL (<span className="font-mono text-sky-300">{baseTvOrigin}</span>).
            </div>
          </div>
        </section>

        {/* Department TV Cards */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-white">Department TV Displays</h2>
            <span className="text-xs text-slate-400">{DEPARTMENTS.length} Warehouse Departments</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {DEPARTMENTS.map((dept) => {
              const st = statsByDept[dept.id];
              const tvPath = `/tv/${dept.id}`;
              return (
                <div
                  key={dept.id}
                  className="group relative flex flex-col rounded-2xl border border-slate-800 bg-slate-900/90 overflow-hidden hover:border-slate-700 transition-all"
                >
                  <div className="h-1.5 w-full" style={{ backgroundColor: dept.accentHex }} />
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className={`h-3 w-3 rounded-full ${dept.dotBg}`} />
                          <h3 className="text-lg font-extrabold text-white">{dept.name}</h3>
                        </div>
                        {st.overdue > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/20 border border-rose-500/50 px-2 py-0.5 text-[11px] font-extrabold text-rose-200">
                            <AlertTriangle className="h-3 w-3" />
                            {st.overdue} OVERDUE
                          </span>
                        )}
                      </div>

                      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-xl bg-slate-950/80 border border-slate-800 py-2">
                          <div className="font-mono text-xl font-black text-white">{st.active}</div>
                          <div className="text-[10px] font-bold uppercase text-slate-400">
                            Active
                          </div>
                        </div>
                        <div className="rounded-xl bg-slate-950/80 border border-slate-800 py-2">
                          <div className="font-mono text-xl font-black text-sky-300">
                            {st.pulling}
                          </div>
                          <div className="text-[10px] font-bold uppercase text-slate-400">
                            Pulling
                          </div>
                        </div>
                        <div className="rounded-xl bg-slate-950/80 border border-slate-800 py-2">
                          <div className="font-mono text-xl font-black text-emerald-300">
                            {st.prepped}
                          </div>
                          <div className="text-[10px] font-bold uppercase text-slate-400">
                            Prepped
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="rounded-lg bg-slate-950 border border-slate-800/90 px-2.5 py-1.5 font-mono text-[11px] text-slate-400 truncate">
                        {baseTvOrigin}
                        {tvPath}
                      </div>
                      <div className="flex items-center gap-2">
                        <Link
                          to={tvPath}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-2 text-xs font-extrabold text-white transition-colors"
                        >
                          <Tv className="h-3.5 w-3.5" style={{ color: dept.accentHex }} />
                          Launch TV
                          <ExternalLink className="h-3 w-3 text-slate-400" />
                        </Link>
                        <button
                          onClick={() => setQrDept(dept.id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-950 hover:bg-slate-800 px-2.5 py-2 text-xs font-bold text-slate-200"
                          title="Show / Print Phone QR Code for this department"
                        >
                          <QrCode className="h-3.5 w-3.5 text-sky-400" />
                          QR
                        </button>
                        <button
                          onClick={() => copyUrl(dept.id, tvPath)}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-950 hover:bg-slate-800 px-2.5 py-2 text-xs font-bold text-slate-300"
                          title="Copy TV URL"
                        >
                          {copiedId === dept.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* All-Warehouse & Custom Multi-Department TV Builder */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Master All-Warehouse TV */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-sky-300 mb-1">
                <Layers className="h-5 w-5" />
                <span className="text-xs font-extrabold uppercase tracking-wider">
                  Master Warehouse TV
                </span>
              </div>
              <h3 className="text-xl font-extrabold text-white">All-Warehouse Overview</h3>
              <p className="text-sm text-slate-400 mt-1">
                Great for a loading dock or shop-wide display. View every department’s urgent pulls
                on one grid, or auto-rotate through all 6 departments one screen at a time.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                to="/tv/all"
                className="inline-flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 px-4 py-2.5 text-xs font-extrabold text-slate-950"
              >
                <Tv className="h-4 w-4" />
                Launch All-Warehouse Grid
              </Link>
              <Link
                to="/tv/all?mode=rotate"
                className="inline-flex items-center gap-2 rounded-xl border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 px-4 py-2.5 text-xs font-extrabold text-sky-200"
              >
                <RefreshCw className="h-4 w-4" />
                Launch Auto-Rotate TV
              </Link>
            </div>
          </div>

          {/* Custom Shared TV Builder */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-emerald-300 mb-1">
                <Tv className="h-5 w-5" />
                <span className="text-xs font-extrabold uppercase tracking-wider">
                  Shared Zone TV Builder
                </span>
              </div>
              <h3 className="text-xl font-extrabold text-white">Combine Specific Departments</h3>
              <p className="text-xs text-slate-400 mt-1">
                If one TV covers two neighboring zones (e.g., Staging/Rigging + Power/Cable), pick
                them below to generate a dedicated shared URL:
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {DEPARTMENTS.map((d) => {
                  const selected = customDepts.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      onClick={() => toggleCustomDept(d.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                        selected
                          ? `${d.badgeBg} ${d.badgeText}`
                          : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${d.dotBg}`} />
                      {d.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={customRotate}
                  onChange={(e) => setCustomRotate(e.target.checked)}
                  className="h-4 w-4 accent-sky-500"
                />
                Auto-rotate between selected
              </label>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => copyUrl('custom', customUrl)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-950 hover:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-300"
                >
                  {copiedId === 'custom' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy URL
                    </>
                  )}
                </button>
                <Link
                  to={customUrl}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-extrabold text-slate-950"
                >
                  Launch Shared TV
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {keepOpen && (
        <KeepImportModal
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

      {qrDept && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
            <div
              className="h-2 w-full"
              style={{ backgroundColor: DEPARTMENT_MAP[qrDept].accentHex }}
            />
            <div className="p-5 space-y-4 text-center">
              <div className="flex items-center justify-between">
                <img
                  src="/company-logo.png"
                  alt="Company Logo"
                  className="h-9 w-auto object-contain"
                />
                <button
                  onClick={() => setQrDept(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white print:hidden"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div>
                <h3 className="text-2xl font-black text-white">
                  {DEPARTMENT_MAP[qrDept].name} Pull List
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Scan with any phone camera to check off items &amp; edit pull sheets live.
                </p>
              </div>

              <div className="mx-auto inline-flex flex-col items-center rounded-2xl bg-white p-4 shadow-xl">
                <img
                  src={`/api/qr?dept=${encodeURIComponent(qrDept)}`}
                  alt={`${DEPARTMENT_MAP[qrDept].name} QR code`}
                  className="h-56 w-56 block"
                />
                <span className="mt-2 text-xs font-black tracking-wider text-slate-900 uppercase">
                  Scan to Pull • {DEPARTMENT_MAP[qrDept].shortName}
                </span>
              </div>

              <div className="flex items-center justify-center gap-2 pt-2 print:hidden">
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 px-4 py-2 text-xs font-extrabold text-slate-950"
                >
                  <Printer className="h-4 w-4" />
                  Print Bay Sign
                </button>
                <Link
                  to={`/manage?dept=${qrDept}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-4 py-2 text-xs font-bold text-white"
                >
                  Open Manager
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
      {authChecked && pinEnabled && !pinAuthorized && (
        <CrewSignInModal
          currentName={crewName}
          knownCrewNames={knownCrewNames}
          requireName={false}
          requirePin={true}
          allowCancel={false}
          onVerifyPin={verifyAndSavePin}
          onConfirm={() => {}}
        />
      )}
    </div>
  );
}
