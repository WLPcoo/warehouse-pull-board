import { AlertTriangle, Check, CheckCircle2, Clock, Flag, Maximize2, Minimize2, StickyNote, Truck, User } from 'lucide-react';
import { DEPARTMENT_MAP, STATUS_MAP } from '../../shared/departments';
import type { BoardSettings, PullSheet } from '../../shared/types';
import { getLoadOutTiming } from '../utils/time';

interface TvPullCardProps {
  pull: PullSheet;
  nowMs: number;
  showDepartmentBadge?: boolean;
  fontScale: BoardSettings['tvFontScale'];
  touchCheckoff: boolean;
  onToggleItem?: (sheetId: string, itemId: string) => void;
  layoutMode?: 'full' | 'tall' | 'grid';
  isFocused?: boolean;
  onToggleFocus?: (sheetId: string) => void;
}

export function TvPullCard({
  pull,
  nowMs,
  showDepartmentBadge = false,
  fontScale,
  touchCheckoff,
  onToggleItem,
  layoutMode = 'grid',
  isFocused = false,
  onToggleFocus,
}: TvPullCardProps) {
  const dept = DEPARTMENT_MAP[pull.department];
  const status = STATUS_MAP[pull.status];
  const timing = getLoadOutTiming(pull, nowMs);

  const totalItems = pull.items.length;
  const pulledCount = pull.items.filter((i) => i.pulled).length;
  const pct = totalItems > 0 ? Math.round((pulledCount / totalItems) * 100) : 0;

  const isOverdue = timing.urgency === 'overdue';
  const isSoon = timing.urgency === 'soon';
  const isLoaded = pull.status === 'loaded';
  const openFlags = (pull.comments || []).filter((c) => c.flagged && !c.resolved);

  const isFull = layoutMode === 'full';
  const isTall = layoutMode === 'tall';

  const titleSize = isFull
    ? 'text-2xl md:text-3xl xl:text-4xl'
    : isTall
      ? 'text-xl xl:text-3xl'
      : fontScale === 'xlarge'
        ? 'text-2xl xl:text-3xl'
        : fontScale === 'large'
          ? 'text-xl xl:text-2xl'
          : 'text-lg xl:text-xl';

  const itemSize = isFull
    ? 'text-base md:text-lg xl:text-2xl'
    : isTall
      ? 'text-base xl:text-lg'
      : fontScale === 'xlarge'
        ? 'text-lg xl:text-xl'
        : fontScale === 'large'
          ? 'text-base xl:text-lg'
          : 'text-sm xl:text-base';

  const maxVisibleItems = isFull ? 40 : isTall ? 24 : fontScale === 'xlarge' ? 6 : 8;
  // Show unpulled items first on the TV so crew immediately sees what's left to grab
  const sortedItems = [...pull.items].sort((a, b) => Number(a.pulled) - Number(b.pulled));
  const visibleItems = sortedItems.slice(0, maxVisibleItems);
  const hiddenCount = Math.max(0, sortedItems.length - visibleItems.length);

  return (
    <article
      className={[
        'relative flex flex-col rounded-2xl border bg-slate-900/75 backdrop-blur-sm overflow-hidden transition-all',
        isOverdue
          ? 'border-rose-500/80 animate-overdue'
          : isSoon
            ? 'border-amber-400/60 shadow-lg shadow-amber-950/30'
            : isLoaded
              ? 'border-slate-800/90 opacity-65'
              : 'border-slate-700/80 shadow-lg shadow-black/40',
      ].join(' ')}
    >
      {/* Top Department Color Strip */}
      <div
        className="h-1.5 w-full shrink-0"
        style={{
          backgroundColor: isOverdue ? '#f43f5e' : dept.accentHex,
        }}
      />

      {/* Card Header */}
      <div className="p-4 pb-3 flex flex-col gap-2.5 border-b border-slate-800/90">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              {showDepartmentBadge && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-extrabold tracking-wider ${dept.badgeBg} ${dept.badgeText}`}
                >
                  <span className={`h-2 w-2 rounded-full ${dept.dotBg}`} />
                  {dept.shortName}
                </span>
              )}
              {pull.jobNumber && (
                <span className="font-mono text-xs font-bold tracking-wide text-slate-400 bg-slate-800/90 px-2 py-0.5 rounded">
                  {pull.jobNumber}
                </span>
              )}
              {pull.priority === 'urgent' && !isLoaded && (
                <span className="inline-flex items-center gap-1 rounded bg-rose-500/25 border border-rose-500/60 px-2 py-0.5 text-xs font-black tracking-wider text-rose-200">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  URGENT
                </span>
              )}
              {openFlags.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded bg-rose-500 px-2 py-0.5 text-xs font-black tracking-wider text-white">
                  <Flag className="h-3.5 w-3.5" />
                  {openFlags.length} FLAG{openFlags.length === 1 ? '' : 'S'}
                </span>
              )}
              {pull.source === 'rentman' && (
                <span className="rounded bg-indigo-500/20 border border-indigo-400/40 px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-indigo-300">
                  RENTMAN
                </span>
              )}
            </div>

            <h2 className={`${titleSize} font-extrabold text-white leading-tight truncate`}>
              {pull.jobName}
            </h2>
          </div>

          {/* Stage Pill & Optional Full-Screen Focus Toggle */}
          <div className="shrink-0 flex items-center gap-2">
            {onToggleFocus && (
              <button
                type="button"
                onClick={() => onToggleFocus(pull.id)}
                className="rounded-lg border border-slate-700 bg-slate-800/80 hover:bg-slate-700 p-1.5 text-slate-300 hover:text-white transition-colors"
                title={isFocused ? 'Return to all pull sheets' : 'Expand this pull sheet full-screen'}
              >
                {isFocused ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </button>
            )}
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-extrabold tracking-wider ${status.pillClass}`}
            >
              <span className={`h-2 w-2 rounded-full ${status.dotClass}`} />
              {status.shortLabel}
            </span>
          </div>
        </div>

        {/* Schedule & Logistics Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs xl:text-sm">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span
              className={[
                'inline-flex items-center gap-1.5 font-mono font-bold px-2 py-0.5 rounded-md',
                isOverdue
                  ? 'bg-rose-500 text-white'
                  : isSoon
                    ? 'bg-amber-400 text-slate-950'
                    : isLoaded
                      ? 'bg-violet-500/20 text-violet-200'
                      : 'bg-slate-800 text-slate-200',
              ].join(' ')}
            >
              <Clock className="h-3.5 w-3.5" />
              {timing.countdownLabel}
            </span>
            <span className="text-slate-300 font-semibold">{timing.formattedDateTime}</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-300">
            {pull.dockBay && (
              <span className="inline-flex items-center gap-1 font-semibold text-slate-200">
                <Truck className="h-3.5 w-3.5 text-slate-400" />
                {pull.dockBay}
              </span>
            )}
            {pull.assignedTo && (
              <span className="inline-flex items-center gap-1 font-semibold text-slate-200">
                <User className="h-3.5 w-3.5 text-slate-400" />
                {pull.assignedTo}
              </span>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="flex items-center gap-3 pt-0.5">
          <div className="h-2.5 flex-1 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${pct}%`,
                backgroundColor: pct === 100 ? '#10b981' : dept.accentHex,
              }}
            />
          </div>
          <span className="font-mono text-xs xl:text-sm font-bold text-slate-200 tabular-nums shrink-0">
            {pulledCount}/{totalItems} pulled
          </span>
        </div>
      </div>

      {/* Checklist Items */}
      <div className={`p-4 py-3 flex-1 ${isFull ? 'grid grid-cols-1 md:grid-cols-2 gap-2.5 content-start' : 'flex flex-col gap-1.5'}`}>
        {visibleItems.length === 0 ? (
          <p className="text-sm text-slate-500 italic py-2">No equipment items listed yet.</p>
        ) : (
          visibleItems.map((item) => {
            const interactive = touchCheckoff && Boolean(onToggleItem);
            return (
              <div
                key={item.id}
                onClick={interactive ? () => onToggleItem?.(pull.id, item.id) : undefined}
                className={[
                  'flex items-center gap-2.5 rounded-lg px-2 py-1 transition-colors',
                  item.pulled
                    ? 'bg-emerald-950/25 text-slate-500'
                    : 'bg-slate-800/45 text-slate-100',
                  interactive ? 'cursor-pointer hover:bg-slate-800 active:scale-[0.99]' : '',
                ].join(' ')}
              >
                <div
                  className={[
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded border',
                    item.pulled
                      ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400'
                      : 'border-slate-500 bg-slate-900/70',
                  ].join(' ')}
                >
                  {item.pulled && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                </div>

                <span
                  className={[
                    'font-mono font-extrabold text-xs xl:text-sm px-1.5 py-0.5 rounded shrink-0 tabular-nums',
                    item.pulled
                      ? 'bg-slate-800/70 text-slate-500'
                      : 'bg-slate-950 text-white border border-slate-700',
                  ].join(' ')}
                >
                  {item.quantity}x
                </span>

                <span
                  className={`${itemSize} font-semibold truncate flex-1 ${
                    item.pulled ? 'line-through text-slate-500' : 'text-slate-100'
                  }`}
                >
                  {item.name}
                </span>
                {item.pulled && item.pulledBy && (
                  <span className="shrink-0 rounded bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 text-[11px] font-bold text-emerald-300">
                    {item.pulledBy}
                  </span>
                )}
              </div>
            );
          })
        )}

        {hiddenCount > 0 && (
          <div className="pt-1 text-xs font-bold tracking-wide text-slate-400 flex items-center justify-between">
            <span>+ {hiddenCount} more item{hiddenCount === 1 ? '' : 's'} on pull sheet</span>
            {pulledCount === totalItems && totalItems > 0 && (
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                ALL ITEMS PULLED
              </span>
            )}
          </div>
        )}
      </div>

      {/* Open Crew Flags + Warehouse Notes Callout */}
      {openFlags.length > 0 && (
        <div className="mx-4 mb-2.5 rounded-xl border border-rose-500/60 bg-rose-500/18 px-3 py-2 flex items-start gap-2">
          <Flag className="h-4 w-4 text-rose-300 shrink-0 mt-0.5" />
          <div className="text-xs xl:text-base font-bold text-rose-100 leading-snug space-y-0.5">
            {openFlags.map((c) => (
              <div key={c.id}>
                <span className="text-rose-300">{c.author}:</span> {c.message}
              </div>
            ))}
          </div>
        </div>
      )}

      {pull.notes && (
        <div className="mx-4 mb-4 rounded-xl border border-amber-400/35 bg-amber-500/12 px-3 py-2.5 flex items-start gap-2">
          <StickyNote className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
          <p className="text-xs xl:text-base font-semibold text-amber-100 leading-snug">
            {pull.notes}
          </p>
        </div>
      )}
    </article>
  );
}
