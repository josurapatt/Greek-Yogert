export interface CoalescedIntent<T> {
  rev: number;
  value: T;
}

export interface ToggleCoalescerState<T> {
  latestRev: number;
  committedRev: number;
  inFlight: boolean;
  latestIntent: CoalescedIntent<T> | null;
}

/**
 * Pure helper managing monotonic per-ID toggle revisions so rapid taps
 * coalesce into the latest user intent and stale snapshots/completions never
 * bounce a newer local toggle back.
 */
export function createToggleCoalescer<T>() {
  const states = new Map<string, ToggleCoalescerState<T>>();

  const ensure = (id: string): ToggleCoalescerState<T> => {
    let entry = states.get(id);
    if (!entry) {
      entry = {
        latestRev: 0,
        committedRev: 0,
        inFlight: false,
        latestIntent: null,
      };
      states.set(id, entry);
    }
    return entry;
  };

  return {
    /**
     * Records a new user intent for `id`, increments its monotonic revision,
     * and returns the revision plus whether a new flush loop should start.
     */
    schedule(id: string, value: T): { rev: number; shouldStartFlush: boolean } {
      const entry = ensure(id);
      const rev = entry.latestRev + 1;
      entry.latestRev = rev;
      entry.latestIntent = { rev, value };
      const shouldStartFlush = !entry.inFlight;
      if (shouldStartFlush) entry.inFlight = true;
      return { rev, shouldStartFlush };
    },

    getLatest(id: string): CoalescedIntent<T> | null {
      return states.get(id)?.latestIntent ?? null;
    },

    isInFlight(id: string): boolean {
      return states.get(id)?.inFlight === true;
    },

    getCommittedRev(id: string): number {
      return states.get(id)?.committedRev ?? 0;
    },

    markCommitted(id: string, rev: number): boolean {
      const entry = ensure(id);
      if (rev > entry.committedRev) entry.committedRev = rev;
      const done = !entry.latestIntent || entry.latestIntent.rev === rev;
      if (done) entry.inFlight = false;
      return done;
    },

    markFailed(id: string, failedRev: number): { isLatest: boolean } {
      const entry = ensure(id);
      const isLatest = !entry.latestIntent || entry.latestIntent.rev === failedRev;
      if (isLatest) entry.inFlight = false;
      return { isLatest };
    },

    canReconcile(id: string, optimisticRev: number): boolean {
      const entry = states.get(id);
      if (!entry) return true;
      return !entry.inFlight && entry.committedRev >= optimisticRev;
    },
  };
}
