import { DEPARTMENTS } from '../../shared/departments.ts';
import type { DepartmentId, PullStatus } from '../../shared/types.ts';
import { getStoredSettings, updateSettings, upsertExternalPullSheet } from '../db.ts';

const RENTMAN_BASE = 'https://api.rentman.net';

interface RentmanListResponse<T> {
  data?: T[];
  itemCount?: number;
}

interface RentmanProject {
  id: number;
  displayname?: string;
  name?: string;
  number?: string | number;
  planperiod_start?: string | null;
  planperiod_end?: string | null;
  usageperiod_start?: string | null;
  reference?: string | null;
  remark?: string | null;
}

interface RentmanEquipmentGroup {
  id: number;
  displayname?: string;
  name?: string;
  project?: string;
  planperiod_start?: string | null;
  remark?: string | null;
}

interface RentmanProjectEquipment {
  id: number;
  displayname?: string;
  name?: string;
  quantity?: number;
  quantity_total?: number;
  equipment_group?: string;
  equipment?: string;
  is_comment?: boolean;
}

async function rentmanGet<T>(endpoint: string, token: string): Promise<T> {
  const res = await fetch(`${RENTMAN_BASE}${endpoint}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Rentman API ${res.status}: ${body.slice(0, 200) || res.statusText}`);
  }
  return (await res.json()) as T;
}

function classifyDepartment(
  text: string,
  keywords: Record<DepartmentId, string[]>
): DepartmentId {
  const haystack = text.toLowerCase();
  for (const dept of DEPARTMENTS) {
    const words = keywords[dept.id] || dept.defaultKeywords;
    for (const kw of words) {
      if (kw && haystack.includes(kw.toLowerCase())) {
        return dept.id;
      }
    }
  }
  // Default fallback if unmatched
  return 'staging-rigging';
}

export async function testRentmanConnection(explicitToken?: string): Promise<{
  ok: boolean;
  message: string;
  projectCount?: number;
}> {
  const stored = getStoredSettings();
  const token = (explicitToken ?? stored.rentman.apiToken ?? process.env.RENTMAN_API_TOKEN ?? '').trim();

  if (!token) {
    return {
      ok: false,
      message: 'No Rentman API token configured. Add your token in Settings or set RENTMAN_API_TOKEN.',
    };
  }

  try {
    const res = await rentmanGet<RentmanListResponse<RentmanProject>>('/projects?limit=5', token);
    return {
      ok: true,
      message: `Connected to Rentman successfully (${res.itemCount ?? res.data?.length ?? 0} projects accessible).`,
      projectCount: res.itemCount ?? res.data?.length ?? 0,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Failed to connect to Rentman API.',
    };
  }
}

export async function syncFromRentman(): Promise<{
  ok: boolean;
  syncedSheets: number;
  projectsScanned: number;
  message: string;
}> {
  const stored = getStoredSettings();
  const token = (stored.rentman.apiToken || process.env.RENTMAN_API_TOKEN || '').trim();

  if (!token) {
    const msg = 'No Rentman API token configured yet.';
    updateSettings({ rentman: { lastSyncError: msg } });
    return { ok: false, syncedSheets: 0, projectsScanned: 0, message: msg };
  }

  try {
    const now = Date.now();
    const minWindow = now - 2 * 24 * 3600 * 1000;
    const maxWindow = now + 21 * 24 * 3600 * 1000;

    const projectsResp = await rentmanGet<RentmanListResponse<RentmanProject>>(
      '/projects?limit=50&sort=-modified',
      token
    );
    const allProjects = projectsResp.data || [];

    const activeProjects = allProjects.filter((p) => {
      const startStr = p.planperiod_start || p.usageperiod_start;
      if (!startStr) return false;
      const ts = Date.parse(startStr);
      if (Number.isNaN(ts)) return false;
      return ts >= minWindow && ts <= maxWindow;
    });

    let syncedSheets = 0;

    for (const proj of activeProjects.slice(0, 20)) {
      const groupsResp = await rentmanGet<RentmanListResponse<RentmanEquipmentGroup>>(
        `/projects/${proj.id}/projectequipmentgroup?limit=100`,
        token
      );
      const equipResp = await rentmanGet<RentmanListResponse<RentmanProjectEquipment>>(
        `/projects/${proj.id}/projectequipment?limit=300`,
        token
      );

      const groupsById = new Map<string, RentmanEquipmentGroup>();
      for (const g of groupsResp.data || []) {
        groupsById.set(`/projectequipmentgroup/${g.id}`, g);
        groupsById.set(String(g.id), g);
      }

      const itemsByDept = new Map<DepartmentId, Array<{ name: string; quantity: number }>>();

      for (const eq of equipResp.data || []) {
        if (eq.is_comment) continue;
        const itemName = (eq.name || eq.displayname || '').trim();
        if (!itemName) continue;

        const group = eq.equipment_group ? groupsById.get(eq.equipment_group) : undefined;
        const groupName = group?.name || group?.displayname || '';
        const dept = classifyDepartment(
          `${groupName} ${itemName}`,
          stored.rentman.departmentKeywords
        );

        const list = itemsByDept.get(dept) || [];
        list.push({
          name: groupName ? `[${groupName}] ${itemName}` : itemName,
          quantity: Math.max(1, Math.round(eq.quantity_total || eq.quantity || 1)),
        });
        itemsByDept.set(dept, list);
      }

      const loadOutAt =
        proj.planperiod_start || proj.usageperiod_start || new Date().toISOString();
      const status: PullStatus = 'to_pull';

      for (const [dept, items] of itemsByDept.entries()) {
        if (items.length === 0) continue;
        upsertExternalPullSheet({
          jobName: proj.name || proj.displayname || `Rentman Project #${proj.id}`,
          jobNumber: proj.number ? `RM-${proj.number}` : `RM-${proj.id}`,
          department: dept,
          status,
          priority: 'normal',
          loadOutAt,
          notes: proj.remark || proj.reference || undefined,
          source: 'rentman',
          externalId: `rentman:${proj.id}:${dept}`,
          items,
        });
        syncedSheets += 1;
      }
    }

    const syncedAt = new Date().toISOString();
    updateSettings({
      rentman: {
        lastSyncedAt: syncedAt,
        lastSyncError: null,
      },
    });

    return {
      ok: true,
      syncedSheets,
      projectsScanned: activeProjects.length,
      message: `Synced ${syncedSheets} pull sheet(s) across ${activeProjects.length} active Rentman project(s).`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Rentman sync failed';
    updateSettings({ rentman: { lastSyncError: msg } });
    return {
      ok: false,
      syncedSheets: 0,
      projectsScanned: 0,
      message: msg,
    };
  }
}
