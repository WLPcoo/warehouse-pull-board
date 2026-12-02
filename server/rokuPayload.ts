import { DEPARTMENT_MAP, DEPARTMENTS, STATUS_MAP } from '../shared/departments.ts';
import type { DepartmentId, PullSheet } from '../shared/types.ts';
import { getPublicSettings, listPullSheets } from './db.ts';

function hexToRokuColor(hex: string, alpha = 'FF'): string {
  const clean = hex.replace('#', '').toUpperCase();
  return `0x${clean}${alpha}`;
}

function getDayKeyInTz(date: Date, timeZone: string): string {
  try {
    return date.toLocaleDateString('en-CA', { timeZone }); // YYYY-MM-DD
  } catch {
    return date.toLocaleDateString('en-CA');
  }
}

function formatTiming(pull: PullSheet, nowMs: number, timeZone: string) {
  const targetMs = Date.parse(pull.loadOutAt);
  const safeTarget = Number.isNaN(targetMs) ? nowMs : targetMs;
  const diffMs = safeTarget - nowMs;

  const dateObj = new Date(safeTarget);
  const nowObj = new Date(nowMs);
  const tomorrowObj = new Date(nowMs + 24 * 3600 * 1000);

  const targetDay = getDayKeyInTz(dateObj, timeZone);
  const isSameDay = targetDay === getDayKeyInTz(nowObj, timeZone);
  const isTomorrow = targetDay === getDayKeyInTz(tomorrowObj, timeZone);

  let timePart: string;
  let dayPart: string;
  try {
    timePart = dateObj.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone,
    });
    dayPart = dateObj.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone,
    });
  } catch {
    timePart = dateObj.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    dayPart = dateObj.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  }

  let formattedDateTime: string;
  if (isSameDay) {
    formattedDateTime = `Today ${timePart}`;
  } else if (isTomorrow) {
    formattedDateTime = `Tomorrow ${timePart}`;
  } else {
    formattedDateTime = `${dayPart} ${timePart}`;
  }

  if (pull.status === 'loaded') {
    return {
      urgency: 'done',
      countdownLabel: 'LOADED',
      countdownBg: '0x5B21B6FF',
      countdownText: '0xEDE9FEFF',
      formattedDateTime,
    };
  }

  const absMinutes = Math.round(Math.abs(diffMs) / 60000);
  const hours = Math.floor(absMinutes / 60);
  const mins = absMinutes % 60;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;

  const dur =
    days >= 1 ? `${days}d ${remHours}h` : hours >= 1 ? `${hours}h ${mins}m` : `${Math.max(1, mins)}m`;

  if (diffMs < 0) {
    return {
      urgency: 'overdue',
      countdownLabel: `OVERDUE ${dur}`,
      countdownBg: '0xF43F5EFF',
      countdownText: '0xFFFFFFFF',
      formattedDateTime,
    };
  }

  if (diffMs <= 4 * 3600 * 1000) {
    return {
      urgency: 'soon',
      countdownLabel: `IN ${dur}`,
      countdownBg: '0xFBBF24FF',
      countdownText: '0x020617FF',
      formattedDateTime,
    };
  }

  return {
    urgency: isSameDay ? 'today' : 'upcoming',
    countdownLabel: `IN ${dur}`,
    countdownBg: '0x1E293BFF',
    countdownText: '0xE2E8F0FF',
    formattedDateTime,
  };
}

const STATUS_COLORS: Record<PullSheet['status'], { bg: string; text: string }> = {
  to_pull: { bg: '0x334155FF', text: '0xE2E8F0FF' },
  pulling: { bg: '0x0369A1FF', text: '0xE0F2FEFF' },
  prepped: { bg: '0x047857FF', text: '0xD1FAE5FF' },
  loaded: { bg: '0x5B21B6FF', text: '0xEDE9FEFF' },
};

