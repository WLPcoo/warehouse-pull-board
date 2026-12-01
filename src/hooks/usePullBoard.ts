import { useCallback, useEffect, useState } from 'react';
import type {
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

export function usePullBoard() {
  const [pulls, setPulls] = useState<PullSheet[]>([]);
  const [settings, setSettings] = useState<BoardSettings>(DEFAULT_SETTINGS);
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string>(new Date().toISOString());

  const fetchPulls = useCallback(async () => {
    const res = await fetch('/api/pulls');
    if (!res.ok) throw new Error('Failed to load pulls');
    const data = (await res.json()) as { pulls: PullSheet[] };
    setPulls(data.pulls);
    setLastUpdatedAt(new Date().toISOString());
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
    Promise.all([fetchPulls(), fetchSettings(), fetchNetworkInfo()])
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
    }, 60000);

    return () => {
      active = false;
      es?.close();
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      window.clearInterval(fallbackInterval);
    };
  }, [fetchPulls, fetchSettings, fetchNetworkInfo]);

  const createPull = useCallback(async (input: CreatePullSheetInput) => {
    const res = await fetch('/api/pulls', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error('Failed to create pull sheet');
    const data = (await res.json()) as { pull: PullSheet };
    setPulls((prev) => [...prev, data.pull]);
    return data.pull;
  }, []);

  const updatePull = useCallback(async (id: string, patch: UpdatePullSheetInput) => {
    const res = await fetch(`/api/pulls/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) throw new Error('Failed to update pull sheet');
    const data = (await res.json()) as { pull: PullSheet };
    setPulls((prev) => prev.map((p) => (p.id === id ? data.pull : p)));
    return data.pull;
  }, []);

  const toggleItem = useCallback(async (sheetId: string, itemId: string) => {
    // Optimistic UI update for instant feedback on warehouse phones/tablets
    setPulls((prev) =>
      prev.map((sheet) => {
        if (sheet.id !== sheetId) return sheet;
        const nextItems = sheet.items.map((item) =>
          item.id === itemId ? { ...item, pulled: !item.pulled } : item
        );
        const targetNowPulled = nextItems.find((i) => i.id === itemId)?.pulled;
        const nextStatus =
          targetNowPulled && sheet.status === 'to_pull' ? 'pulling' : sheet.status;
        return { ...sheet, status: nextStatus, items: nextItems };
      })
    );

    const res = await fetch(`/api/pulls/${sheetId}/items/${itemId}/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      const data = (await res.json()) as { pull: PullSheet };
      setPulls((prev) => prev.map((p) => (p.id === sheetId ? data.pull : p)));
    } else {
      fetchPulls().catch(() => {});
    }
  }, [fetchPulls]);

  const duplicatePull = useCallback(async (id: string) => {
    const res = await fetch(`/api/pulls/${id}/duplicate`, { method: 'POST' });
    if (!res.ok) throw new Error('Failed to duplicate pull sheet');
    const data = (await res.json()) as { pull: PullSheet };
    setPulls((prev) => [...prev, data.pull]);
    return data.pull;
  }, []);

  const autoSplitPull = useCallback(async (id: string) => {
    const res = await fetch(`/api/pulls/${id}/auto-split`, { method: 'POST' });
    if (!res.ok) throw new Error('Failed to auto-split pull sheet');
    const data = (await res.json()) as {
      ok: boolean;
      departmentsCount?: number;
      pulls: PullSheet[];
    };
    await fetchPulls();
    return data;
  }, [fetchPulls]);

  const deletePull = useCallback(async (id: string) => {
    setPulls((prev) => prev.filter((p) => p.id !== id));
    const res = await fetch(`/api/pulls/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      fetchPulls().catch(() => {});
    }
  }, [fetchPulls]);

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
    parseKeepText,
    updateBoardSettings,
    seedDemo,
    clearAllPulls,
    testRentman,
    syncRentman,
    refresh: fetchPulls,
  };
}
