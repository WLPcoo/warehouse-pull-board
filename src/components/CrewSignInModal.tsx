import { useState, type FormEvent } from 'react';
import { UserCheck, X } from 'lucide-react';
import { DEPARTMENT_MAP } from '../../shared/departments';
import type { DepartmentId } from '../../shared/types';

interface CrewSignInModalProps {
  currentName: string;
  knownCrewNames: string[];
  department?: DepartmentId | 'all';
  allowCancel?: boolean;
  onConfirm: (name: string) => void;
  onClose?: () => void;
}

export function CrewSignInModal({
  currentName,
  knownCrewNames,
  department = 'all',
  allowCancel = false,
  onConfirm,
  onClose,
}: CrewSignInModalProps) {
  const [name, setName] = useState(currentName);
  const deptMeta = department !== 'all' ? DEPARTMENT_MAP[department] : null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim();
    if (!cleaned) return;
    onConfirm(cleaned);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 backdrop-blur-md p-4">
      <div className="w-full max-w-md rounded-2xl border border-sky-500/40 bg-slate-900 shadow-2xl overflow-hidden">
        <div
          className="h-1.5 w-full"
          style={{ backgroundColor: deptMeta ? deptMeta.accentHex : '#38bdf8' }}
        />

        <div className="p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <img
                src="/company-logo.png"
                alt="Company Logo"
                className="h-10 w-auto object-contain"
              />
            </div>
            {allowCancel && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>

          <div>
            {deptMeta && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wider mb-2 ${deptMeta.badgeBg} ${deptMeta.badgeText}`}
              >
                <span className={`h-2 w-2 rounded-full ${deptMeta.dotBg}`} />
                {deptMeta.name} Pull List
              </span>
            )}
            <h2 className="text-2xl font-black text-white">Who’s pulling today?</h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Enter your name before checking off or editing gear so the shop can track who pulled
              what.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                Your Name
              </label>
              <input
                autoFocus
                required
                maxLength={50}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Josh, Marcus, Elena..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-base font-semibold text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>

            {knownCrewNames.length > 0 && (
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Quick Tap Recent Crew
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {knownCrewNames.map((crew) => (
                    <button
                      key={crew}
                      type="button"
                      onClick={() => onConfirm(crew)}
                      className="rounded-lg border border-slate-700 bg-slate-800/80 hover:border-sky-400/60 hover:bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-slate-200 transition-colors"
                    >
                      {crew}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={!name.trim()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 px-4 py-3 text-sm font-extrabold text-slate-950"
            >
              <UserCheck className="h-4 w-4" />
              Continue as {name.trim() || '...'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
