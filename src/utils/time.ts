import type { PullSheet } from '../../shared/types';

export type UrgencyLevel = 'overdue' | 'soon' | 'today' | 'upcoming' | 'done';

export interface LoadOutTiming {
  urgency: UrgencyLevel;
  countdownLabel: string;
  formattedDateTime: string;
  msRemaining: number;
}

export function getLoadOutTiming(pull: PullSheet, nowMs: number = Date.now()): LoadOutTiming {
  const targetMs = Date.parse(pull.loadOutAt);
  const safeTarget = Number.isNaN(targetMs) ? nowMs : targetMs;
  const diffMs = safeTarget - nowMs;

  const dateObj = new Date(safeTarget);
  const nowObj = new Date(nowMs);
  const isSameDay =
    dateObj.getFullYear() === nowObj.getFullYear() &&
    dateObj.getMonth() === nowObj.getMonth() &&
    dateObj.getDate() === nowObj.getDate();

  const tomorrowObj = new Date(nowMs + 24 * 3600 * 1000);
  const isTomorrow =
    dateObj.getFullYear() === tomorrowObj.getFullYear() &&
    dateObj.getMonth() === tomorrowObj.getMonth() &&
    dateObj.getDate() === tomorrowObj.getDate();

  const timePart = dateObj.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });

  let formattedDateTime: string;
  if (isSameDay) {
    formattedDateTime = `Today ${timePart}`;
  } else if (isTomorrow) {
    formattedDateTime = `Tomorrow ${timePart}`;
  } else {
    const dayPart = dateObj.toLocaleDateString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
    formattedDateTime = `${dayPart} • ${timePart}`;
  }

  if (pull.status === 'loaded') {
    return {
      urgency: 'done',
      countdownLabel: 'LOADED',
      formattedDateTime,
      msRemaining: diffMs,
    };
  }

  const absMinutes = Math.round(Math.abs(diffMs) / 60000);
  const hours = Math.floor(absMinutes / 60);
  const mins = absMinutes % 60;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;

  const formatDuration = () => {
    if (days >= 1) return `${days}d ${remHours}h`;
    if (hours >= 1) return `${hours}h ${mins}m`;
    return `${Math.max(1, mins)}m`;
  };

  if (diffMs < 0) {
    return {
      urgency: 'overdue',
      countdownLabel: `OVERDUE ${formatDuration()}`,
      formattedDateTime,
      msRemaining: diffMs,
    };
  }

  if (diffMs <= 4 * 3600 * 1000) {
    return {
      urgency: 'soon',
      countdownLabel: `IN ${formatDuration()}`,
      formattedDateTime,
      msRemaining: diffMs,
    };
  }

  if (isSameDay) {
    return {
      urgency: 'today',
      countdownLabel: `IN ${formatDuration()}`,
      formattedDateTime,
      msRemaining: diffMs,
    };
  }

  return {
    urgency: 'upcoming',
    countdownLabel: `IN ${formatDuration()}`,
    formattedDateTime,
    msRemaining: diffMs,
  };
}

export function sortPullsForBoard(pulls: PullSheet[], hideLoadedAfterHours: number): PullSheet[] {
  const now = Date.now();
  const cutoffMs = hideLoadedAfterHours * 3600 * 1000;

  const visible = pulls.filter((p) => {
    if (p.status !== 'loaded') return true;
    if (hideLoadedAfterHours <= 0) return false;
    const loadedTs = Date.parse(p.loadedAt || p.updatedAt);
    if (Number.isNaN(loadedTs)) return true;
    return now - loadedTs <= cutoffMs;
  });

  const statusOrder: Record<PullSheet['status'], number> = {
    pulling: 0,
    to_pull: 1,
    prepped: 2,
    loaded: 3,
  };

  const priorityWeight: Record<PullSheet['priority'], number> = {
    urgent: 0,
    high: 1,
    normal: 2,
  };

  return [...visible].sort((a, b) => {
    // Loaded cards always at the end
    if (a.status === 'loaded' && b.status !== 'loaded') return 1;
    if (b.status === 'loaded' && a.status !== 'loaded') return -1;

    // Overdue cards always rise to top
    const aTime = Date.parse(a.loadOutAt) || 0;
    const bTime = Date.parse(b.loadOutAt) || 0;
    const aOverdue = aTime < now && a.status !== 'loaded';
    const bOverdue = bTime < now && b.status !== 'loaded';
    if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;

    // Otherwise sort by load-out time, then priority, then status
    if (aTime !== bTime) return aTime - bTime;
    if (priorityWeight[a.priority] !== priorityWeight[b.priority]) {
      return priorityWeight[a.priority] - priorityWeight[b.priority];
    }
    return statusOrder[a.status] - statusOrder[b.status];
  });
}

export function toLocalDateTimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
