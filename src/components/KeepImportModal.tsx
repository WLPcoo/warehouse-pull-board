import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, ClipboardPaste, Layers, Sparkles, Split, X } from 'lucide-react';
import { DEPARTMENT_MAP, DEPARTMENTS } from '../../shared/departments';
import type { CreatePullSheetInput, DepartmentId, PullPriority } from '../../shared/types';
import type { ParsedKeepPreview } from '../hooks/usePullBoard';
import { toLocalDateTimeInput } from '../utils/time';

interface KeepImportModalProps {
  defaultDepartment?: DepartmentId;
  onParse: (text: string) => Promise<ParsedKeepPreview>;
  onCreate: (input: CreatePullSheetInput) => Promise<unknown>;
  onClose: () => void;
}

interface EditableParsedItem {
  name: string;
  quantity: number;
  pulled: boolean;
  department: DepartmentId;
  notes?: string;
}

const SAMPLE_KEEP_NOTE = `Spring Festival Main Stage
Dock: Bay 2 • Box 1
Lead: Josh
Note: Pack extra 9V & AA batteries for wireless

2.00	4x8x2' stage decks with skirting
6.00	8' Pipe with floor base
4x QSC K12.2 Powered Speakers
6x Shure ULXD Handheld
8x Astera Titan Tube 8-Pack
6.00	25' 5 pin DMX
6.00	True1 to True1 10' jumper`;

