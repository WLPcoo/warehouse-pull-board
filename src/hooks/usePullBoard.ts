import { useCallback, useEffect, useState } from 'react';
import type {
  ActivityEntry,
  BoardSettings,
  CreatePullSheetInput,
  DepartmentId,
  NetworkInfo,
  PullSheet,
  UpdatePullSheetInput,
} from '../../shared/types';

export interface ParsedKeepPreview {
  suggestedJobName?: string;
  suggestedJobNumber?: string;
  suggestedDockBay?: string;
  suggestedAssignedTo?: string;
  suggestedNotes?: string;
  items: Array<{
    name: string;
    quantity: number;
    pulled: boolean;
    department: DepartmentId;
    notes?: string;
  }>;
}

const DEFAULT_SETTINGS: BoardSettings = {
  warehouseName: 'MAIN WAREHOUSE',
  timeZone: 'America/New_York',
  tvPageIntervalSeconds: 18,
  tvRotateIntervalSeconds: 20,
  hideLoadedAfterHours: 12,
  tvFontScale: 'normal',
  tvTouchCheckoff: false,
  rentman: {
    enabled: false,
    hasToken: false,
    lastSyncedAt: null,
    lastSyncError: null,
    autoSyncMinutes: 5,
    departmentKeywords: {
      audio: [],
      lighting: [],
      video: [],
      'staging-rigging': [],
      'power-cable': [],
      trucking: [],
    },
  },
};

export interface GlobalEventUpdateInput {
  pullIds: string[];
  jobName?: string;
  jobNumber?: string;
  clientName?: string;
  loadOutAt?: string;
  dockBay?: string;
  priority?: PullSheet['priority'];
  status?: PullSheet['status'] | '';
  assignedTo?: string;
  applyAssignedTo?: boolean;
  notes?: string;
  notesMode?: 'keep' | 'replace' | 'append';
}

const CREW_STORAGE_KEY = 'pullboard_crew_name';

