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

const DEFAULT_SETTINGS: BoardSettings = {
  warehouseName: 'MAIN WAREHOUSE',
  timeZone: 'America/New_York',
  tvPageIntervalSeconds: 18,
  tvRotateIntervalSeconds: 20,
  hideLoadedAfterHours: 12,
  tvFontScale: 'normal',
  tvTouchCheckoff: false,
  pinEnabled: false,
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
      backline: [],
      trucking: [],
    },
  },
  googleDrive: {
    enabled: false,
    webAppUrl: '',
    hasSecret: false,
    folderId: '17JaIoirbX-_RJ2xhedkXfpn4axAF5H6s',
    inboxFolderId: '1g0ZJ4fUlM62zf03KB3Q_c0w7ZLxOL5km',
    inboxAutoImport: true,
    autoBackupHours: 24,
    lastBackedUpAt: null,
    lastBackupError: null,
    lastInboxSyncAt: null,
    lastInboxError: null,
  },
};

const CREW_STORAGE_KEY = 'pullboard_crew_name';
const PIN_STORAGE_KEY = 'pullboard_shop_pin';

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
  const [shopPin, setShopPinState] = useState<string>(() => {
    try {
      return window.localStorage.getItem(PIN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [authChecked, setAuthChecked] = useState(false);
  const [pinEnabled, setPinEnabled] = useState(false);
  const [pinAuthorized, setPinAuthorized] = useState(true);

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
      // ignore
    }
  }, []);

  const saveLocalPin = useCallback((nextPin: string) => {
    const clean = nextPin.trim();
    setShopPinState(clean);
    try {
      if (clean) window.localStorage.setItem(PIN_STORAGE_KEY, clean);
      else window.localStorage.removeItem(PIN_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const authHeaders = useCallback(
    (includeJson = true, pinOverride?: string): Record<string, string> => {
      const headers: Record<string, string> = {};
      if (includeJson) headers['Content-Type'] = 'application/json';
      if (crewName.trim()) headers['X-Crew-Name'] = crewName.trim();
      const effectivePin = (pinOverride !== undefined ? pinOverride : shopPin).trim();
      if (effectivePin) headers['X-Shop-Pin'] = effectivePin;
      return headers;
    },
    [crewName, shopPin]
  );

  const handleUnauthorized = useCallback((res: Response): boolean => {
    if (res.status === 401) {
      setPinEnabled(true);
      setPinAuthorized(false);
      return true;
    }
    return false;
  }, []);

  const fetchPulls = useCallback(async () => {
    const res = await fetch('/api/pulls', { headers: authHeaders(false) });
    if (handleUnauthorized(res)) return;
    if (!res.ok) throw new Error('Failed to load pulls');
    const data = (await res.json()) as { pulls: PullSheet[] };
    setPulls(data.pulls);
    setLastUpdatedAt(new Date().toISOString());
  }, [authHeaders, handleUnauthorized]);

  const fetchActivity = useCallback(async () => {
    try {
      const res = await fetch('/api/activity?limit=200', { headers: authHeaders(false) });
      if (handleUnauthorized(res)) return;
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
  }, [authHeaders, handleUnauthorized]);

  const fetchSettings = useCallback(async () => {
    const res = await fetch('/api/settings', { headers: authHeaders(false) });
    if (handleUnauthorized(res)) return;
    if (!res.ok) throw new Error('Failed to load settings');
    const data = (await res.json()) as { settings: BoardSettings };
    setSettings(data.settings);
    setPinEnabled(Boolean(data.settings.pinEnabled));
  }, [authHeaders, handleUnauthorized]);

  const fetchNetworkInfo = useCallback(async () => {
    try {
      const res = await fetch('/api/network-info', { headers: authHeaders(false) });
      if (res.ok) {
        setNetworkInfo((await res.json()) as NetworkInfo);
      }
    } catch {
      // ignore
    }
  }, [authHeaders]);

  // Step 1: Check Shop PIN auth status before loading protected data
  useEffect(() => {
    let active = true;
    fetch('/api/auth/status', { headers: authHeaders(false) })
      .then((res) => res.json())
      .then((data: { pinEnabled?: boolean; authorized?: boolean }) => {
        if (!active) return;
        setPinEnabled(Boolean(data.pinEnabled));
        setPinAuthorized(data.authorized !== false);
        setAuthChecked(true);
      })
      .catch(() => {
        if (active) setAuthChecked(true);
      });
    return () => {
      active = false;
    };
  }, [authHeaders]);

  // Step 2: Once authorized, load board data and open live SSE stream
  useEffect(() => {
    if (!authChecked) return;
    if (pinEnabled && !pinAuthorized) {
      setLoading(false);
      return;
    }

    let active = true;
    Promise.all([fetchPulls(), fetchActivity(), fetchSettings(), fetchNetworkInfo()])
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    let es: EventSource | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (!active) return;
      const sseUrl = shopPin.trim()
        ? `/api/events?pin=${encodeURIComponent(shopPin.trim())}`
        : '/api/events';
      es = new EventSource(sseUrl);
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
          // ignore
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
  }, [
    authChecked,
    pinEnabled,
    pinAuthorized,
    shopPin,
    fetchPulls,
    fetchActivity,
    fetchSettings,
    fetchNetworkInfo,
  ]);

  const verifyAndSavePin = useCallback(
    async (candidatePin: string): Promise<{ ok: boolean; error?: string }> => {
      const cleaned = candidatePin.trim();
      const res = await fetch('/api/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: cleaned }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && data.ok) {
        saveLocalPin(cleaned);
        setPinAuthorized(true);
        return { ok: true };
      }
      return { ok: false, error: data.error || 'Incorrect Shop PIN.' };
    },
    [saveLocalPin]
  );

  const createPull = useCallback(
    async (input: CreatePullSheetInput) => {
      const res = await fetch('/api/pulls', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(input),
      });
      if (handleUnauthorized(res)) throw new Error('Shop PIN required');
      if (!res.ok) throw new Error('Failed to create pull sheet');
      const data = (await res.json()) as { pull: PullSheet };
      setPulls((prev) => [...prev, data.pull]);
      return data.pull;
    },
    [authHeaders, handleUnauthorized]
  );

  const updatePull = useCallback(
    async (id: string, patch: UpdatePullSheetInput) => {
      const res = await fetch(`/api/pulls/${id}`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify(patch),
      });
      if (handleUnauthorized(res)) throw new Error('Shop PIN required');
      if (!res.ok) throw new Error('Failed to update pull sheet');
      const data = (await res.json()) as { pull: PullSheet };
      setPulls((prev) => prev.map((p) => (p.id === id ? data.pull : p)));
      return data.pull;
    },
    [authHeaders, handleUnauthorized]
  );

  const toggleItem = useCallback(
    async (sheetId: string, itemId: string) => {
      const actor = crewName.trim();
      const nowIso = new Date().toISOString();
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
      if (handleUnauthorized(res)) return;
      if (res.ok) {
        const data = (await res.json()) as { pull: PullSheet };
        setPulls((prev) => prev.map((p) => (p.id === sheetId ? data.pull : p)));
        fetchActivity().catch(() => {});
      } else {
        fetchPulls().catch(() => {});
      }
    },
    [crewName, authHeaders, handleUnauthorized, fetchPulls, fetchActivity]
  );

  const duplicatePull = useCallback(
    async (id: string) => {
      const res = await fetch(`/api/pulls/${id}/duplicate`, {
        method: 'POST',
        headers: authHeaders(),
      });
      if (handleUnauthorized(res)) throw new Error('Shop PIN required');
      if (!res.ok) throw new Error('Failed to duplicate pull sheet');
      const data = (await res.json()) as { pull: PullSheet };
      setPulls((prev) => [...prev, data.pull]);
      return data.pull;
    },
    [authHeaders, handleUnauthorized]
  );

  const autoSplitPull = useCallback(
    async (id: string) => {
      const res = await fetch(`/api/pulls/${id}/auto-split`, {
        method: 'POST',
        headers: authHeaders(),
      });
      if (handleUnauthorized(res)) throw new Error('Shop PIN required');
      if (!res.ok) throw new Error('Failed to auto-split pull sheet');
      const data = (await res.json()) as {
        ok: boolean;
        departmentsCount?: number;
        pulls: PullSheet[];
      };
      await fetchPulls();
      return data;
    },
    [authHeaders, handleUnauthorized, fetchPulls]
  );

  const deletePull = useCallback(
    async (id: string) => {
      setPulls((prev) => prev.filter((p) => p.id !== id));
      const res = await fetch(`/api/pulls/${id}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      if (handleUnauthorized(res)) return;
      if (!res.ok) {
        fetchPulls().catch(() => {});
      }
    },
    [authHeaders, handleUnauthorized, fetchPulls]
  );

  const clearActivity = useCallback(async () => {
    const res = await fetch('/api/activity', {
      method: 'DELETE',
      headers: authHeaders(false),
    });
    if (handleUnauthorized(res)) return;
    if (res.ok) {
      setActivity([]);
    }
  }, [authHeaders, handleUnauthorized]);

  const addComment = useCallback(
    async (sheetId: string, message: string, flagged: boolean) => {
      const res = await fetch(`/api/pulls/${sheetId}/comments`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ message, flagged, actor: crewName.trim() }),
      });
      if (handleUnauthorized(res)) throw new Error('Shop PIN required');
      if (!res.ok) throw new Error('Failed to post comment');
      const data = (await res.json()) as { pull: PullSheet };
      setPulls((prev) => prev.map((p) => (p.id === sheetId ? data.pull : p)));
      fetchActivity().catch(() => {});
      return data.pull;
    },
    [authHeaders, crewName, handleUnauthorized, fetchActivity]
  );

  const resolveComment = useCallback(
    async (sheetId: string, commentId: string, resolved = true) => {
      const res = await fetch(`/api/pulls/${sheetId}/comments/${commentId}/resolve`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ resolved, actor: crewName.trim() }),
      });
      if (handleUnauthorized(res)) return;
      if (res.ok) {
        const data = (await res.json()) as { pull: PullSheet };
        setPulls((prev) => prev.map((p) => (p.id === sheetId ? data.pull : p)));
        fetchActivity().catch(() => {});
      }
    },
    [authHeaders, crewName, handleUnauthorized, fetchActivity]
  );

  const deleteComment = useCallback(
    async (sheetId: string, commentId: string) => {
      const res = await fetch(`/api/pulls/${sheetId}/comments/${commentId}`, {
        method: 'DELETE',
        headers: authHeaders(false),
      });
      if (handleUnauthorized(res)) return;
      if (res.ok) {
        const data = (await res.json()) as { pull: PullSheet };
        setPulls((prev) => prev.map((p) => (p.id === sheetId ? data.pull : p)));
      }
    },
    [authHeaders, handleUnauthorized]
  );

  const archivePull = useCallback(
    async (sheetId: string, archived = true) => {
      const res = await fetch(`/api/pulls/${sheetId}/archive`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ archived }),
      });
      if (handleUnauthorized(res)) return;
      if (res.ok) {
        await Promise.all([fetchPulls(), fetchActivity()]);
      }
    },
    [authHeaders, handleUnauthorized, fetchPulls, fetchActivity]
  );

  const archiveEventGlobal = useCallback(
    async (pullIds: string[], archived = true) => {
      const res = await fetch('/api/events-global/archive', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ pullIds, archived }),
      });
      if (handleUnauthorized(res)) return;
      if (res.ok) {
        await Promise.all([fetchPulls(), fetchActivity()]);
      }
    },
    [authHeaders, handleUnauthorized, fetchPulls, fetchActivity]
  );

  const fetchAllRecords = useCallback(async (): Promise<PullSheet[]> => {
    const res = await fetch('/api/pulls?includeArchived=true', {
      headers: authHeaders(false),
    });
    if (handleUnauthorized(res)) return [];
    if (!res.ok) throw new Error('Failed to load pull records');
    const data = (await res.json()) as { pulls: PullSheet[] };
    return data.pulls;
  }, [authHeaders, handleUnauthorized]);

  const restoreBackupJson = useCallback(
    async (backupPayload: unknown) => {
      const res = await fetch('/api/backup/restore', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(backupPayload),
      });
      if (handleUnauthorized(res)) throw new Error('Shop PIN required');
      if (!res.ok) throw new Error('Invalid backup file');
      const data = (await res.json()) as {
        ok: boolean;
        pullsRestored: number;
        activityRestored: number;
      };
      await Promise.all([fetchPulls(), fetchActivity()]);
      return data;
    },
    [authHeaders, handleUnauthorized, fetchPulls, fetchActivity]
  );

  const updateEventGlobal = useCallback(
    async (input: GlobalEventUpdateInput) => {
      const res = await fetch('/api/events-global', {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify(input),
      });
      if (handleUnauthorized(res)) throw new Error('Shop PIN required');
      if (!res.ok) throw new Error('Failed to update event globally');
      await Promise.all([fetchPulls(), fetchActivity()]);
    },
    [authHeaders, handleUnauthorized, fetchPulls, fetchActivity]
  );

  const deleteEventGlobal = useCallback(
    async (pullIds: string[]) => {
      const res = await fetch('/api/events-global/delete', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ pullIds }),
      });
      if (handleUnauthorized(res)) throw new Error('Shop PIN required');
      if (!res.ok) throw new Error('Failed to delete event');
      await Promise.all([fetchPulls(), fetchActivity()]);
    },
    [authHeaders, handleUnauthorized, fetchPulls, fetchActivity]
  );

  const parseKeepText = useCallback(
    async (
      text: string,
      customKeywords?: Record<DepartmentId, string[]>
    ): Promise<ParsedKeepPreview> => {
      const res = await fetch('/api/pulls/parse-keep', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(customKeywords ? { text, customKeywords } : { text }),
      });
      if (handleUnauthorized(res)) throw new Error('Shop PIN required');
      if (!res.ok) throw new Error('Failed to parse Keep text');
      return (await res.json()) as ParsedKeepPreview;
    },
    [authHeaders, handleUnauthorized]
  );

  const updateBoardSettings = useCallback(
    async (patch: Record<string, unknown>) => {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify(patch),
      });
      if (handleUnauthorized(res)) throw new Error('Shop PIN required');
      if (!res.ok) throw new Error('Failed to update settings');
      const data = (await res.json()) as { settings: BoardSettings };

      // Keep the current user signed in if they just set or changed the Shop PIN
      if (typeof patch.shopPin === 'string') {
        saveLocalPin(patch.shopPin);
        setPinEnabled(Boolean(data.settings.pinEnabled));
        setPinAuthorized(true);
      }

      setSettings(data.settings);
      return data.settings;
    },
    [authHeaders, handleUnauthorized, saveLocalPin]
  );

  const seedDemo = useCallback(async () => {
    const res = await fetch('/api/pulls/demo/seed', {
      method: 'POST',
      headers: authHeaders(false),
    });
    if (handleUnauthorized(res)) return;
    if (res.ok) {
      await fetchPulls();
    }
  }, [authHeaders, handleUnauthorized, fetchPulls]);

  const clearAllPulls = useCallback(async () => {
    const res = await fetch('/api/pulls/all', {
      method: 'DELETE',
      headers: authHeaders(false),
    });
    if (handleUnauthorized(res)) return;
    if (res.ok) {
      setPulls([]);
    }
  }, [authHeaders, handleUnauthorized]);

  const testRentman = useCallback(
    async (apiToken?: string) => {
      const res = await fetch('/api/rentman/test', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(apiToken ? { apiToken } : {}),
      });
      if (handleUnauthorized(res)) {
        return { ok: false, message: 'Shop PIN required' };
      }
      return (await res.json()) as { ok: boolean; message: string; projectCount?: number };
    },
    [authHeaders, handleUnauthorized]
  );

  const syncRentman = useCallback(async () => {
    const res = await fetch('/api/rentman/sync', {
      method: 'POST',
      headers: authHeaders(false),
    });
    if (handleUnauthorized(res)) {
      return { ok: false, syncedSheets: 0, projectsScanned: 0, message: 'Shop PIN required' };
    }
    const data = (await res.json()) as {
      ok: boolean;
      syncedSheets: number;
      projectsScanned: number;
      message: string;
    };
    await Promise.all([fetchPulls(), fetchSettings()]);
    return data;
  }, [authHeaders, handleUnauthorized, fetchPulls, fetchSettings]);

  const syncDriveInbox = useCallback(async () => {
    const res = await fetch('/api/drive/inbox/sync', {
      method: 'POST',
      headers: authHeaders(false),
    });
    if (handleUnauthorized(res)) {
      return { ok: false, filesImported: 0, sheetsCreated: 0, message: 'Shop PIN required' };
    }
    const data = (await res.json()) as {
      ok: boolean;
      filesImported: number;
      sheetsCreated: number;
      message: string;
    };
    await Promise.all([fetchPulls(), fetchActivity(), fetchSettings()]);
    return data;
  }, [authHeaders, handleUnauthorized, fetchPulls, fetchActivity, fetchSettings]);

  return {
    pulls,
    activity,
    knownCrewNames,
    crewName,
    setCrewName,
    shopPin,
    authChecked,
    pinEnabled,
    pinAuthorized,
    verifyAndSavePin,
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
    addComment,
    resolveComment,
    deleteComment,
    archivePull,
    archiveEventGlobal,
    fetchAllRecords,
    restoreBackupJson,
    clearActivity,
    parseKeepText,
    updateBoardSettings,
    seedDemo,
    clearAllPulls,
    testRentman,
    syncRentman,
    syncDriveInbox,
    refresh: fetchPulls,
  };
}
