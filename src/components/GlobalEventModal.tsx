import { useMemo, useState, type FormEvent } from 'react';
import {
  Archive,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Edit3,
  Globe,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { DEPARTMENT_MAP, STATUSES } from '../../shared/departments';
import type { PullPriority, PullSheet, PullStatus } from '../../shared/types';
import type { GlobalEventUpdateInput } from '../hooks/usePullBoard';
import { getLoadOutTiming, toLocalDateTimeInput } from '../utils/time';

export interface GroupedEvent {
  key: string;
  jobName: string;
  jobNumber: string;
  clientName?: string;
  loadOutAt: string;
  dockBay?: string;
  priority: PullPriority;
  sheets: PullSheet[];
  totalItems: number;
  pulledItems: number;
  allLoaded: boolean;
}

export function getEventGroupKey(pull: PullSheet): string {
  const num = pull.jobNumber.trim().toLowerCase();
  if (num) return `num:${num}`;
  return `name:${pull.jobName.trim().toLowerCase()}`;
}

export function groupPullsByEvent(pulls: PullSheet[]): GroupedEvent[] {
  const map = new Map<string, PullSheet[]>();
  for (const p of pulls) {
    const key = getEventGroupKey(p);
    const list = map.get(key) || [];
    list.push(p);
    map.set(key, list);
  }

  const events: GroupedEvent[] = [];
  for (const [key, sheets] of map.entries()) {
    const sortedSheets = [...sheets].sort(
      (a, b) => Date.parse(a.loadOutAt) - Date.parse(b.loadOutAt)
    );
    const rep = sortedSheets[0];
    let totalItems = 0;
    let pulledItems = 0;
    let highestPriority: PullPriority = 'normal';

    for (const s of sortedSheets) {
      totalItems += s.items.length;
      pulledItems += s.items.filter((i) => i.pulled).length;
      if (s.priority === 'urgent') highestPriority = 'urgent';
      else if (s.priority === 'high' && highestPriority === 'normal') highestPriority = 'high';
    }

    events.push({
      key,
      jobName: rep.jobName,
      jobNumber: rep.jobNumber,
      clientName: rep.clientName,
      loadOutAt: rep.loadOutAt,
      dockBay: rep.dockBay,
      priority: highestPriority,
      sheets: sortedSheets,
      totalItems,
      pulledItems,
      allLoaded: sortedSheets.every((s) => s.status === 'loaded'),
    });
  }

  return events.sort((a, b) => {
    if (a.allLoaded !== b.allLoaded) return a.allLoaded ? 1 : -1;
    return Date.parse(a.loadOutAt) - Date.parse(b.loadOutAt);
  });
}

interface GlobalEventModalProps {
  pulls: PullSheet[];
  initialEventKey?: string | null;
  onUpdateGlobal: (input: GlobalEventUpdateInput) => Promise<void>;
  onArchiveGlobal?: (pullIds: string[], archived: boolean) => Promise<void>;
  onDeleteGlobal: (pullIds: string[]) => Promise<void>;
  onClose: () => void;
}

export function GlobalEventModal({
  pulls,
  initialEventKey = null,
  onUpdateGlobal,
  onArchiveGlobal,
  onDeleteGlobal,
  onClose,
}: GlobalEventModalProps) {
  const events = useMemo(() => groupPullsByEvent(pulls), [pulls]);
  const [selectedKey, setSelectedKey] = useState<string | null>(initialEventKey);

  const activeEvent = useMemo(
    () => (selectedKey ? events.find((e) => e.key === selectedKey) || null : null),
    [events, selectedKey]
  );

  // Editor state initialized when selecting an event
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    activeEvent ? activeEvent.sheets.map((s) => s.id) : []
  );
  const [jobName, setJobName] = useState(activeEvent?.jobName || '');
  const [jobNumber, setJobNumber] = useState(activeEvent?.jobNumber || '');
  const [clientName, setClientName] = useState(activeEvent?.clientName || '');
  const [loadOutLocal, setLoadOutLocal] = useState(() =>
    activeEvent ? toLocalDateTimeInput(activeEvent.loadOutAt) : ''
  );
  const [dockBay, setDockBay] = useState(activeEvent?.dockBay || '');
  const [priority, setPriority] = useState<PullPriority>(activeEvent?.priority || 'normal');
  const [status, setStatus] = useState<PullStatus | ''>('');
  const [applyAssignedTo, setApplyAssignedTo] = useState(false);
  const [assignedTo, setAssignedTo] = useState('');
  const [notesMode, setNotesMode] = useState<'keep' | 'append' | 'replace'>('keep');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const openEditorForEvent = (ev: GroupedEvent) => {
    setSelectedKey(ev.key);
    setSelectedIds(ev.sheets.map((s) => s.id));
    setJobName(ev.jobName);
    setJobNumber(ev.jobNumber);
    setClientName(ev.clientName || '');
    setLoadOutLocal(toLocalDateTimeInput(ev.loadOutAt));
    setDockBay(ev.dockBay || '');
    setPriority(ev.priority);
    setStatus('');
    setApplyAssignedTo(false);
    setAssignedTo(ev.sheets[0]?.assignedTo || '');
    setNotesMode('keep');
    setNotes(ev.sheets[0]?.notes || '');
  };

  const toggleSheetId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((x) => x !== id)
          : prev
        : [...prev, id]
    );
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeEvent || selectedIds.length === 0 || !jobName.trim()) return;
    setSaving(true);
    try {
      await onUpdateGlobal({
        pullIds: selectedIds,
        jobName: jobName.trim(),
        jobNumber: jobNumber.trim(),
        clientName: clientName.trim(),
        loadOutAt: loadOutLocal ? new Date(loadOutLocal).toISOString() : undefined,
        dockBay: dockBay.trim(),
        priority,
        status,
        applyAssignedTo,
        assignedTo: assignedTo.trim(),
        notesMode,
        notes: notes.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleQuickMarkAllLoaded = async (ev: GroupedEvent) => {
    if (
      !window.confirm(
        `Mark ALL ${ev.sheets.length} department pull sheet(s) for "${ev.jobName}" as Loaded?`
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      await onUpdateGlobal({
        pullIds: ev.sheets.map((s) => s.id),
        status: 'loaded',
        notesMode: 'keep',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEntireEvent = async (ev: GroupedEvent) => {
    if (
      !window.confirm(
        `Delete "${ev.jobName}" across ALL ${ev.sheets.length} department(s)? This cannot be undone.`
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      await onDeleteGlobal(ev.sheets.map((s) => s.id));
      if (selectedKey === ev.key) setSelectedKey(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-indigo-500/40 bg-slate-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-indigo-500/10 px-5 py-4">
          <div className="flex items-center gap-3">
            {activeEvent && (
              <button
                type="button"
                onClick={() => setSelectedKey(null)}
                className="rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 p-1.5 text-slate-200"
                title="Back to all events"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300">
              <Globe className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-white">
                {activeEvent ? `Global Edit: ${activeEvent.jobName}` : 'Global Events Manager'}
              </h2>
              <p className="text-xs text-slate-400">
                {activeEvent
                  ? `Updates apply simultaneously across all selected department TVs.`
                  : 'Update load-out times, dock bays, notes, priority, or stage across every department at once.'}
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

        {/* Body */}
        {!activeEvent ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-3">
            {events.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-800 p-12 text-center text-sm text-slate-500">
                No events on the board yet.
              </div>
            ) : (
              events.map((ev) => {
                const timing = getLoadOutTiming(ev.sheets[0]);
                const pct =
                  ev.totalItems > 0 ? Math.round((ev.pulledItems / ev.totalItems) * 100) : 0;

                return (
                  <div
                    key={ev.key}
                    className={`rounded-2xl border bg-slate-950/80 p-4 space-y-3 ${
                      ev.allLoaded ? 'border-slate-800/70 opacity-65' : 'border-slate-800'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          {ev.jobNumber && (
                            <span className="font-mono text-xs font-bold text-indigo-300 bg-indigo-500/15 border border-indigo-500/30 px-2 py-0.5 rounded">
                              {ev.jobNumber}
                            </span>
                          )}
                          <span className="text-xs font-bold text-slate-400">
                            {ev.sheets.length} department{ev.sheets.length === 1 ? '' : 's'}
                          </span>
                          <span
                            className={`font-mono text-xs font-bold px-2 py-0.5 rounded ${
                              timing.urgency === 'overdue'
                                ? 'bg-rose-500 text-white'
                                : timing.urgency === 'soon'
                                  ? 'bg-amber-400 text-slate-950'
                                  : 'bg-slate-800 text-slate-200'
                            }`}
                          >
                            {timing.countdownLabel} • {timing.formattedDateTime}
                          </span>
                        </div>
                        <h3 className="text-base sm:text-lg font-extrabold text-white">
                          {ev.jobName}
                        </h3>
                        {ev.dockBay && (
                          <div className="inline-flex items-center gap-1.5 text-xs text-slate-400 mt-1">
                            <Truck className="h-3.5 w-3.5" />
                            {ev.dockBay}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditorForEvent(ev)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 px-3.5 py-2 text-xs font-extrabold text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit Globally
                        </button>
                        {!ev.allLoaded && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleQuickMarkAllLoaded(ev)}
                            className="inline-flex items-center gap-1 rounded-xl border border-violet-500/40 bg-violet-500/15 hover:bg-violet-500/25 px-3 py-2 text-xs font-bold text-violet-200"
                            title="Mark every department sheet for this show as Loaded"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Mark All Loaded
                          </button>
                        )}
                        {onArchiveGlobal && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={async () => {
                              if (
                                !window.confirm(
                                  `Archive "${ev.jobName}" across all ${ev.sheets.length} department(s)? Clears TVs while preserving full pull records.`
                                )
                              ) {
                                return;
                              }
                              setSaving(true);
                              try {
                                await onArchiveGlobal(
                                  ev.sheets.map((s) => s.id),
                                  true
                                );
                              } finally {
                                setSaving(false);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 px-3 py-2 text-xs font-bold text-amber-200"
                            title="Archive whole show (preserves permanent audit history)"
                          >
                            <Archive className="h-3.5 w-3.5" />
                            Archive Show
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleDeleteEntireEvent(ev)}
                          className="rounded-xl border border-slate-800 bg-slate-900 hover:bg-rose-500/15 hover:text-rose-400 p-2 text-slate-400"
                          title="Delete entire event across all departments"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Overall Show Progress */}
                    <div className="flex items-center gap-3">
                      <div className="h-2 flex-1 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-400 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="font-mono text-xs font-bold text-slate-300 tabular-nums">
                        {ev.pulledItems}/{ev.totalItems} total pulled ({pct}%)
                      </span>
                    </div>

                    {/* Department Readiness Chips */}
                    <div className="flex flex-wrap gap-1.5">
                      {ev.sheets.map((s) => {
                        const d = DEPARTMENT_MAP[s.department];
                        const pulled = s.items.filter((i) => i.pulled).length;
                        return (
                          <span
                            key={s.id}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${d.badgeBg} ${d.badgeText}`}
                          >
                            <span className={`h-2 w-2 rounded-full ${d.dotBg}`} />
                            {d.name}: {pulled}/{s.items.length}
                            <span className="opacity-75 uppercase text-[10px]">
                              • {s.status.replace('_', ' ')}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* Affected Department Sheets */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Apply Changes to These Departments ({selectedIds.length} of{' '}
                  {activeEvent.sheets.length})
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {activeEvent.sheets.map((s) => {
                  const d = DEPARTMENT_MAP[s.department];
                  const checked = selectedIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleSheetId(s.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold transition-all ${
                        checked
                          ? `${d.badgeBg} ${d.badgeText} ring-1 ${d.ringClass}`
                          : 'border-slate-800 bg-slate-900 text-slate-500'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${checked ? d.dotBg : 'bg-slate-600'}`} />
                      {d.name} ({s.items.length} items)
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Job Name & Job # */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Show / Event Name *
                </label>
                <input
                  required
                  value={jobName}
                  onChange={(e) => setJobName(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Job #
                </label>
                <input
                  value={jobNumber}
                  onChange={(e) => setJobNumber(e.target.value)}
                  placeholder="JOB-2650"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-white focus:border-indigo-400 focus:outline-none"
                />
              </div>
            </div>

            {/* Load-Out, Priority, Bulk Stage */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                  <CalendarClock className="inline h-3.5 w-3.5 mr-1 -mt-0.5 text-indigo-400" />
                  Load-Out Date &amp; Time *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={loadOutLocal}
                  onChange={(e) => setLoadOutLocal(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Priority (All Selected)
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as PullPriority)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-400 focus:outline-none"
                >
                  <option value="normal">Normal</option>
                  <option value="high">High Priority</option>
                  <option value="urgent">URGENT</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Bulk Stage Override
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as PullStatus | '')}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-400 focus:outline-none"
                >
                  <option value="">Keep each dept’s current stage</option>
                  {STATUSES.map((s) => (
                    <option key={s.id} value={s.id}>
                      Set ALL to → {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Dock Bay & Client */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Truck / Dock Bay (All Selected)
                </label>
                <input
                  value={dockBay}
                  onChange={(e) => setDockBay(e.target.value)}
                  placeholder="Bay 1 Box Truck"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Client Name
                </label>
                <input
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Client (optional)"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-400 focus:outline-none"
                />
              </div>
            </div>

            {/* Optional Global Lead Tech */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyAssignedTo}
                  onChange={(e) => setApplyAssignedTo(e.target.checked)}
                  className="h-4 w-4 accent-indigo-500"
                />
                Also overwrite Lead Tech / Puller across all selected departments
              </label>
              {applyAssignedTo && (
                <input
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  placeholder="e.g., Josh"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                />
              )}
            </div>

            {/* Global Notes with Smart Mode */}
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 space-y-2.5">
              <label className="block text-xs font-bold uppercase tracking-wider text-amber-300">
                Warehouse Notes Across Departments
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    { id: 'keep', label: 'Keep dept notes as-is' },
                    { id: 'append', label: 'Append global note' },
                    { id: 'replace', label: 'Replace all dept notes' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setNotesMode(opt.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                      notesMode === opt.id
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {notesMode !== 'keep' && (
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    notesMode === 'append'
                      ? 'Note to append to every selected department (keeps existing dept notes)...'
                      : 'New note that will replace notes on every selected department...'
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                />
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-bold text-slate-300 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || selectedIds.length === 0 || !jobName.trim()}
                className="rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 px-5 py-2 text-sm font-extrabold text-white"
              >
                {saving
                  ? 'Updating TVs...'
                  : `Update ${selectedIds.length} Department TV${selectedIds.length === 1 ? '' : 's'}`}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
