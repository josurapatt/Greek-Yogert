import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  withCrossTabLock,
  type CrossTabLockOptions,
} from "./crossTabLock";

let originalLocksDescriptor: PropertyDescriptor | undefined;

function setNavigatorLocks(value: unknown) {
  Object.defineProperty(navigator, "locks", {
    value,
    configurable: true,
    writable: true,
  });
}

function lockOptions(
  overrides: Partial<CrossTabLockOptions> = {},
): CrossTabLockOptions {
  return {
    lockName: "test-lock",
    leaseKey: "test-lease",
    timeoutMessage: "LOCK_TIMEOUT",
    ttlMs: 300,
    retryMs: 5,
    verifyMs: 5,
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  originalLocksDescriptor = Object.getOwnPropertyDescriptor(navigator, "locks");
  setNavigatorLocks(undefined);
});

afterEach(() => {
  localStorage.clear();
  if (originalLocksDescriptor) {
    Object.defineProperty(navigator, "locks", originalLocksDescriptor);
  } else {
    Reflect.deleteProperty(navigator, "locks");
  }
  vi.restoreAllMocks();
});

describe("withCrossTabLock Web Locks path", () => {
  it("requests lockName and resolves with the task result", async () => {
    const request = vi.fn(
      async (_name: string, callback: () => Promise<string>) => callback(),
    );
    setNavigatorLocks({ request });
    const task = vi.fn(async () => "web-lock-result");

    const result = await withCrossTabLock(lockOptions(), task);

    expect(result).toBe("web-lock-result");
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toBe("test-lock");
    expect(typeof request.mock.calls[0][1]).toBe("function");
    expect(task).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("test-lease")).toBeNull();
  });

  it("propagates task errors from the Web Locks callback", async () => {
    const request = vi.fn(
      async (_name: string, callback: () => Promise<string>) => callback(),
    );
    setNavigatorLocks({ request });
    const task = vi.fn(async (): Promise<string> => {
      throw new Error("web task failure");
    });

    await expect(withCrossTabLock(lockOptions(), task)).rejects.toThrow(
      "web task failure",
    );
    expect(task).toHaveBeenCalledTimes(1);
  });
});