export function buildRokuBoardPayload(deptParam?: string, publicOrigin?: string) {
  const settings = getPublicSettings();
  const timeZone = settings.timeZone || 'America/New_York';
  const nowMs = Date.now();
  const cutoffMs = settings.hideLoadedAfterHours * 3600 * 1000;

  const isSpecificDept = Boolean(deptParam && deptParam !== 'all' && deptParam in DEPARTMENT_MAP);
  const deptId: DepartmentId | 'all' = isSpecificDept ? (deptParam as DepartmentId) : 'all';
  const deptMeta = isSpecificDept ? DEPARTMENT_MAP[deptId as DepartmentId] : null;

  let pulls = listPullSheets();
  if (isSpecificDept) {
    pulls = pulls.filter((p) => p.department === deptId);
  }

  // Filter old loaded pulls
  pulls = pulls.filter((p) => {
    if (p.status !== 'loaded') return true;
    if (settings.hideLoadedAfterHours <= 0) return false;
    const loadedTs = Date.parse(p.loadedAt || p.updatedAt);
    if (Number.isNaN(loadedTs)) return true;
    return nowMs - loadedTs <= cutoffMs;
  });

  // Sort overdue first, then load-out time, loaded last
  pulls.sort((a, b) => {
    if (a.status === 'loaded' && b.status !== 'loaded') return 1;
    if (b.status === 'loaded' && a.status !== 'loaded') return -1;
    const aTime = Date.parse(a.loadOutAt) || 0;
    const bTime = Date.parse(b.loadOutAt) || 0;
    const aOver = aTime < nowMs && a.status !== 'loaded';
    const bOver = bTime < nowMs && b.status !== 'loaded';
    if (aOver !== bOver) return aOver ? -1 : 1;
    return aTime - bTime;
  });

  let overdue = 0;
  let toPull = 0;
  let pulling = 0;
  let prepped = 0;
  const boardAlerts: string[] = [];

  const formattedPulls = pulls.map((p) => {
    const pDept = DEPARTMENT_MAP[p.department];
    const pStatus = STATUS_MAP[p.status];
    const timing = formatTiming(p, nowMs, timeZone);

    if (p.status === 'to_pull') toPull++;
    else if (p.status === 'pulling') pulling++;
    else if (p.status === 'prepped') prepped++;
    if (timing.urgency === 'overdue') overdue++;

    const totalItems = p.items.length;
    const pulledCount = p.items.filter((i) => i.pulled).length;
    const progressPct = totalItems > 0 ? Math.round((pulledCount / totalItems) * 100) : 0;

    // Show unpulled items first on TV so crew immediately sees what's left to grab
    // Send up to 40 items so 1-3 pull full-screen layouts can show every item without clipping
    const sortedItems = [...p.items].sort((a, b) => Number(a.pulled) - Number(b.pulled));
    const displayItems = sortedItems.slice(0, 40).map((item) => {
      const cleanName = item.name.replace(/\t+/g, ' ').replace(/\s{2,}/g, ' ').trim();
      const byTag = item.pulled && item.pulledBy ? `  (${item.pulledBy})` : '';
      return {
        name: cleanName,
        quantity: item.quantity,
        pulled: item.pulled,
        pulledBy: item.pulledBy || '',
        label: `${item.pulled ? '[X]' : '[ ]'}  ${item.quantity}x  ${cleanName}${byTag}`,
      };
    });

    const stCol = STATUS_COLORS[p.status];
    const logisticsParts = [p.dockBay, p.assignedTo].filter(Boolean);
    const openFlags = (p.comments || []).filter((c) => c.flagged && !c.resolved);
    const flagNoteParts = openFlags.map((c) => `[FLAG - ${c.author}: ${c.message}]`);
    const combinedNotes = [...flagNoteParts, p.notes || ''].filter(Boolean).join('   •   ');

    for (const flag of openFlags) {
      const prefix = !isSpecificDept ? `${pDept.shortName} • ${p.jobName}` : p.jobName;
      boardAlerts.push(`[${prefix}] ${flag.author}: ${flag.message}`);
    }

    return {
      id: p.id,
      jobName: p.jobName,
      jobNumber:
        openFlags.length > 0
          ? `${p.jobNumber ? `${p.jobNumber}  •  ` : ''}${openFlags.length} FLAG${openFlags.length === 1 ? '' : 'S'}`
          : p.jobNumber || '',
      department: p.department,
      departmentShort: pDept.shortName,
      departmentColor: hexToRokuColor(pDept.accentHex),
      accentColor:
        timing.urgency === 'overdue' || openFlags.length > 0
          ? '0xF43F5EFF'
          : hexToRokuColor(pDept.accentHex),
      status: p.status,
      statusLabel: pStatus.shortLabel,
      statusBg: stCol.bg,
      statusText: stCol.text,
      priority: p.priority,
      isUrgent: (p.priority === 'urgent' || openFlags.length > 0) && p.status !== 'loaded',
      urgency: timing.urgency,
      countdownLabel: timing.countdownLabel,
      countdownBg: timing.countdownBg,
      countdownText: timing.countdownText,
      formattedDateTime: timing.formattedDateTime,
      logisticsLine: logisticsParts.join('  •  '),
      notes: combinedNotes,
      source: p.source,
      pulledCount,
      totalItems,
      progressPct,
      progressLabel: `${pulledCount}/${totalItems} pulled`,
      items: displayItems,
      moreItemsCount: Math.max(0, sortedItems.length - displayItems.length),
    };
  });

  const nowDate = new Date(nowMs);
  let clockTime: string;
  let clockDate: string;
  try {
    clockTime = nowDate.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone,
    });
    clockDate = nowDate.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      timeZone,
    });
  } catch {
    clockTime = nowDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    clockDate = nowDate.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  }

  const cleanOrigin = (publicOrigin || '').replace(/\/+$/, '');
  const manageUrl = cleanOrigin
    ? `${cleanOrigin}/manage${isSpecificDept ? `?dept=${deptId}` : ''}`
    : '';
  const qrImageUrl = cleanOrigin
    ? `${cleanOrigin}/api/qr?dept=${encodeURIComponent(deptId)}`
    : '';

  return {
    ok: true,
    warehouseName: settings.warehouseName,
    departmentId: deptId,
    departmentName: deptMeta ? `${deptMeta.name} Pull Board` : 'All-Warehouse Pull Board',
    accentColor: deptMeta ? hexToRokuColor(deptMeta.accentHex) : '0x38BDF8FF',
    showDepartmentBadge: !isSpecificDept,
    manageUrl,
    qrImageUrl,
    clockTime,
    clockDate,
    alertCount: boardAlerts.length,
    alertTickerText: boardAlerts.join('     ///     '),
    pageIntervalSeconds: settings.tvPageIntervalSeconds,
    rotateIntervalSeconds: settings.tvRotateIntervalSeconds,
    counts: {
      overdue,
      toPull,
      pulling,
      prepped,
      total: formattedPulls.length,
    },
    departments: DEPARTMENTS.map((d) => ({
      id: d.id,
      name: d.name,
      shortName: d.shortName,
      color: hexToRokuColor(d.accentHex),
    })),
    pulls: formattedPulls,
  };
}
