import { synchronize } from '@nozbe/watermelondb/sync';
import { database } from './index';
import { api } from '../api/client';

let isSyncing = false;

/** API errors carry a `code`; network and generic errors do not. */
function hasErrorCode(error: unknown): error is { code: string | number } {
  return typeof error === 'object' && error !== null && 'code' in error;
}

interface SyncChanges {
  created: Record<string, unknown>[];
  updated: Record<string, unknown>[];
  deleted: string[];
}

interface SyncResponse {
  changes: {
    workout_logs: SyncChanges;
    plans: SyncChanges;
    plan_weeks: SyncChanges;
    plan_workouts: SyncChanges;
  };
  timestamp: string;
}

/**
 * Pull remote changes from the backend sync endpoint.
 */
async function pullChanges({ lastPulledAt }: { lastPulledAt?: number }): Promise<{
  changes: Record<string, SyncChanges>;
  timestamp: number;
}> {
  const lastPulled = lastPulledAt != null ? new Date(lastPulledAt).toISOString() : null;

  const response = await api.post<SyncResponse>('/sync', {
    lastPulledAt: lastPulled,
    changes: null,
  });

  return {
    changes: response.data.changes as unknown as Record<string, SyncChanges>,
    timestamp: new Date(response.data.timestamp).getTime(),
  };
}

/**
 * Push local changes to the backend sync endpoint.
 */
async function pushChanges({ changes, lastPulledAt }: { changes: Record<string, SyncChanges>; lastPulledAt?: number }): Promise<void> {
  const lastPulled = lastPulledAt != null ? new Date(lastPulledAt).toISOString() : null;

  await api.post('/sync', {
    lastPulledAt: lastPulled,
    changes,
  });
}

/**
 * Trigger a full sync cycle (push local, pull remote).
 * Returns true if sync was successful, false if offline or error.
 */
export async function syncDatabase(): Promise<boolean> {
  if (isSyncing) return false;

  isSyncing = true;
  try {
    await synchronize({
      database,
      pullChanges,
      pushChanges,
    });

    console.log('[Sync] Database synchronized successfully');
    return true;
  } catch (error) {
    // Network errors are expected when offline — log and return false
    if (error instanceof TypeError && error.message === 'Network request failed') {
      console.log('[Sync] Offline — sync deferred');
      return false;
    }

    // Surface the server/api error code so a rejected push is diagnosable from device logs.
    const code = hasErrorCode(error) ? error.code : undefined;
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[Sync] Sync failed (code=${String(code ?? 'unknown')}): ${message}`, error);
    return false;
  } finally {
    isSyncing = false;
  }
}

export { isSyncing };
