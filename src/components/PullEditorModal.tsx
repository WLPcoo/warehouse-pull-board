import { useState, type FormEvent } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { DEPARTMENTS, STATUSES } from '../../shared/departments';
import type {
  CreatePullSheetInput,
  DepartmentId,
  PullPriority,
  PullSheet,
  PullStatus,
} from '../../shared/types';
import { toLocalDateTimeInput } from '../utils/time';

interface PullEditorModalProps {
  initial?: PullSheet | null;
  defaultDepartment?: DepartmentId;
  onClose: () => void;
  onSave: (data: CreatePullSheetInput, existingId?: string) => Promise<void>;
}

interface DraftItem {
  id?: string;
  name: string;
  quantity: number;
  pulled: boolean;
}

export function PullEditorModal({
  initial,
  defaultDepartment = 'audio',
  onClose,
  onSave,
}: PullEditorModalProps) {
  const defaultLoadOut = toLocalDateTimeInput(
    initial?.loadOutAt || new Date(Date.now() + 4 * 3600 * 1000).toISOString()
  );

  const [jobName, setJobName] = useState(initial?.jobName || '');
  const [jobNumber, setJobNumber] = useState(initial?.jobNumber || '');
  const [clientName, setClientName] = useState(initial?.clientName || '');
  const [department, setDepartment] = useState<DepartmentId>(
    initial?.department || defaultDepartment
  );
  const [status, setStatus] = useState<PullStatus>(initial?.status || 'to_pull');
  const [priority, setPriority] = useState<PullPriority>(initial?.priority || 'normal');
  const [loadOutLocal, setLoadOutLocal] = useState(defaultLoadOut);
  const [dockBay, setDockBay] = useState(initial?.dockBay || '');
  const [assignedTo, setAssignedTo] = useState(initial?.assignedTo || '');
  const [notes, setNotes] = useState(initial?.notes || '');
  const [items, setItems] = useState<DraftItem[]>(
    initial?.items.length
      ? initial.items.map((i) => ({
          id: i.id,
          name: i.name,
          quantity: i.quantity,
          pulled: i.pulled,
        }))
      : [{ name: '', quantity: 1, pulled: false }]
  );
  const [saving, setSaving] = useState(false);

  const addItemRow = () => {
    setItems((prev) => [...prev, { name: '', quantity: 1, pulled: false }]);
  };

  const updateItemRow = (index: number, patch: Partial<DraftItem>) => {
    setItems((prev) => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)));
  };

  const removeItemRow = (index: number) => {
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!jobName.trim()) return;
    setSaving(true);
    try {
      const cleanItems = items
        .filter((i) => i.name.trim().length > 0)
        .map((i) => ({
          id: i.id,
          name: i.name.trim(),
          quantity: Math.max(1, Number(i.quantity) || 1),
          pulled: i.pulled,
        }));

      const isoLoadOut = loadOutLocal
        ? new Date(loadOutLocal).toISOString()
        : new Date().toISOString();

      await onSave(
        {
          jobName: jobName.trim(),
          jobNumber: jobNumber.trim(),
          clientName: clientName.trim() || undefined,
          department,
          status,
          priority,
          loadOutAt: isoLoadOut,
          dockBay: dockBay.trim() || undefined,
          assignedTo: assignedTo.trim() || undefined,
          notes: notes.trim() || undefined,
          source: initial?.source || 'manual',
          items: cleanItems,
        },
        initial?.id
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h2 className="text-lg font-extrabold text-white">
            {initial ? 'Edit Pull Sheet' : 'New Pull Sheet'}
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Job Name & Number */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                Show / Job Name *
              </label>
              <input
                required
                value={jobName}
                onChange={(e) => setJobName(e.target.value)}
                placeholder="e.g., Civic Gala — Main Ballroom"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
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
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Department Picker */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Department TV Board
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {DEPARTMENTS.map((d) => {
                const selected = department === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDepartment(d.id)}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-all ${
                      selected
                        ? `${d.badgeBg} ${d.badgeText} ring-1 ${d.ringClass}`
                        : 'border-slate-700/80 bg-slate-950 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <span className={`h-2.5 w-2.5 rounded-full ${d.dotBg}`} />
                    {d.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Load-out, Stage, Priority */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                Load-Out / Pull-By *
              </label>
              <input
                type="datetime-local"
                required
                value={loadOutLocal}
                onChange={(e) => setLoadOutLocal(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                Stage
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as PullStatus)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none"
              >
                {STATUSES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PullPriority)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none"
              >
                <option value="normal">Normal</option>
                <option value="high">High Priority</option>
                <option value="urgent">URGENT</option>
              </select>
            </div>
          </div>

          {/* Dock / Truck, Assigned Tech, Client */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                Truck / Dock Bay
              </label>
              <input
                value={dockBay}
                onChange={(e) => setDockBay(e.target.value)}
                placeholder="Dock Bay 2 • Box 1"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                Lead Tech / Puller
              </label>
              <input
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                placeholder="e.g., Marcus"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                Client (Optional)
              </label>
              <input
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Client name"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Warehouse Notes */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
              Warehouse Notes (Highlighted on TV)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Special prep notes, subrentals arriving, battery checks, truck pack order..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          {/* Equipment Checklist */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Equipment Checklist ({items.filter((i) => i.name.trim()).length} items)
              </label>
              <button
                type="button"
                onClick={addItemRow}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 px-2.5 py-1 text-xs font-bold text-sky-300"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Item
              </button>
            </div>

            <div className="space-y-2">
              {items.map((item, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={item.quantity}
                    onChange={(e) =>
                      updateItemRow(idx, { quantity: Number(e.target.value) || 1 })
                    }
                    className="w-16 rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-center font-mono text-sm font-bold text-white focus:border-sky-500 focus:outline-none"
                    title="Quantity"
                  />
                  <input
                    value={item.name}
                    onChange={(e) => updateItemRow(idx, { name: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && idx === items.length - 1) {
                        e.preventDefault();
                        addItemRow();
                      }
                    }}
                    placeholder="Equipment item (e.g., QSC K12.2 Powered Speaker)"
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => removeItemRow(idx)}
                    className="rounded-lg p-2 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                    title="Remove item"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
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
              disabled={saving || !jobName.trim()}
              className="rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 px-5 py-2 text-sm font-extrabold text-slate-950"
            >
              {saving ? 'Saving...' : initial ? 'Save Changes' : 'Publish to TV Board'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
