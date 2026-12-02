import { useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  RotateCcw,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { DEPARTMENT_MAP, DEPARTMENTS } from '../../shared/departments';
import type { ActivityEntry, DepartmentId } from '../../shared/types';

interface ActivityLogModalProps {
  activity: ActivityEntry[];
  onClearActivity: () => Promise<void>;
  onClose: () => void;
}

const ACTION_META: Record<
  ActivityEntry['action'],
  { label: string; badgeClass: string }
> = {
  item_pulled: {
    label: 'PULLED',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
  item_unchecked: {
    label: 'UNCHECKED',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  },
  status_changed: {
    label: 'STAGE',
    badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  },
  pull_created: {
    label: 'CREATED',
    badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
  },
  pull_updated: {
    label: 'EDITED',
    badgeClass: 'bg-slate-700/70 text-slate-200 border-slate-600',
  },
  pull_split: {
    label: 'AUTO-SPLIT',
    badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  },
  pull_deleted: {
    label: 'DELETED',
    badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  },
  pull_archived: {
    label: 'ARCHIVED',
    badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-500/40',
  },
  comment_added: {
    label: 'CREW NOTE',
    badgeClass: 'bg-rose-500/20 text-rose-200 border-rose-500/50',
  },
  flag_resolved: {
    label: 'RESOLVED',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
};

export function ActivityLogModal({
  activity,
  onClearActivity,
  onClose,
}: ActivityLogModalProps) {
  const [actorFilter, setActorFilter] = useState<string>('all');
  const [deptFilter, setDeptFilter] = useState<DepartmentId | 'all'>('all');
  const [onlyPulls, setOnlyPulls] = useState(false);

  // Crew leaderboard summary (items pulled per person)
  const crewSummary = useMemo(() => {
    const counts = new Map<string, { pulled: number; actions: number; lastAt: string }>();
    for (const entry of activity) {
      const cur = counts.get(entry.actor) || {
        pulled: 0,
        actions: 0,
        lastAt: entry.createdAt,
      };
      cur.actions += 1;
      if (entry.action === 'item_pulled') {
        cur.pulled += 1;
      }
      counts.set(entry.actor, cur);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1].pulled - a[1].pulled);
  }, [activity]);

  const filtered = useMemo(() => {
    return activity.filter((entry) => {
      if (actorFilter !== 'all' && entry.actor !== actorFilter) return false;
      if (deptFilter !== 'all' && entry.department !== deptFilter) return false;
      if (onlyPulls && entry.action !== 'item_pulled' && entry.action !== 'item_unchecked') {
        return false;
      }
      return true;
    });
  }, [activity, actorFilter, deptFilter, onlyPulls]);

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-white">Crew Pull Tracking & Activity Log</h2>
              <p className="text-xs text-slate-400">
                Live record of who checked off each item, changed stages, or edited pull sheets.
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

        {/* Crew Summary Cards */}
        {crewSummary.length > 0 && (
          <div className="border-b border-slate-800 bg-slate-950/60 px-5 py-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              Click a Crew Member to Filter
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setActorFilter('all')}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold transition-colors ${
                  actorFilter === 'all'
                    ? 'border-white bg-white text-slate-950'
                    : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                All Crew ({activity.length})
              </button>
              {crewSummary.map(([name, stats]) => (
                <button
                  key={name}
                  onClick={() => setActorFilter((cur) => (cur === name ? 'all' : name))}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                    actorFilter === name
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                      : 'border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <User className="h-3.5 w-3.5 text-sky-400" />
                  <span>{name}</span>
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[11px] text-emerald-300">
                    {stats.pulled} pulled
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value as DepartmentId | 'all')}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-slate-200"
            >
              <option value="all">All Departments</option>
              {DEPARTMENTS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-1.5 text-slate-300 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={onlyPulls}
                onChange={(e) => setOnlyPulls(e.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
              Item checkoffs only
            </label>
          </div>

          {activity.length > 0 && (
            <button
              onClick={async () => {
                if (window.confirm('Clear the activity history log?')) {
                  await onClearActivity();
                }
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-2.5 py-1 text-[11px] font-bold text-rose-300"
            >
              <Trash2 className="h-3 w-3" />
              Clear Log
            </button>
          )}
        </div>

        {/* Timeline List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-2">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 p-10 text-center text-sm text-slate-500">
              No crew activity recorded yet. When techs scan a QR code, enter their name, and check
              off items, every pull appears here in real time.
            </div>
          ) : (
            filtered.map((entry) => {
              const dept = DEPARTMENT_MAP[entry.department];
              const meta = ACTION_META[entry.action] || ACTION_META.pull_updated;
              return (
                <div
                  key={entry.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`mt-0.5 shrink-0 inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-extrabold ${meta.badgeClass}`}
                    >
                      {entry.action === 'item_pulled' ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : entry.action === 'item_unchecked' ? (
                        <RotateCcw className="h-3 w-3" />
                      ) : null}
                      {meta.label}
                    </span>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-sm">
                        <span className="font-extrabold text-white">{entry.actor}</span>
                        {entry.itemName ? (
                          <span className="text-slate-200">
                            {entry.action === 'item_pulled' ? 'pulled' : 'unchecked'}{' '}
                            <span className="font-mono font-bold text-amber-300">
                              {entry.itemQuantity || 1}x
                            </span>{' '}
                            <span className="font-semibold text-white">{entry.itemName}</span>
                          </span>
                        ) : (
                          <span className="text-slate-300">
                            {entry.details || entry.action.replace('_', ' ')}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-slate-400">
                        <span className="font-semibold text-slate-300">{entry.jobName}</span>
                        {dept && (
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.2 text-[10px] font-bold ${dept.badgeBg} ${dept.badgeText}`}
                          >
                            {dept.name}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 inline-flex items-center gap-1 text-xs font-mono text-slate-400">
                    <Clock className="h-3.5 w-3.5 text-slate-500" />
                    {formatTime(entry.createdAt)}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
