import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Home,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  Tv,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { DEPARTMENT_MAP, DEPARTMENTS } from '../../shared/departments';
import type { DepartmentId } from '../../shared/types';
import { usePullBoard } from '../hooks/usePullBoard';
import { TvPullCard } from '../components/TvPullCard';
import { CrewSignInModal } from '../components/CrewSignInModal';
import { sortPullsForBoard } from '../utils/time';

export function TvBoardPage() {
  const { dept } = useParams<{ dept?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    pulls,
    settings,
    connected,
    authChecked,
    pinEnabled,
    pinAuthorized,
    verifyAndSavePin,
    toggleItem,
  } = usePullBoard();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [pageIndex, setPageIndex] = useState(0);
  const [rotateIndex, setRotateIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [focusedPullId, setFocusedPullId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showHud, setShowHud] = useState(true);

  // Live clock every second
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Auto-hide navigation controls after 5s of mouse inactivity (clean TV display)
  useEffect(() => {
    let timer = window.setTimeout(() => setShowHud(false), 5000);
    const wake = () => {
      setShowHud(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setShowHud(false), 5000);
    };
    window.addEventListener('mousemove', wake);
    window.addEventListener('touchstart', wake);
    window.addEventListener('keydown', wake);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('mousemove', wake);
      window.removeEventListener('touchstart', wake);
      window.removeEventListener('keydown', wake);
    };
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      await document.exitFullscreen?.().catch(() => {});
    }
  };

  // Determine which departments this TV is showing
  const rotateMode = searchParams.get('mode') === 'rotate';
  const customDeptsParam = searchParams.get('depts');

  const selectedDepartments: DepartmentId[] = useMemo(() => {
    if (customDeptsParam) {
      const parsed = customDeptsParam
        .split(',')
        .map((s) => s.trim())
        .filter((s): s is DepartmentId => s in DEPARTMENT_MAP);
      if (parsed.length > 0) return parsed;
    }
    if (dept && dept !== 'all' && dept in DEPARTMENT_MAP) {
      return [dept as DepartmentId];
    }
    return DEPARTMENTS.map((d) => d.id);
  }, [dept, customDeptsParam]);

  const isSingleDept = selectedDepartments.length === 1;
  const activeDeptId: DepartmentId | null = isSingleDept
    ? selectedDepartments[0]
    : rotateMode
      ? selectedDepartments[rotateIndex % selectedDepartments.length]
      : null;

  const activeDeptMeta = activeDeptId ? DEPARTMENT_MAP[activeDeptId] : null;

  // Filter & sort pull sheets for the currently displayed board
  const visiblePulls = useMemo(() => {
    const allowedSet = activeDeptId ? new Set([activeDeptId]) : new Set(selectedDepartments);
    const filtered = pulls.filter((p) => allowedSet.has(p.department));
    return sortPullsForBoard(filtered, settings.hideLoadedAfterHours);
  }, [pulls, activeDeptId, selectedDepartments, settings.hideLoadedAfterHours]);

  const focusedPull = useMemo(
    () => (focusedPullId ? visiblePulls.find((p) => p.id === focusedPullId) || null : null),
    [focusedPullId, visiblePulls]
  );

  // Cards per page based on font scale
  const cardsPerPage =
    settings.tvFontScale === 'xlarge' ? 4 : settings.tvFontScale === 'large' ? 4 : 6;

  const totalPages = focusedPull ? 1 : Math.max(1, Math.ceil(visiblePulls.length / cardsPerPage));
  const safePageIndex = pageIndex % totalPages;
  const pagePulls = focusedPull
    ? [focusedPull]
    : visiblePulls.slice(
        safePageIndex * cardsPerPage,
        safePageIndex * cardsPerPage + cardsPerPage
      );

  // Reset page when department changes
  useEffect(() => {
    setPageIndex(0);
  }, [activeDeptId, dept, customDeptsParam]);

  // Auto-paginate or auto-rotate departments
  const intervalSeconds = rotateMode
    ? Number(searchParams.get('rotate')) || settings.tvRotateIntervalSeconds || 20
    : settings.tvPageIntervalSeconds || 18;

  useEffect(() => {
    if (paused) return;
    if (!rotateMode && totalPages <= 1) return;

    const timer = window.setInterval(() => {
      if (totalPages > 1 && safePageIndex + 1 < totalPages) {
        setPageIndex((p) => p + 1);
      } else if (rotateMode && selectedDepartments.length > 1) {
        setPageIndex(0);
        setRotateIndex((r) => (r + 1) % selectedDepartments.length);
      } else {
        setPageIndex(0);
      }
    }, Math.max(5, intervalSeconds) * 1000);

    return () => window.clearInterval(timer);
  }, [paused, rotateMode, totalPages, safePageIndex, intervalSeconds, selectedDepartments.length]);

  // Stage counts for header KPI bar
  const stageCounts = useMemo(() => {
    let toPull = 0;
    let pulling = 0;
    let prepped = 0;
    let overdue = 0;
    for (const p of visiblePulls) {
      if (p.status === 'to_pull') toPull++;
      else if (p.status === 'pulling') pulling++;
      else if (p.status === 'prepped') prepped++;
      if (p.status !== 'loaded' && Date.parse(p.loadOutAt) < nowMs) overdue++;
    }
    return { toPull, pulling, prepped, overdue };
  }, [visiblePulls, nowMs]);

  // Active unresolved shortage / flagged crew notes for the TV Notification Bar
  const activeAlerts = useMemo(() => {
    const items: Array<{ id: string; prefix: string; author: string; message: string }> = [];
    for (const p of visiblePulls) {
      const dept = DEPARTMENT_MAP[p.department];
      for (const c of p.comments || []) {
        if (c.flagged && !c.resolved) {
          items.push({
            id: c.id,
            prefix: !activeDeptMeta ? `${dept.shortName} • ${p.jobName}` : p.jobName,
            author: c.author,
            message: c.message,
          });
        }
      }
    }
    return items;
  }, [visiblePulls, activeDeptMeta]);

  const clockTime = new Date(nowMs).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });
  const clockDate = new Date(nowMs).toLocaleDateString([], {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const layoutMode: 'full' | 'tall' | 'grid' =
    pagePulls.length === 1 ? 'full' : pagePulls.length <= 3 ? 'tall' : 'grid';

  const gridCols =
    pagePulls.length === 1
      ? 'grid-cols-1 flex-1'
      : pagePulls.length === 2
        ? 'grid-cols-1 md:grid-cols-2 flex-1'
        : pagePulls.length === 3
          ? 'grid-cols-1 md:grid-cols-3 flex-1'
          : pagePulls.length === 4 || cardsPerPage === 4
            ? 'grid-cols-1 md:grid-cols-2'
            : 'grid-cols-1 md:grid-cols-2 2xl:grid-cols-3';

  return (
    <div className="min-h-screen w-full bg-slate-950 text-slate-100 flex flex-col select-none overflow-hidden">
      {/* Top Broadcast Header */}
      <header
        className={`relative border-b border-slate-800/90 bg-gradient-to-r ${
          activeDeptMeta
            ? activeDeptMeta.headerGradient
            : 'from-slate-800/80 via-slate-900 to-slate-950'
        } px-6 py-4`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Left: Department Title */}
          <div className="flex items-center gap-4 min-w-0">
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/15 shadow-inner"
              style={{
                backgroundColor: activeDeptMeta
                  ? `${activeDeptMeta.accentHex}28`
                  : 'rgba(56, 189, 248, 0.16)',
              }}
            >
              <Tv
                className="h-6 w-6"
                style={{ color: activeDeptMeta ? activeDeptMeta.accentHex : '#38bdf8' }}
              />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-bold tracking-[0.2em] text-slate-400 uppercase">
                  {settings.warehouseName}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    connected
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  }`}
                >
                  {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                  {connected ? 'LIVE' : 'RECONNECTING'}
                </span>
                {rotateMode && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 border border-sky-400/35 px-2 py-0.5 text-[11px] font-bold text-sky-300">
                    <RefreshCw className="h-3 w-3" />
                    AUTO-ROTATE ({(rotateIndex % selectedDepartments.length) + 1}/
                    {selectedDepartments.length})
                  </span>
                )}
              </div>
              <h1 className="text-2xl md:text-3xl xl:text-4xl font-black tracking-tight text-white truncate">
                {activeDeptMeta
                  ? `${activeDeptMeta.name} Pull Board`
                  : customDeptsParam
                    ? selectedDepartments.map((id) => DEPARTMENT_MAP[id].name).join(' + ')
                    : 'All-Warehouse Pull Board'}
              </h1>
            </div>
          </div>

          {/* Center: Live Stage Counters */}
          <div className="flex items-center gap-2.5">
            {stageCounts.overdue > 0 && (
              <div className="rounded-xl border border-rose-500/70 bg-rose-500/20 px-3.5 py-2 text-center">
                <div className="font-mono text-2xl font-black text-rose-200 leading-none">
                  {stageCounts.overdue}
                </div>
                <div className="text-[10px] font-extrabold tracking-wider text-rose-300 uppercase mt-1">
                  Overdue
                </div>
              </div>
            )}
            <div className="rounded-xl border border-slate-700/80 bg-slate-900/80 px-3.5 py-2 text-center min-w-[74px]">
              <div className="font-mono text-2xl font-black text-slate-200 leading-none">
                {stageCounts.toPull}
              </div>
              <div className="text-[10px] font-extrabold tracking-wider text-slate-400 uppercase mt-1">
                To Pull
              </div>
            </div>
            <div className="rounded-xl border border-sky-500/40 bg-sky-500/15 px-3.5 py-2 text-center min-w-[74px]">
              <div className="font-mono text-2xl font-black text-sky-200 leading-none">
                {stageCounts.pulling}
              </div>
              <div className="text-[10px] font-extrabold tracking-wider text-sky-300 uppercase mt-1">
                Pulling
              </div>
            </div>
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-center min-w-[74px]">
              <div className="font-mono text-2xl font-black text-emerald-200 leading-none">
                {stageCounts.prepped}
              </div>
              <div className="text-[10px] font-extrabold tracking-wider text-emerald-300 uppercase mt-1">
                Prepped
              </div>
            </div>
          </div>

          {/* Right: Live Clock */}
          <div className="text-right">
            <div className="font-mono text-2xl md:text-3xl xl:text-4xl font-black tracking-tight text-white tabular-nums leading-none">
              {clockTime}
            </div>
            <div className="text-xs xl:text-sm font-semibold text-slate-400 mt-1">{clockDate}</div>
          </div>
        </div>

        {/* Auto-hiding TV Control Bar */}
        <div
          className={`mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 transition-opacity duration-300 ${
            showHud ? 'opacity-100' : 'opacity-0 pointer-events-none h-0 mt-0 pt-0 border-0 overflow-hidden'
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs font-bold text-slate-200"
            >
              <Home className="h-3.5 w-3.5" />
              TV Hub
            </Link>
            <Link
              to="/manage"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs font-bold text-slate-200"
            >
              <ClipboardList className="h-3.5 w-3.5" />
              Floor Manager
            </Link>

            <span className="mx-1 h-4 w-px bg-slate-700" />

            <Link
              to="/tv/all"
              className={`rounded-lg px-2.5 py-1.5 text-xs font-bold border ${
                !isSingleDept && !customDeptsParam
                  ? 'bg-white text-slate-950 border-white'
                  : 'bg-slate-900/80 text-slate-300 border-slate-700 hover:bg-slate-800'
              }`}
            >
              All
            </Link>
            {DEPARTMENTS.map((d) => (
              <Link
                key={d.id}
                to={`/tv/${d.id}`}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-bold border transition-colors ${
                  dept === d.id
                    ? `${d.badgeBg} ${d.badgeText}`
                    : 'bg-slate-900/80 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                {d.name}
              </Link>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {!isSingleDept && (
              <button
                onClick={() => {
                  const next = new URLSearchParams(searchParams);
                  if (rotateMode) next.delete('mode');
                  else next.set('mode', 'rotate');
                  setSearchParams(next);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                  rotateMode
                    ? 'bg-sky-500/25 border-sky-400/50 text-sky-200'
                    : 'bg-slate-800/90 border-slate-700 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {rotateMode ? 'Rotating Depts' : 'Auto-Rotate Depts'}
              </button>
            )}

            {(totalPages > 1 || rotateMode) && (
              <button
                onClick={() => setPaused((p) => !p)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs font-bold text-slate-200"
              >
                {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                {paused ? 'Resume' : 'Pause'}
              </button>
            )}

            <button
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 px-3 py-1.5 text-xs font-extrabold text-slate-950"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
              {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen TV'}
            </button>
          </div>
        </div>
      </header>

      {/* Live Shortage / Alert Notification Bar */}
      {activeAlerts.length > 0 && (
        <div className="relative z-20 border-b-2 border-rose-500 bg-rose-950/90 px-6 py-2.5 flex items-center gap-4 overflow-hidden">
          <span className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1 text-xs xl:text-sm font-black tracking-wider text-white uppercase shadow">
            <AlertTriangle className="h-4 w-4" />
            {activeAlerts.length === 1
              ? 'Shortage / Alert'
              : `${activeAlerts.length} Shortages / Alerts`}
          </span>

          <div className="flex-1 overflow-hidden">
            {activeAlerts.length === 1 && activeAlerts[0].message.length < 75 ? (
              <div className="text-sm xl:text-lg font-extrabold text-rose-50 truncate">
                <span className="text-rose-300">[{activeAlerts[0].prefix}]</span>{' '}
                <span>{activeAlerts[0].author}:</span> {activeAlerts[0].message}
              </div>
            ) : (
              <div className="animate-ticker gap-12 text-sm xl:text-lg font-extrabold text-rose-50">
                {[0, 1].map((dup) => (
                  <div key={dup} className="inline-flex items-center gap-10 pr-10">
                    {activeAlerts.map((a) => (
                      <span key={`${dup}-${a.id}`} className="inline-flex items-center gap-2">
                        <span className="text-rose-300">[{a.prefix}]</span>
                        <span>{a.author}:</span>
                        <span>{a.message}</span>
                        <span className="text-rose-500 font-black ml-4">///</span>
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Pull Board Grid */}
      <main className="relative flex-1 p-5 xl:p-6 flex flex-col overflow-hidden">
        {/* Subtle Centered Company Watermark behind Pull Cards */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 flex items-center justify-center pt-16"
        >
          <img
            src="/company-logo.png"
            alt=""
            className="w-[52vw] max-w-[780px] opacity-[0.15] select-none object-contain"
          />
        </div>

        <div className="relative z-10 flex-1 flex flex-col">
        {pagePulls.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-800 bg-slate-900/30 p-12 text-center">
            <div
              className="h-16 w-16 rounded-2xl flex items-center justify-center mb-4 border border-white/10"
              style={{
                backgroundColor: activeDeptMeta
                  ? `${activeDeptMeta.accentHex}20`
                  : 'rgba(56,189,248,0.15)',
              }}
            >
              <Tv
                className="h-8 w-8"
                style={{ color: activeDeptMeta ? activeDeptMeta.accentHex : '#38bdf8' }}
              />
            </div>
            <h2 className="text-2xl font-extrabold text-white">All Clear — No Active Pulls</h2>
            <p className="text-slate-400 mt-2 max-w-md">
              {activeDeptMeta
                ? `There are currently no open pull sheets assigned to ${activeDeptMeta.name}. New pulls added in the Floor Manager will appear here automatically.`
                : 'No active pull sheets across selected departments. Add one from the Floor Manager or paste from Google Keep.'}
            </p>
            <Link
              to="/manage"
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 px-5 py-2.5 text-sm font-extrabold text-slate-950"
            >
              <ClipboardList className="h-4 w-4" />
              Open Floor Manager
            </Link>
          </div>
        ) : (
          <div className={`grid ${gridCols} gap-5 flex-1 ${layoutMode === 'grid' ? 'content-start' : ''}`}>
            {pagePulls.map((pull) => (
              <TvPullCard
                key={pull.id}
                pull={pull}
                nowMs={nowMs}
                showDepartmentBadge={!activeDeptMeta}
                fontScale={settings.tvFontScale}
                touchCheckoff={settings.tvTouchCheckoff}
                onToggleItem={toggleItem}
                layoutMode={layoutMode}
                isFocused={Boolean(focusedPull)}
                onToggleFocus={(id) =>
                  setFocusedPullId((cur) => (cur === id ? null : id))
                }
              />
            ))}
          </div>
        )}
        </div>
      </main>

      {/* Footer: Bottom-Left QR Code, Status, Pagination & Bottom-Right Logo Bug */}
      <footer className="relative z-20 border-t border-slate-800/80 bg-slate-950/90 px-6 py-2.5 flex items-center justify-between text-xs text-slate-400">
        <div className="flex items-center gap-4">
          <div className="hidden sm:flex flex-col items-center rounded-xl bg-white p-1.5 shadow-lg -mt-8">
            <img
              src={`/api/qr?dept=${encodeURIComponent(activeDeptId || 'all')}`}
              alt="Scan to open department pull list on phone"
              className="h-16 w-16 xl:h-20 xl:w-20 block"
            />
            <span className="mt-0.5 text-[9px] font-black tracking-wider text-slate-950 uppercase leading-none">
              Scan to Pull
            </span>
          </div>
          <span className="font-semibold text-slate-300">
            Showing {pagePulls.length} of {visiblePulls.length} active pull
            {visiblePulls.length === 1 ? '' : 's'}
          </span>
          {settings.tvTouchCheckoff && (
            <span className="rounded bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
              TOUCH CHECKOFF ON
            </span>
          )}
        </div>

        <div className="flex items-center gap-4">
          {totalPages > 1 && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPageIndex((p) => (p - 1 + totalPages) % totalPages)}
                className="rounded p-1 hover:bg-slate-800 text-slate-300"
                title="Previous page"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="font-mono font-bold text-slate-200">
                Page {safePageIndex + 1} / {totalPages}
              </span>
              <button
                onClick={() => setPageIndex((p) => (p + 1) % totalPages)}
                className="rounded p-1 hover:bg-slate-800 text-slate-300"
                title="Next page"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
          <span className="hidden md:inline text-slate-500">
            Move mouse for TV controls • Real-time sync
          </span>
          <img
            src="/company-logo.png"
            alt="Company Logo"
            className="h-10 xl:h-12 w-auto object-contain select-none drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]"
          />
        </div>
      </footer>

      {authChecked && pinEnabled && !pinAuthorized && (
        <CrewSignInModal
          currentName=""
          knownCrewNames={[]}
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