export function usePullBoard() {
  const [pulls, setPulls] = useState<PullSheet[]>([]);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [knownCrewNames, setKnownCrewNames] = useState<string[]>([]);
  const [crewName, setCrewNameState] = useState<string>(() => {
    try {
      return window.localStorage.getItem(CREW_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [settings, setSettings] = useState<BoardSettings>(DEFAULT_SETTINGS);
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string>(new Date().toISOString());

  const setCrewName = useCallback((nextName: string) => {
    const clean = nextName.trim();
    setCrewNameState(clean);
    try {
      if (clean) window.localStorage.setItem(CREW_STORAGE_KEY, clean);
      else window.localStorage.removeItem(CREW_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const authHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (crewName.trim()) {
      headers['X-Crew-Name'] = crewName.trim();
    }
    return headers;
  }, [crewName]);

  const fetchPulls = useCallback(async () => {
    const res = await fetch('/api/pulls');
    if (!res.ok) throw new Error('Failed to load pulls');
    const data = (await res.json()) as { pulls: PullSheet[] };
    setPulls(data.pulls);
    setLastUpdatedAt(new Date().toISOString());
  }, []);

  const fetchActivity = useCallback(async () => {
    try {
      const res = await fetch('/api/activity?limit=200');
      if (res.ok) {
        const data = (await res.json()) as {
          activity: ActivityEntry[];
          crewNames: string[];
        };
        setActivity(data.activity);
        setKnownCrewNames(data.crewNames);
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchSettings = useCallback(async () => {
    const res = await fetch('/api/settings');
    if (!res.ok) throw new Error('Failed to load settings');
    const data = (await res.json()) as { settings: BoardSettings };
    setSettings(data.settings);
  }, []);

  const fetchNetworkInfo = useCallback(async () => {
    try {
      const res = await fetch('/api/network-info');
      if (res.ok) {
        setNetworkInfo((await res.json()) as NetworkInfo);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([fetchPulls(), fetchActivity(), fetchSettings(), fetchNetworkInfo()])
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    // Live SSE connection with automatic reconnect
    let es: EventSource | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (!active) return;
      es = new EventSource('/api/events');
      es.onopen = () => {
        if (active) setConnected(true);
      };
      es.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as { type: string };
          if (msg.type === 'pulls_updated') {
            fetchPulls().catch(() => {});
            fetchActivity().catch(() => {});
          } else if (msg.type === 'settings_updated') {
            fetchSettings().catch(() => {});
          }
        } catch {
          // ignore heartbeats
        }
      };
      es.onerror = () => {
        if (!active) return;
        setConnected(false);
        es?.close();
        reconnectTimer = window.setTimeout(connect, 3000);
      };
    };

    connect();

    // Safety fallback poll every 60s in case a TV browser drops SSE silently
    const fallbackInterval = window.setInterval(() => {
      fetchPulls().catch(() => {});
      fetchActivity().catch(() => {});
    }, 60000);

    return () => {
      active = false;
      es?.close();
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      window.clearInterval(fallbackInterval);
    };
  }, [fetchPulls, fetchActivity, fetchSettings, fetchNetworkInfo]);

  const createPull = useCallback(async (input: CreatePullSheetInput) => {
    const res = await fetch('/api/pulls', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error('Failed to create pull sheet');
    const data = (await res.json()) as { pull: PullSheet };
    setPulls((prev) => [...prev, data.pull]);
    return data.pull;
  }, [authHeaders]);

  const updatePull = useCallback(async (id: string, patch: UpdatePullSheetInput) => {
    const res = await fetch(`/api/pulls/${id}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify(patch),
    });
    if (!res.ok) throw new Error('Failed to update pull sheet');
    const data = (await res.json()) as { pull: PullSheet };
    setPulls((prev) => prev.map((p) => (p.id === id ? data.pull : p)));
    return data.pull;
  }, [authHeaders]);

  const toggleItem = useCallback(async (sheetId: string, itemId: string) => {
    const actor = crewName.trim();
    const nowIso = new Date().toISOString();
    // Optimistic UI update for instant feedback on warehouse phones/tablets
    setPulls((prev) =>
      prev.map((sheet) => {
        if (sheet.id !== sheetId) return sheet;
        const nextItems = sheet.items.map((item) =>
          item.id === itemId
            ? {
                ...item,
                pulled: !item.pulled,
                pulledBy: !item.pulled ? actor || undefined : undefined,
                pulledAt: !item.pulled ? nowIso : undefined,
              }
            : item
        );
        const targetNowPulled = nextItems.find((i) => i.id === itemId)?.pulled;
        const nextStatus =
          targetNowPulled && sheet.status === 'to_pull' ? 'pulling' : sheet.status;
        return { ...sheet, status: nextStatus, items: nextItems };
      })
    );

    const res = await fetch(`/api/pulls/${sheetId}/items/${itemId}/toggle`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ actor }),
    });
    if (res.ok) {
      const data = (await res.json()) as { pull: PullSheet };
      setPulls((prev) => prev.map((p) => (p.id === sheetId ? data.pull : p)));
      fetchActivity().catch(() => {});
    } else {
      fetchPulls().catch(() => {});
    }
  }, [crewName, authHeaders, fetchPulls, fetchActivity]);

  const duplicatePull = useCallback(async (id: string) => {
    const res = await fetch(`/api/pulls/${id}/duplicate`, {
      method: 'POST',
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error('Failed to duplicate pull sheet');
    const data = (await res.json()) as { pull: PullSheet };
    setPulls((prev) => [...prev, data.pull]);
    return data.pull;
  }, [authHeaders]);

  const autoSplitPull = useCallback(async (id: string) => {
    const res = await fetch(`/api/pulls/${id}/auto-split`, {
      method: 'POST',
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error('Failed to auto-split pull sheet');
    const data = (await res.json()) as {
      ok: boolean;
      departmentsCount?: number;
      pulls: PullSheet[];
    };
    await fetchPulls();
    return data;
  }, [authHeaders, fetchPulls]);

  const deletePull = useCallback(async (id: string) => {
    setPulls((prev) => prev.filter((p) => p.id !== id));
    const res = await fetch(`/api/pulls/${id}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    if (!res.ok) {
      fetchPulls().catch(() => {});
    }
  }, [authHeaders, fetchPulls]);

  const clearActivity = useCallback(async () => {
    const res = await fetch('/api/activity', { method: 'DELETE' });
    if (res.ok) {
      setActivity([]);
    }
  }, []);

  const updateEventGlobal = useCallback(
    async (input: GlobalEventUpdateInput) => {
      const res = await fetch('/api/events-global', {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error('Failed to update event globally');
      await Promise.all([fetchPulls(), fetchActivity()]);
    },
    [authHeaders, fetchPulls, fetchActivity]
  );

  const deleteEventGlobal = useCallback(
    async (pullIds: string[]) => {
      const res = await fetch('/api/events-global/delete', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ pullIds }),
      });
      if (!res.ok) throw new Error('Failed to delete event');
      await Promise.all([fetchPulls(), fetchActivity()]);
    },
    [authHeaders, fetchPulls, fetchActivity]
  );

  const parseKeepText = useCallback(async (text: string): Promise<ParsedKeepPreview> => {
    const res = await fetch('/api/pulls/parse-keep', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) throw new Error('Failed to parse Keep text');
    return (await res.json()) as ParsedKeepPreview;
  }, []);

  const updateBoardSettings = useCallback(async (patch: Record<string, unknown>) => {
    const res = await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) throw new Error('Failed to update settings');
    const data = (await res.json()) as { settings: BoardSettings };
    setSettings(data.settings);
    return data.settings;
  }, []);

  const seedDemo = useCallback(async () => {
    const res = await fetch('/api/pulls/demo/seed', { method: 'POST' });
    if (res.ok) {
      await fetchPulls();
    }
  }, [fetchPulls]);

  const clearAllPulls = useCallback(async () => {
    const res = await fetch('/api/pulls/all', { method: 'DELETE' });
    if (res.ok) {
      setPulls([]);
    }
  }, []);

  const testRentman = useCallback(async (apiToken?: string) => {
    const res = await fetch('/api/rentman/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(apiToken ? { apiToken } : {}),
    });
    return (await res.json()) as { ok: boolean; message: string; projectCount?: number };
  }, []);

  const syncRentman = useCallback(async () => {
    const res = await fetch('/api/rentman/sync', { method: 'POST' });
    const data = (await res.json()) as {
      ok: boolean;
      syncedSheets: number;
      projectsScanned: number;
      message: string;
    };
    await Promise.all([fetchPulls(), fetchSettings()]);
    return data;
  }, [fetchPulls, fetchSettings]);

  return {
    pulls,
    activity,
    knownCrewNames,
    crewName,
    setCrewName,
    settings,
    networkInfo,
    loading,
    connected,
    lastUpdatedAt,
    createPull,
    updatePull,
    toggleItem,
    duplicatePull,
    autoSplitPull,
    deletePull,
    updateEventGlobal,
    deleteEventGlobal,
    clearActivity,
    parseKeepText,
    updateBoardSettings,
    seedDemo,
    clearAllPulls,
    testRentman,
    syncRentman,
    refresh: fetchPulls,
  };
}