export function KeepImportModal({
  defaultDepartment = 'audio',
  onParse,
  onCreate,
  onClose,
}: KeepImportModalProps) {
  const [rawText, setRawText] = useState('');
  const [parsedItems, setParsedItems] = useState<EditableParsedItem[]>([]);
  const [jobName, setJobName] = useState('');
  const [jobNumber, setJobNumber] = useState('');
  const [autoSplit, setAutoSplit] = useState(true);
  const [department, setDepartment] = useState<DepartmentId>(defaultDepartment);
  const [priority, setPriority] = useState<PullPriority>('normal');
  const [loadOutLocal, setLoadOutLocal] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 4 * 3600 * 1000).toISOString())
  );
  const [dockBay, setDockBay] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Debounced live parse whenever user pastes or edits text
  useEffect(() => {
    if (!rawText.trim()) {
      setParsedItems([]);
      return;
    }
    const timer = window.setTimeout(() => {
      onParse(rawText)
        .then((res) => {
          setParsedItems(res.items);
          if (res.suggestedJobName && !jobName) setJobName(res.suggestedJobName);
          if (res.suggestedJobNumber && !jobNumber) setJobNumber(res.suggestedJobNumber);
          if (res.suggestedDockBay && !dockBay) setDockBay(res.suggestedDockBay);
          if (res.suggestedAssignedTo && !assignedTo) setAssignedTo(res.suggestedAssignedTo);
          if (res.suggestedNotes && !notes) setNotes(res.suggestedNotes);
        })
        .catch(() => {});
    }, 250);
    return () => window.clearTimeout(timer);
  }, [rawText, onParse]);

  const deptSummary = useMemo(() => {
    const counts = new Map<DepartmentId, number>();
    for (const item of parsedItems) {
      const target = autoSplit ? item.department : department;
      counts.set(target, (counts.get(target) || 0) + 1);
    }
    return Array.from(counts.entries());
  }, [parsedItems, autoSplit, department]);

  const overrideItemDepartment = (index: number, nextDept: DepartmentId) => {
    setParsedItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, department: nextDept } : item))
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!jobName.trim() || parsedItems.length === 0) return;
    setSubmitting(true);
    try {
      const isoLoadOut = loadOutLocal
        ? new Date(loadOutLocal).toISOString()
        : new Date().toISOString();

      if (!autoSplit) {
        const anyPulled = parsedItems.some((i) => i.pulled);
        await onCreate({
          jobName: jobName.trim(),
          jobNumber: jobNumber.trim(),
          department,
          status: anyPulled ? 'pulling' : 'to_pull',
          priority,
          loadOutAt: isoLoadOut,
          dockBay: dockBay.trim() || undefined,
          assignedTo: assignedTo.trim() || undefined,
          notes: notes.trim() || undefined,
          source: 'keep_import',
          items: parsedItems.map(({ name, quantity, pulled, notes: itemNotes }) => ({
            name,
            quantity,
            pulled,
            notes: itemNotes,
          })),
        });
      } else {
        // Group parsed items by their detected/overridden department and publish to each TV
        const grouped = new Map<DepartmentId, EditableParsedItem[]>();
        for (const item of parsedItems) {
          const list = grouped.get(item.department) || [];
          list.push(item);
          grouped.set(item.department, list);
        }

        for (const [deptId, deptItems] of grouped.entries()) {
          const anyPulled = deptItems.some((i) => i.pulled);
          await onCreate({
            jobName: jobName.trim(),
            jobNumber: jobNumber.trim(),
            department: deptId,
            status: anyPulled ? 'pulling' : 'to_pull',
            priority,
            loadOutAt: isoLoadOut,
            dockBay: dockBay.trim() || undefined,
            assignedTo: assignedTo.trim() || undefined,
            notes: notes.trim() || undefined,
            source: 'keep_import',
            items: deptItems.map(({ name, quantity, pulled, notes: itemNotes }) => ({
              name,
              quantity,
              pulled,
              notes: itemNotes,
            })),
          });
        }
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-2xl border border-amber-500/40 bg-slate-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-amber-500/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
              <ClipboardPaste className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-white">Paste from Google Keep</h2>
              <p className="text-xs text-slate-400">
                Paste a full show list — items automatically route to each department’s TV board.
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

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Left: Paste Area */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Raw Google Keep / Spreadsheet List
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setJobName('');
                    setDockBay('');
                    setAssignedTo('');
                    setNotes('');
                    setRawText(SAMPLE_KEEP_NOTE);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-bold text-amber-300 hover:text-amber-200"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Load Multi-Dept Sample
                </button>
              </div>
              <textarea
                rows={15}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={`Paste your full show gear list here...\n\nExamples:\n2.00\t4x8x2' stage decks with skirting\n6.00\t25' 5 pin DMX\n☐ 4x QSC K12.2\n☑ 2x Shure ULXD Rack`}
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 p-3.5 font-mono text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>

            {/* Right: Pull Sheet Details + Live Auto-Routed Preview */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Show / Job Name *
                </label>
                <input
                  required
                  value={jobName}
                  onChange={(e) => setJobName(e.target.value)}
                  placeholder="Enter show or job title"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                />
              </div>

              {/* Routing Mode Toggle */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAutoSplit(true)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition-colors ${
                    autoSplit
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Split className="h-3.5 w-3.5" />
                  Auto-Split by Department
                </button>
                <button
                  type="button"
                  onClick={() => setAutoSplit(false)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition-colors ${
                    !autoSplit
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  Single Department
                </button>
              </div>

              {!autoSplit && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {DEPARTMENTS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDepartment(d.id)}
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                        department === d.id
                          ? `${d.badgeBg} ${d.badgeText}`
                          : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${d.dotBg}`} />
                      {d.name}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Load-Out Time
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={loadOutLocal}
                    onChange={(e) => setLoadOutLocal(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as PullPriority)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                  >
                    <option value="normal">Normal</option>
                    <option value="high">High Priority</option>
                    <option value="urgent">URGENT</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  value={dockBay}
                  onChange={(e) => setDockBay(e.target.value)}
                  placeholder="Truck / Dock Bay"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                />
                <input
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  placeholder="Lead Tech / Puller"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Warehouse notes (optional)"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />

              {/* Live parsed checklist preview with per-item department selector */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    {autoSplit ? 'Auto-Routed Preview (click dept to override)' : 'Parsed Checklist'}
                  </span>
                  <span className="font-mono text-xs font-bold text-amber-300">
                    {parsedItems.length} item{parsedItems.length === 1 ? '' : 's'}
                  </span>
                </div>

                {deptSummary.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {deptSummary.map(([deptId, count]) => {
                      const d = DEPARTMENT_MAP[deptId];
                      return (
                        <span
                          key={deptId}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold ${d.badgeBg} ${d.badgeText}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${d.dotBg}`} />
                          {d.name}: {count}
                        </span>
                      );
                    })}
                  </div>
                )}

                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                  {parsedItems.length === 0 ? (
                    <p className="text-xs text-slate-500 italic py-2">
                      Paste your Keep list on the left to see auto-sorted items here.
                    </p>
                  ) : (
                    parsedItems.map((item, idx) => {
                      const d = DEPARTMENT_MAP[autoSplit ? item.department : department];
                      return (
                        <div
                          key={idx}
                          className="flex items-center gap-2 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs"
                        >
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              item.pulled
                                ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400'
                                : 'border-slate-600'
                            }`}
                          >
                            {item.pulled && <Check className="h-3 w-3" />}
                          </span>
                          <span className="font-mono font-bold text-amber-300 shrink-0">
                            {item.quantity}x
                          </span>
                          <span
                            className={`truncate flex-1 ${
                              item.pulled ? 'line-through text-slate-500' : 'text-slate-100'
                            }`}
                          >
                            {item.name}
                          </span>
                          {autoSplit && (
                            <select
                              value={item.department}
                              onChange={(e) =>
                                overrideItemDepartment(idx, e.target.value as DepartmentId)
                              }
                              className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[11px] font-bold bg-slate-950 focus:outline-none ${d.badgeText} ${d.borderClass}`}
                            >
                              {DEPARTMENTS.map((opt) => (
                                <option key={opt.id} value={opt.id} className="bg-slate-950 text-white">
                                  {opt.name}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 mt-5 pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-bold text-slate-300 hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !jobName.trim() || parsedItems.length === 0}
              className="rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 px-5 py-2 text-sm font-extrabold text-slate-950"
            >
              {submitting
                ? 'Publishing...'
                : autoSplit && deptSummary.length > 1
                  ? `Publish to ${deptSummary.length} Department TVs`
                  : `Publish ${parsedItems.length} Items to TV`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
