export interface CrossTabLockOptions {
  lockName: string;
  leaseKey: string;
  timeoutMessage: string;
  ttlMs?: number;
  retryMs?: number;
  verifyMs?: number;
}

export async function withCrossTabLock<T>(
  {
    lockName,
    leaseKey,
    timeoutMessage,
    ttlMs = 30_000,
    retryMs = 50,
    verifyMs = 25,
  }: CrossTabLockOptions,
  task: () => Promise<T>,
): Promise<T> {
  const locks = navigator.locks;
  if (locks) {
    return locks.request(lockName, async () => task());
  }

  const owner = crypto.randomUUID();
  const deadline = Date.now() + ttlMs;
  let acquired = false;
  while (!acquired && Date.now() < deadline) {
    const now = Date.now();
    try {
      const current = JSON.parse(localStorage.getItem(leaseKey) ?? "null") as {
        owner?: string;
        expiresAt?: number;
      } | null;
      if (!current || !current.expiresAt || current.expiresAt <= now) {
        localStorage.setItem(
          leaseKey,
          JSON.stringify({ owner, expiresAt: now + ttlMs }),
        );
        await new Promise((resolve) => window.setTimeout(resolve, verifyMs));
        const latest = JSON.parse(localStorage.getItem(leaseKey) ?? "null") as {
          owner?: string;
        } | null;
        acquired = latest?.owner === owner;
      }
    } catch {
      // A malformed lease is treated as busy until another iteration replaces it.
    }
    if (!acquired)
      await new Promise((resolve) => window.setTimeout(resolve, retryMs));
  }
  if (!acquired) throw new Error(timeoutMessage);
  try {
    return await task();
  } finally {
    try {
      const latest = JSON.parse(localStorage.getItem(leaseKey) ?? "null") as {
        owner?: string;
      } | null;
      if (latest?.owner === owner) localStorage.removeItem(leaseKey);
    } catch {
      // Preserve a malformed lease so later attempts continue to fail closed.
    }
  }
}
