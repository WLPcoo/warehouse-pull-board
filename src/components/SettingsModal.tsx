import { useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Copy,
  Database,
  ExternalLink,
  Inbox,
  Link2,
  Lock,
  RefreshCw,
  Settings,
  ShieldCheck,
  Split,
  Trash2,
  Tv,
  X,
  XCircle,
} from 'lucide-react';
import { DEPARTMENT_MAP, DEPARTMENTS } from '../../shared/departments';
import type { BoardSettings, DepartmentId } from '../../shared/types';

interface SettingsModalProps {
  settings: BoardSettings;
  shopPin?: string;
  onUpdateSettings: (patch: Record<string, unknown>) => Promise<unknown>;
  onParseKeep?: (
    text: string,
    customKeywords?: Record<DepartmentId, string[]>
  ) => Promise<{ items: Array<{ department: DepartmentId }> }>;
  onTestRentman: (token?: string) => Promise<{ ok: boolean; message: string }>;
  onSyncRentman: () => Promise<{ ok: boolean; message: string }>;
  onSeedDemo: () => Promise<void>;
  onClearAll: () => Promise<void>;
  onClose: () => void;
}

export function SettingsModal({
  settings,
  shopPin = '',
  onUpdateSettings,
  onParseKeep,
  onTestRentman,
  onSyncRentman,
  onSeedDemo,
  onClearAll,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<'tv' | 'routing' | 'security' | 'drive' | 'rentman' | 'data'>('tv');
  const [warehouseName, setWarehouseName] = useState(settings.warehouseName);
  const [timeZone, setTimeZone] = useState(settings.timeZone || 'America/New_York');
  const [tvFontScale, setTvFontScale] = useState(settings.tvFontScale);
  const [tvPageInterval, setTvPageInterval] = useState(settings.tvPageIntervalSeconds);
  const [tvRotateInterval, setTvRotateInterval] = useState(settings.tvRotateIntervalSeconds);
  const [hideLoadedHours, setHideLoadedHours] = useState(settings.hideLoadedAfterHours);
  const [tvTouchCheckoff, setTvTouchCheckoff] = useState(settings.tvTouchCheckoff);

  // Security / Shop PIN state
  const [newShopPin, setNewShopPin] = useState('');
  const [pinSavedMsg, setPinSavedMsg] = useState<string | null>(null);

  // Google Drive Backup & Auto-Import Inbox state
  const [driveUrl, setDriveUrl] = useState(settings.googleDrive?.webAppUrl || '');
  const [driveSecret, setDriveSecret] = useState('');
  const [driveFolderId, setDriveFolderId] = useState(
    settings.googleDrive?.folderId || '17JaIoirbX-_RJ2xhedkXfpn4axAF5H6s'
  );
  const [driveInboxFolderId, setDriveInboxFolderId] = useState(
    settings.googleDrive?.inboxFolderId || '1g0ZJ4fUlM62zf03KB3Q_c0w7ZLxOL5km'
  );
  const [driveEnabled, setDriveEnabled] = useState(Boolean(settings.googleDrive?.enabled));
  const [driveInboxAutoImport, setDriveInboxAutoImport] = useState(
    settings.googleDrive?.inboxAutoImport !== false
  );
  const [driveStatus, setDriveStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [copiedScript, setCopiedScript] = useState(false);

  // Rentman & Auto-Split Routing state
  const [rentmanToken, setRentmanToken] = useState('');
  const [keywordsText, setKeywordsText] = useState<Record<DepartmentId, string>>(() =>
    Object.fromEntries(
      DEPARTMENTS.map((d) => [
        d.id,
        (settings.rentman.departmentKeywords[d.id] || d.defaultKeywords).join(', '),
      ])
    ) as Record<DepartmentId, string>
  );
  const [routingSavedMsg, setRoutingSavedMsg] = useState<string | null>(null);
  const [testItemText, setTestItemText] = useState('');
  const [testItemResult, setTestItemResult] = useState<DepartmentId | null>(null);
  const [rentmanStatus, setRentmanStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const saveTvSettings = async () => {
    setBusy(true);
    try {
      await onUpdateSettings({
        warehouseName: warehouseName.trim() || 'MAIN WAREHOUSE',
        timeZone,
        tvFontScale,
        tvPageIntervalSeconds: Math.max(5, Number(tvPageInterval) || 18),
        tvRotateIntervalSeconds: Math.max(5, Number(tvRotateInterval) || 20),
        hideLoadedAfterHours: Math.max(0, Number(hideLoadedHours) || 0),
        tvTouchCheckoff,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const saveRoutingRules = async () => {
    setBusy(true);
    setRoutingSavedMsg(null);
    try {
      const parsedKeywords = Object.fromEntries(
        DEPARTMENTS.map((d) => [
          d.id,
          (keywordsText[d.id] || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        ])
      );
      await onUpdateSettings({
        rentman: {
          departmentKeywords: parsedKeywords,
        },
      });
      setRoutingSavedMsg('Auto-Split department rules saved.');
    } finally {
      setBusy(false);
    }
  };

  const runTestItem = async () => {
    if (!testItemText.trim() || !onParseKeep) return;
    try {
      const parsedKeywords = Object.fromEntries(
        DEPARTMENTS.map((d) => [
          d.id,
          (keywordsText[d.id] || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        ])
      ) as Record<DepartmentId, string[]>;

      const data = await onParseKeep(testItemText.trim(), parsedKeywords);
      setTestItemResult(data.items?.[0]?.department || null);
    } catch {
      setTestItemResult(null);
    }
  };

  const saveRentmanSettings = async () => {
    setBusy(true);
    try {
      const parsedKeywords = Object.fromEntries(
        DEPARTMENTS.map((d) => [
          d.id,
          (keywordsText[d.id] || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        ])
      );
      await onUpdateSettings({
        rentman: {
          ...(rentmanToken.trim() ? { apiToken: rentmanToken.trim(), enabled: true } : {}),
          departmentKeywords: parsedKeywords,
        },
      });
      setRentmanToken('');
      setRentmanStatus({ ok: true, message: 'Rentman settings saved.' });
    } finally {
      setBusy(false);
    }
  };

  const handleTestRentman = async () => {
    setBusy(true);
    setRentmanStatus(null);
    try {
      const res = await onTestRentman(rentmanToken.trim() || undefined);
      setRentmanStatus(res);
    } finally {
      setBusy(false);
    }
  };

  const handleSyncRentman = async () => {
    setBusy(true);
    setRentmanStatus(null);
    try {
      if (rentmanToken.trim()) {
        await saveRentmanSettings();
      }
      const res = await onSyncRentman();
      setRentmanStatus({ ok: res.ok, message: res.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Settings className="h-5 w-5 text-sky-400" />
            <h2 className="text-lg font-extrabold text-white">Board Settings & Rentman Sync</h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-800 bg-slate-950/60 px-5 gap-2 pt-2">
          <button
            onClick={() => setTab('tv')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold border-b-2 transition-colors ${
              tab === 'tv'
                ? 'border-sky-400 text-sky-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Tv className="h-3.5 w-3.5" />
            TV Display
          </button>
          <button
            onClick={() => setTab('routing')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold border-b-2 transition-colors ${
              tab === 'routing'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Split className="h-3.5 w-3.5" />
            Auto-Split Rules
          </button>
          <button
            onClick={() => setTab('security')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold border-b-2 transition-colors ${
              tab === 'security'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Lock className="h-3.5 w-3.5" />
            Shop PIN
          </button>
          <button
            onClick={() => setTab('drive')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold border-b-2 transition-colors ${
              tab === 'drive'
                ? 'border-sky-400 text-sky-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <CloudUpload className="h-3.5 w-3.5" />
            Google Drive
          </button>
          <button
            onClick={() => setTab('rentman')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold border-b-2 transition-colors ${
              tab === 'rentman'
                ? 'border-indigo-400 text-indigo-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            Rentman Sync
          </button>
          <button
            onClick={() => setTab('data')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold border-b-2 transition-colors ${
              tab === 'data'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            Shop Data
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'tv' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Warehouse Header Label
                  </label>
                  <input
                    value={warehouseName}
                    onChange={(e) => setWarehouseName(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Warehouse Timezone (TV Clocks)
                  </label>
                  <select
                    value={timeZone}
                    onChange={(e) => setTimeZone(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none"
                  >
                    <option value="America/New_York">Eastern (ET)</option>
                    <option value="America/Chicago">Central (CT)</option>
                    <option value="America/Denver">Mountain (MT)</option>
                    <option value="America/Phoenix">Arizona (MST)</option>
                    <option value="America/Los_Angeles">Pacific (PT)</option>
                    <option value="America/Anchorage">Alaska (AKT)</option>
                    <option value="Pacific/Honolulu">Hawaii (HT)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  TV Text Size / Density
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'normal', label: 'Standard (6 cards)' },
                      { id: 'large', label: 'Large (4 cards)' },
                      { id: 'xlarge', label: 'XL Distance (4 cards)' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTvFontScale(opt.id)}
                      className={`rounded-xl border px-3 py-2.5 text-xs font-bold ${
                        tvFontScale === opt.id
                          ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                          : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Page Cycle (sec)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={tvPageInterval}
                    onChange={(e) => setTvPageInterval(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Dept Rotate (sec)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={tvRotateInterval}
                    onChange={(e) => setTvRotateInterval(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Hide Loaded (hrs)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={168}
                    value={hideLoadedHours}
                    onChange={(e) => setHideLoadedHours(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-white"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 cursor-pointer">
                <div>
                  <div className="text-sm font-bold text-white">Touchscreen TV Checkoff</div>
                  <div className="text-xs text-slate-400">
                    Allow tapping checklist items directly on TV displays (great for touchscreen kiosks).
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={tvTouchCheckoff}
                  onChange={(e) => setTvTouchCheckoff(e.target.checked)}
                  className="h-5 w-5 accent-sky-500"
                />
              </label>

              <div className="flex justify-end pt-2">
                <button
                  onClick={saveTvSettings}
                  disabled={busy}
                  className="rounded-xl bg-sky-500 hover:bg-sky-400 px-5 py-2.5 text-sm font-extrabold text-slate-950"
                >
                  Save TV Display Settings
                </button>
              </div>
            </>
          )}

          {tab === 'routing' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-xs text-emerald-100 leading-relaxed">
                <strong>Automatic Department Routing:</strong> Used by{' '}
                <strong>Paste from Google Keep</strong>, the <strong>Auto-Split</strong> button on
                pull cards, and <strong>Rentman Sync</strong>. Add your shop’s gear nicknames below
                (comma-separated).
              </div>

              <div className="space-y-2.5">
                {DEPARTMENTS.map((d) => (
                  <div key={d.id} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
                    <span className={`text-xs font-extrabold ${d.badgeText}`}>{d.name}</span>
                    <input
                      value={keywordsText[d.id] || ''}
                      onChange={(e) =>
                        setKeywordsText((prev) => ({ ...prev, [d.id]: e.target.value }))
                      }
                      className="sm:col-span-3 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              {/* Live Gear Routing Tester */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                  Test an Item (save rules first if you edited them)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    value={testItemText}
                    onChange={(e) => setTestItemText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        runTestItem();
                      }
                    }}
                    placeholder="e.g., 6x 25' 5 pin DMX  or  4x8 stage deck"
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={runTestItem}
                    className="rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3.5 py-2 text-xs font-bold text-slate-200"
                  >
                    Test
                  </button>
                </div>
                {testItemResult && (
                  <div className="text-xs text-slate-300 pt-1">
                    Routes to:{' '}
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-extrabold ${DEPARTMENT_MAP[testItemResult].badgeBg} ${DEPARTMENT_MAP[testItemResult].badgeText}`}
                    >
                      {DEPARTMENT_MAP[testItemResult].name}
                    </span>
                  </div>
                )}
              </div>

              {routingSavedMsg && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-3 text-xs font-semibold text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  {routingSavedMsg}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busy}
                  onClick={saveRoutingRules}
                  className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-5 py-2.5 text-sm font-extrabold text-slate-950"
                >
                  Save Auto-Split Rules
                </button>
              </div>
            </div>
          )}

          {tab === 'security' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-100 leading-relaxed">
                <strong>Shop PIN Protection:</strong> Locks your Hub, Floor Manager, Activity Log,
                and all edit/delete actions behind a single warehouse PIN. Crew only type it once on
                their phone when scanning a QR code, while your <strong>Roku TVs stay hands-free</strong>{' '}
                (read-only).
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck
                    className={`h-5 w-5 ${
                      settings.pinEnabled ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  />
                  <div>
                    <div className="text-sm font-bold text-white">
                      {settings.pinEnabled ? 'Shop PIN is Active' : 'No Shop PIN Set (Open Access)'}
                    </div>
                    <div className="text-xs text-slate-400">
                      {settings.pinEnabled
                        ? 'Anyone opening the web manager must enter the PIN.'
                        : 'Set a 4–12 character PIN below to lock down public access.'}
                    </div>
                  </div>
                </div>
                {settings.pinEnabled && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      if (!window.confirm('Disable the Shop PIN and allow open web access?')) return;
                      setBusy(true);
                      setPinSavedMsg(null);
                      try {
                        await onUpdateSettings({ shopPin: '' });
                        setPinSavedMsg('Shop PIN disabled.');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="rounded-xl border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 px-3 py-1.5 text-xs font-bold text-rose-200"
                  >
                    Disable PIN
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  {settings.pinEnabled ? 'Change Shop PIN' : 'Set New Shop PIN'}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    value={newShopPin}
                    onChange={(e) => setNewShopPin(e.target.value)}
                    placeholder="e.g., 4820 or wlp2026"
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busy || newShopPin.trim().length < 4}
                    onClick={async () => {
                      setBusy(true);
                      setPinSavedMsg(null);
                      try {
                        await onUpdateSettings({ shopPin: newShopPin.trim() });
                        setNewShopPin('');
                        setPinSavedMsg(
                          'Shop PIN saved! Your device stays signed in; other devices will now need the new PIN.'
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 px-4 py-2.5 text-xs font-extrabold text-slate-950"
                  >
                    Save Shop PIN
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Minimum 4 characters. Changing the PIN immediately signs out old devices.
                </p>
              </div>

              {pinSavedMsg && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-3 text-xs font-semibold text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  {pinSavedMsg}
                </div>
              )}
            </div>
          )}

          {tab === 'drive' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-sky-500/35 bg-sky-500/10 p-3.5 text-xs text-sky-100 leading-relaxed space-y-2.5">
                <div>
                  <strong>Google Drive Backup &amp; Auto-Import Inbox:</strong> Saves daily{' '}
                  <code>.json</code> backups + <code>.csv</code> audit sheets to{' '}
                  <strong>Work / Pulls Backup</strong>, and automatically scans{' '}
                  <strong>Work / Pull Sheets Inbox</strong> every 2 minutes to import Google Keep
                  notes (<code>⋮ → Copy to Google Docs</code>) or <code>.txt</code>/<code>.csv</code>{' '}
                  files straight onto your 7 department TVs.
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`https://drive.google.com/drive/folders/${encodeURIComponent(driveInboxFolderId)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/45 bg-emerald-500/20 hover:bg-emerald-500/30 px-2.5 py-1.5 font-bold text-emerald-200"
                  >
                    <Inbox className="h-3.5 w-3.5" />
                    Open Pull Sheets Inbox
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href={`https://drive.google.com/drive/folders/${encodeURIComponent(driveFolderId)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/20 hover:bg-sky-500/30 px-2.5 py-1.5 font-bold text-sky-200"
                  >
                    Open Pulls Backup
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-white">Auto-Import Pull Sheets Inbox</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Scans Inbox every 2 min, auto-splits by department &amp; moves to Imported.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={driveInboxAutoImport}
                    onChange={(e) => setDriveInboxAutoImport(e.target.checked)}
                    className="h-5 w-5 shrink-0 accent-emerald-500"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-white">Daily Auto-Backup to Drive</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Uploads daily JSON backup &amp; CSV pull audit sheet to Pulls Backup.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={driveEnabled}
                    onChange={(e) => setDriveEnabled(e.target.checked)}
                    className="h-5 w-5 shrink-0 accent-sky-500"
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Google Apps Script Web App URL
                </label>
                <input
                  value={driveUrl}
                  onChange={(e) => setDriveUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Bridge Secret Key
                    </label>
                    <span
                      className={`text-[11px] font-bold ${
                        settings.googleDrive?.hasSecret ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      {settings.googleDrive?.hasSecret ? '● Saved' : '○ Not set'}
                    </span>
                  </div>
                  <input
                    type="password"
                    value={driveSecret}
                    onChange={(e) => setDriveSecret(e.target.value)}
                    placeholder={
                      settings.googleDrive?.hasSecret
                        ? '•••••••• (enter to replace)'
                        : 'Same secret as in Apps Script'
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Inbox Folder ID (Pull Sheets Inbox)
                  </label>
                  <input
                    value={driveInboxFolderId}
                    onChange={(e) => setDriveInboxFolderId(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-emerald-400 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Backup Folder ID (Work / Pulls Backup)
                </label>
                <input
                  value={driveFolderId}
                  onChange={(e) => setDriveFolderId(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setDriveStatus(null);
                    try {
                      await onUpdateSettings({
                        googleDrive: {
                          enabled: driveEnabled,
                          webAppUrl: driveUrl.trim(),
                          folderId: driveFolderId.trim(),
                          inboxFolderId: driveInboxFolderId.trim(),
                          inboxAutoImport: driveInboxAutoImport,
                          ...(driveSecret.trim() ? { secret: driveSecret.trim() } : {}),
                        },
                      });
                      setDriveSecret('');
                      setDriveStatus({ ok: true, message: 'Google Drive settings saved.' });
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="rounded-xl bg-slate-100 hover:bg-white px-4 py-2 text-xs font-extrabold text-slate-950"
                >
                  Save Drive Settings
                </button>

                <button
                  type="button"
                  disabled={busy || !driveUrl.trim()}
                  onClick={async () => {
                    setBusy(true);
                    setDriveStatus(null);
                    try {
                      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
                      if (shopPin) headers['X-Shop-Pin'] = shopPin;
                      const res = await fetch('/api/backup/drive/test', {
                        method: 'POST',
                        headers,
                        body: JSON.stringify({
                          webAppUrl: driveUrl.trim(),
                          folderId: driveFolderId.trim(),
                          ...(driveSecret.trim() ? { secret: driveSecret.trim() } : {}),
                        }),
                      });
                      const data = (await res.json()) as { ok: boolean; message: string };
                      setDriveStatus(data);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-3.5 py-2 text-xs font-bold text-slate-200"
                >
                  Test Connection
                </button>

                <button
                  type="button"
                  disabled={busy || !driveUrl.trim()}
                  onClick={async () => {
                    setBusy(true);
                    setDriveStatus(null);
                    try {
                      await onUpdateSettings({
                        googleDrive: {
                          enabled: driveEnabled,
                          webAppUrl: driveUrl.trim(),
                          folderId: driveFolderId.trim(),
                          inboxFolderId: driveInboxFolderId.trim(),
                          inboxAutoImport: driveInboxAutoImport,
                          ...(driveSecret.trim() ? { secret: driveSecret.trim() } : {}),
                        },
                      });
                      setDriveSecret('');
                      const headers: Record<string, string> = {};
                      if (shopPin) headers['X-Shop-Pin'] = shopPin;
                      const res = await fetch('/api/drive/inbox/sync', {
                        method: 'POST',
                        headers,
                      });
                      const data = (await res.json()) as { ok: boolean; message: string };
                      setDriveStatus(data);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 px-4 py-2 text-xs font-extrabold text-slate-950"
                >
                  <Inbox className="h-3.5 w-3.5" />
                  Sync Inbox Now
                </button>

                <button
                  type="button"
                  disabled={busy || !driveUrl.trim()}
                  onClick={async () => {
                    setBusy(true);
                    setDriveStatus(null);
                    try {
                      await onUpdateSettings({
                        googleDrive: {
                          enabled: true,
                          webAppUrl: driveUrl.trim(),
                          folderId: driveFolderId.trim(),
                          inboxFolderId: driveInboxFolderId.trim(),
                          inboxAutoImport: driveInboxAutoImport,
                          ...(driveSecret.trim() ? { secret: driveSecret.trim() } : {}),
                        },
                      });
                      setDriveEnabled(true);
                      setDriveSecret('');
                      const headers: Record<string, string> = {};
                      if (shopPin) headers['X-Shop-Pin'] = shopPin;
                      const res = await fetch('/api/backup/drive/upload', {
                        method: 'POST',
                        headers,
                      });
                      const data = (await res.json()) as { ok: boolean; message: string };
                      setDriveStatus(data);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 px-4 py-2 text-xs font-extrabold text-slate-950"
                >
                  <CloudUpload className="h-3.5 w-3.5" />
                  Back Up Now
                </button>
              </div>

              {driveStatus && (
                <div
                  className={`flex items-start gap-2 rounded-xl border p-3 text-xs font-semibold ${
                    driveStatus.ok
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                      : 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                  }`}
                >
                  {driveStatus.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  )}
                  <span>{driveStatus.message}</span>
                </div>
              )}

              {(settings.googleDrive?.lastInboxSyncAt || settings.googleDrive?.lastBackedUpAt) && (
                <div className="space-y-0.5 text-xs text-slate-400">
                  {settings.googleDrive?.lastInboxSyncAt && (
                    <p>
                      Last Inbox check:{' '}
                      {new Date(settings.googleDrive.lastInboxSyncAt).toLocaleString()}
                    </p>
                  )}
                  {settings.googleDrive?.lastBackedUpAt && (
                    <p>
                      Last Drive backup:{' '}
                      {new Date(settings.googleDrive.lastBackedUpAt).toLocaleString()}
                    </p>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 flex items-center justify-between gap-2 text-xs text-slate-400">
                <span>Need the updated Apps Script bridge (Backup + Pull Sheets Inbox)?</span>
                <button
                  type="button"
                  onClick={async () => {
                    const secretPlaceholder = driveSecret.trim() || 'CHANGE-ME-TO-A-SECRET-KEY';
                    const code = [
                      `var DEFAULT_FOLDER_ID = '${driveFolderId.trim()}';`,
                      `var DEFAULT_INBOX_FOLDER_ID = '${driveInboxFolderId.trim()}';`,
                      `var SECRET_TOKEN = '${secretPlaceholder}';`,
                      `function jsonOut(obj){return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);}`,
                      `function resolveTargetFile(file){if(file.getMimeType()==='application/vnd.google-apps.shortcut'&&typeof file.getTargetId==='function'){var tid=file.getTargetId();if(tid)return DriveApp.getFileById(tid);}return file;}`,
                      `function exportGoogleFileText(id,m){try{var r=UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(id)+'/export?mimeType='+encodeURIComponent(m),{method:'get',headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},muteHttpExceptions:true});if(r.getResponseCode()===200)return r.getContentText('UTF-8').replace(/^\\uFEFF/,'');throw new Error('HTTP '+r.getResponseCode());}catch(fe){try{var e=Drive.Files.export(id,m,{alt:'media'});return String(e||'').replace(/^\\uFEFF/,'');}catch(ae){var msg=String(ae&&ae.message?ae.message:ae),mt=msg.match(/Response Code:\\s*200\\.\\s*Message:\\s*([\\s\\S]*)/i);if(mt&&mt[1])return mt[1].replace(/^\\uFEFF/,'');throw fe;}}}`,
                      `function extractFileText(file){var actual=resolveTargetFile(file);var mime=actual.getMimeType();if(mime===MimeType.GOOGLE_DOCS||mime==='application/vnd.google-apps.document'){return exportGoogleFileText(actual.getId(),'text/plain');}if(mime===MimeType.GOOGLE_SHEETS||mime==='application/vnd.google-apps.spreadsheet'){return Utilities.parseCsv(exportGoogleFileText(actual.getId(),'text/csv')).map(function(r){return r.join('\\t').trim();}).filter(function(l){return l.length>0;}).join('\\n');}if(mime==='text/plain'||mime==='text/csv'||mime==='text/markdown'||mime==='application/csv'||/\\.(txt|csv|md)$/i.test(actual.getName())){return actual.getBlob().getDataAsString('UTF-8').replace(/^\\uFEFF/,'');}throw new Error('Unsupported file type ('+mime+'). Use Google Docs, Google Sheets, .txt, or .csv.');}`,
                      `function testInbox(){var inf=DriveApp.getFolderById(DEFAULT_INBOX_FOLDER_ID);Logger.log('Inbox folder: '+inf.getName());var it=inf.getFiles(),c=0;while(it.hasNext()){c++;var f=it.next();try{var t=extractFileText(f);Logger.log('READ OK: '+f.getName()+' ('+f.getMimeType()+') -> '+t.length+' chars');}catch(e){Logger.log('READ ERROR: '+f.getName()+' ('+f.getMimeType()+') -> '+e);}}if(c===0)Logger.log('No files found in '+inf.getName());}`,
                      `function getOrCreateImportedSubfolder(parent){var it=parent.getFoldersByName('Imported');return it.hasNext()?it.next():parent.createFolder('Imported');}`,
                      `function doPost(e){try{var d=JSON.parse(e.postData.contents||'{}');if(SECRET_TOKEN&&d.secret!==SECRET_TOKEN)return jsonOut({ok:false,error:'Invalid Google Drive bridge secret token.'});var folderId=d.folderId||DEFAULT_FOLDER_ID;var inboxFolderId=d.inboxFolderId||DEFAULT_INBOX_FOLDER_ID;if(d.action==='ping'){var folder=DriveApp.getFolderById(folderId),c=0,it=folder.getFiles();while(it.hasNext()){it.next();c++;}var inName='';try{inName=DriveApp.getFolderById(inboxFolderId).getName();}catch(ig){}return jsonOut({ok:true,folderName:folder.getName(),inboxFolderName:inName,fileCount:c});}if(d.action==='upload'){var bf=DriveApp.getFolderById(folderId),ex=bf.getFilesByName(String(d.filename||'pullboard-backup.json')),f;if(ex.hasNext()){f=ex.next();f.setContent(String(d.content||''));}else{f=bf.createFile(String(d.filename||'pullboard-backup.json'),String(d.content||''),String(d.mimeType||'application/json'));}return jsonOut({ok:true,id:f.getId(),name:f.getName(),url:f.getUrl()});}if(d.action==='list'){var lf=DriveApp.getFolderById(folderId),out=[],it2=lf.getFiles();while(it2.hasNext()){var f2=it2.next();out.push({id:f2.getId(),name:f2.getName(),mimeType:f2.getMimeType(),sizeBytes:f2.getSize(),modifiedAt:f2.getLastUpdated().toISOString(),url:f2.getUrl()});}out.sort(function(a,b){return a.modifiedAt<b.modifiedAt?1:-1;});return jsonOut({ok:true,files:out.slice(0,60)});}if(d.action==='download'){var t=DriveApp.getFileById(String(d.fileId||''));return jsonOut({ok:true,id:t.getId(),name:t.getName(),content:t.getBlob().getDataAsString('UTF-8')});}if(d.action==='listInbox'){var inf=DriveApp.getFolderById(inboxFolderId),inOut=[],sk=[],itIn=inf.getFiles();while(itIn.hasNext()){var df=itIn.next();try{var txt=extractFileText(df);if(txt&&txt.trim().length>0){inOut.push({id:df.getId(),name:df.getName(),mimeType:df.getMimeType(),modifiedAt:df.getLastUpdated().toISOString(),url:df.getUrl(),text:txt});}else{sk.push({name:df.getName(),mimeType:df.getMimeType(),reason:'Document text was empty.'});}}catch(re){sk.push({name:df.getName(),mimeType:df.getMimeType(),reason:String(re)});}}return jsonOut({ok:true,folderName:inf.getName(),files:inOut,skipped:sk});}if(d.action==='markImported'){var inp=DriveApp.getFolderById(inboxFolderId),sub=getOrCreateImportedSubfolder(inp),mt=DriveApp.getFileById(String(d.fileId||''));mt.moveTo(sub);return jsonOut({ok:true,movedTo:sub.getName()});}return jsonOut({ok:false,error:'Unknown action: '+d.action});}catch(err){return jsonOut({ok:false,error:String(err)});}}`,
                    ].join('\n');
                    await navigator.clipboard.writeText(code).catch(() => {});
                    setCopiedScript(true);
                    window.setTimeout(() => setCopiedScript(false), 2500);
                  }}
                  className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 font-bold text-sky-300"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copiedScript ? 'Copied Script!' : 'Copy Apps Script'}
                </button>
              </div>
            </div>
          )}

          {tab === 'rentman' && (
            <>
              <div className="rounded-xl border border-indigo-500/35 bg-indigo-500/10 p-3.5 text-xs text-indigo-100 leading-relaxed">
                <strong>Ready for your Rentman transition:</strong> Add your Rentman Public API
                Bearer Token whenever you’re ready. Synced Rentman pull sheets run seamlessly
                alongside manual / Google Keep sheets and automatically route equipment into your 6
                department TV boards.
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Rentman API Token
                  </label>
                  <span
                    className={`text-xs font-bold ${
                      settings.rentman.hasToken ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    {settings.rentman.hasToken ? '● Token Stored' : '○ Not Configured'}
                  </span>
                </div>
                <input
                  type="password"
                  value={rentmanToken}
                  onChange={(e) => setRentmanToken(e.target.value)}
                  placeholder={
                    settings.rentman.hasToken
                      ? '•••••••••••••••• (enter new token to replace)'
                      : 'Paste Rentman API Bearer token...'
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-white placeholder-slate-500 focus:border-indigo-400 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleTestRentman}
                  className="rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3.5 py-2 text-xs font-bold text-slate-200"
                >
                  Test Connection
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSyncRentman}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 px-4 py-2 text-xs font-extrabold text-white"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                  Sync Projects from Rentman Now
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={saveRentmanSettings}
                  className="rounded-xl bg-slate-100 hover:bg-white px-3.5 py-2 text-xs font-extrabold text-slate-950"
                >
                  Save Rules & Token
                </button>
              </div>

              {rentmanStatus && (
                <div
                  className={`flex items-start gap-2 rounded-xl border p-3 text-xs font-semibold ${
                    rentmanStatus.ok
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                      : 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                  }`}
                >
                  {rentmanStatus.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  )}
                  <span>{rentmanStatus.message}</span>
                </div>
              )}

              {settings.rentman.lastSyncedAt && (
                <p className="text-xs text-slate-400">
                  Last synced: {new Date(settings.rentman.lastSyncedAt).toLocaleString()}
                </p>
              )}

              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 flex items-center justify-between text-xs text-slate-400">
                <span>Department keyword rules are shared with Google Keep Auto-Split.</span>
                <button
                  type="button"
                  onClick={() => setTab('routing')}
                  className="font-bold text-emerald-300 hover:text-emerald-200 shrink-0 ml-2"
                >
                  Edit Auto-Split Rules →
                </button>
              </div>
            </>
          )}

          {tab === 'data' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-white">Load Sample Warehouse Pulls</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Adds realistic demo pull sheets across all 6 departments to preview TV layouts.
                  </p>
                </div>
                <button
                  onClick={async () => {
                    await onSeedDemo();
                    onClose();
                  }}
                  className="shrink-0 rounded-xl bg-sky-500/20 border border-sky-400/40 hover:bg-sky-500/30 px-4 py-2 text-xs font-bold text-sky-200"
                >
                  Load Demo Data
                </button>
              </div>

              <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-4 flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-rose-200">Clear All Pull Sheets</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Wipes demo or old pull sheets so you can start fresh with your real jobs.
                  </p>
                </div>
                {!confirmClear ? (
                  <button
                    onClick={() => setConfirmClear(true)}
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-500/15 hover:bg-rose-500/25 px-4 py-2 text-xs font-bold text-rose-200"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear Board
                  </button>
                ) : (
                  <button
                    onClick={async () => {
                      await onClearAll();
                      setConfirmClear(false);
                      onClose();
                    }}
                    className="shrink-0 rounded-xl bg-rose-500 hover:bg-rose-400 px-4 py-2 text-xs font-extrabold text-white"
                  >
                    Confirm Wipe All
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