describe("withCrossTabLock localStorage fallback", () => {
  it("acquires a lease, executes the task, returns its value, and removes the lease", async () => {
    const options = lockOptions();
    const startedAt = Date.now();
    let leaseDuringTask: string | null = null;
    const task = vi.fn(async () => {
      leaseDuringTask = localStorage.getItem(options.leaseKey);
      return "fallback-result";
    });

    const result = await withCrossTabLock(options, task);

    expect(result).toBe("fallback-result");
    expect(task).toHaveBeenCalledTimes(1);
    expect(leaseDuringTask).not.toBeNull();
    const parsed = JSON.parse(String(leaseDuringTask)) as {
      owner: string;
      expiresAt: number;
    };
    expect(typeof parsed.owner).toBe("string");
    expect(parsed.owner.length).toBeGreaterThan(0);
    expect(parsed.expiresAt).toBeGreaterThan(startedAt);
    expect(localStorage.getItem(options.leaseKey)).toBeNull();
  });

  it("removes the lease even when the task throws", async () => {
    const options = lockOptions();
    const task = vi.fn(async (): Promise<string> => {
      throw new Error("task failed");
    });

    await expect(withCrossTabLock(options, task)).rejects.toThrow("task failed");
    expect(task).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(options.leaseKey)).toBeNull();
  });

  it("takes over an expired lease", async () => {
    const options = lockOptions();
    const expiredLease = JSON.stringify({
      owner: "expired-owner",
      expiresAt: Date.now() - 5,
    });
    localStorage.setItem(options.leaseKey, expiredLease);
    let observedOwner = "";
    const task = vi.fn(async () => {
      const current = JSON.parse(
        localStorage.getItem(options.leaseKey) as string,
      ) as { owner: string };
      observedOwner = current.owner;
      return "acquired-after-expiry";
    });

    const result = await withCrossTabLock(options, task);

    expect(result).toBe("acquired-after-expiry");
    expect(task).toHaveBeenCalledTimes(1);
    expect(observedOwner).not.toBe("expired-owner");
    expect(localStorage.getItem(options.leaseKey)).toBeNull();
  });

  it("waits for an active lease to be released before acquiring", async () => {
    const options = lockOptions({ ttlMs: 300, retryMs: 5, verifyMs: 5 });
    const activeLease = JSON.stringify({
      owner: "active-owner",
      expiresAt: Date.now() + 60_000,
    });
    localStorage.setItem(options.leaseKey, activeLease);
    const task = vi.fn(async () => "after-release");
    const startedAt = Date.now();

    const pending = withCrossTabLock(options, task);
    await new Promise((resolve) => window.setTimeout(resolve, 25));

    expect(task).not.toHaveBeenCalled();
    expect(localStorage.getItem(options.leaseKey)).toBe(activeLease);

    localStorage.removeItem(options.leaseKey);
    const result = await pending;

    expect(result).toBe("after-release");
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(20);
    expect(task).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(options.leaseKey)).toBeNull();
  });

  it("throws timeoutMessage when an active lease never expires within ttlMs", async () => {
    const options = lockOptions({
      timeoutMessage: "LEASE TIMEOUT",
      ttlMs: 80,
      retryMs: 10,
      verifyMs: 5,
    });
    const activeLease = JSON.stringify({
      owner: "stuck-owner",
      expiresAt: Date.now() + 60_000,
    });
    localStorage.setItem(options.leaseKey, activeLease);
    const task = vi.fn(async () => "never");

    await expect(withCrossTabLock(options, task)).rejects.toThrow(
      "LEASE TIMEOUT",
    );
    expect(task).not.toHaveBeenCalled();
    expect(localStorage.getItem(options.leaseKey)).toBe(activeLease);
  });

  it("handles a verify-window race without running the task or deleting the winner lease", async () => {
    const options = lockOptions({ ttlMs: 70, retryMs: 10, verifyMs: 20 });
    const winningLease = JSON.stringify({
      owner: "winning-owner",
      expiresAt: Date.now() + 60_000,
    });
    const task = vi.fn(async () => "never");
    const overwriteTimer = window.setTimeout(() => {
      localStorage.setItem(options.leaseKey, winningLease);
    }, 2);

    try {
      await expect(withCrossTabLock(options, task)).rejects.toThrow(
        "LOCK_TIMEOUT",
      );
    } finally {
      window.clearTimeout(overwriteTimer);
    }

    expect(task).not.toHaveBeenCalled();
    expect(localStorage.getItem(options.leaseKey)).toBe(winningLease);
  });

  it("preserves the lease when another owner takes over while the task runs", async () => {
    const options = lockOptions();
    let takeoverLease = "";
    const task = vi.fn(async () => {
      takeoverLease = JSON.stringify({
        owner: "new-owner",
        expiresAt: Date.now() + 60_000,
      });
      localStorage.setItem(options.leaseKey, takeoverLease);
      return "task-finished";
    });

    const result = await withCrossTabLock(options, task);

    expect(result).toBe("task-finished");
    expect(task).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(options.leaseKey)).toBe(takeoverLease);
  });

  it("fails closed with timeoutMessage on malformed lease JSON", async () => {
    const options = lockOptions({
      timeoutMessage: "MALFORMED TIMEOUT",
      ttlMs: 80,
      retryMs: 10,
      verifyMs: 5,
    });
    const malformedLease = "{not-valid-json";
    localStorage.setItem(options.leaseKey, malformedLease);
    const task = vi.fn(async () => "never");

    await expect(withCrossTabLock(options, task)).rejects.toThrow(
      "MALFORMED TIMEOUT",
    );
    expect(task).not.toHaveBeenCalled();
    expect(localStorage.getItem(options.leaseKey)).toBe(malformedLease);
  });

  it("preserves malformed lease JSON if corrupted mid-task", async () => {
    const options = lockOptions();
    const malformedLease = "{broken-mid-task";
    const task = vi.fn(async () => {
      localStorage.setItem(options.leaseKey, malformedLease);
      return "completed";
    });

    const result = await withCrossTabLock(options, task);

    expect(result).toBe("completed");
    expect(task).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(options.leaseKey)).toBe(malformedLease);
  });
});
