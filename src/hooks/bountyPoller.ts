/**
 * Shared bounty poller — module-level subscription registry keyed by bounty ID.
 *
 * Issue #631: Each issue page previously ran two independent pollers on the
 * same bounty (ClaimButton every 2s, LiveBountyStatus every 5s). This module
 * deduplicates them into a single fetch loop per bounty ID.
 */

import { fetchBounty } from '@/lib/api';
import type { Bounty } from '@/types/bounty';
import { TERMINAL_STATUSES } from '@/types/bounty';

interface BountySnapshot {
  bounty: Bounty | null;
  source: 'live' | 'mock' | null;
  loading: boolean;
  error: Error | null;
}

interface PollerEntry {
  bounty: Bounty | null;
  source: 'live' | 'mock' | null;
  listeners: Set<() => void>;
  intervalId: ReturnType<typeof setInterval> | null;
  interval: number;
  loading: boolean;
  error: Error | null;
  /** Cached snapshot reference — rebuilt only in notify() so useSyncExternalStore sees a stable reference between ticks. */
  snapshot: BountySnapshot;
}

const registry = new Map<string, PollerEntry>();

function buildSnapshot(entry: PollerEntry): BountySnapshot {
  return {
    bounty: entry.bounty,
    source: entry.source,
    loading: entry.loading,
    error: entry.error,
  };
}

function notify(entry: PollerEntry): void {
  entry.snapshot = buildSnapshot(entry);
  for (const listener of entry.listeners) {
    listener();
  }
}

function startPolling(id: string, entry: PollerEntry, interval: number): void {
  if (entry.intervalId) return;
  entry.interval = interval;

  const tick = async (): Promise<void> => {
    if (entry.listeners.size === 0) {
      stopPolling(entry);
      return;
    }

    try {
      entry.loading = true;
      notify(entry);

      const result = await fetchBounty(id);

      if (result.source === 'mock' && entry.bounty !== null) {
        // #828: Don't overwrite an existing bounty with a fallback (null) during outages.
        // Surface the error instead.
        throw new Error('Backend outage: using cached bounty data');
      }

      entry.bounty = result.data ?? null;
      entry.source = result.source;
      entry.error = null;

      // #632 — stop polling once a terminal status is observed
      if (entry.bounty && TERMINAL_STATUSES.has(entry.bounty.status)) {
        stopPolling(entry);
      }
    } catch (err) {
      entry.error = err instanceof Error ? err : new Error('Failed to fetch bounty');
    } finally {
      entry.loading = false;
      notify(entry);
    }
  };

  void tick();
  entry.intervalId = setInterval(() => {
    void tick();
  }, interval);
}

function stopPolling(entry: PollerEntry): void {
  if (entry.intervalId) {
    clearInterval(entry.intervalId);
    entry.intervalId = null;
  }
}

const EMPTY_SNAPSHOT: BountySnapshot = { bounty: null, source: null, loading: false, error: null };

export function getBountySnapshot(id: string): BountySnapshot {
  return registry.get(id)?.snapshot ?? EMPTY_SNAPSHOT;
}

export function subscribeBounty(
  id: string,
  listener: () => void,
  interval: number = 5000,
): () => void {
  let entry = registry.get(id);
  if (!entry) {
    const initial: Omit<PollerEntry, 'snapshot'> = {
      bounty: null,
      source: null,
      listeners: new Set(),
      intervalId: null,
      interval,
      loading: true,
      error: null,
    };
    entry = { ...initial, snapshot: buildSnapshot(initial as PollerEntry) };
    registry.set(id, entry);
    startPolling(id, entry, interval);
  }

  entry.listeners.add(listener);
  // Use the minimum interval of all subscribers
  if (interval < entry.interval && entry.intervalId) {
    clearInterval(entry.intervalId);
    entry.intervalId = null;
    startPolling(id, entry, interval);
  }

  return () => {
    entry!.listeners.delete(listener);
    if (entry!.listeners.size === 0) {
      stopPolling(entry!);
      registry.delete(id);
    }
  };
}

/**
 * Test seam (#909): stops every poller and empties the registry so each test
 * starts from a clean module state instead of inheriting another test's
 * subscriptions.
 */
export function __resetRegistry(): void {
  for (const entry of registry.values()) {
    stopPolling(entry);
  }
  registry.clear();
}

export function refetchBounty(id: string): void {
  const entry = registry.get(id);
  if (!entry) return;
  if (entry.intervalId) {
    clearInterval(entry.intervalId);
    entry.intervalId = null;
    startPolling(id, entry, entry.interval);
  }
}
