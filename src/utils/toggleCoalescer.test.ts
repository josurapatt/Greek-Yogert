import { describe, expect, it } from "vitest";
import { createToggleCoalescer } from "./toggleCoalescer";

describe("createToggleCoalescer", () => {
  it("returns safe defaults for an unknown id", () => {
    const coalescer = createToggleCoalescer<boolean>();
    const id = "unknown-id";

    expect(coalescer.getLatest(id)).toBeNull();
    expect(coalescer.isInFlight(id)).toBe(false);
    expect(coalescer.canReconcile(id, 0)).toBe(true);
  });

  it("starts a flush on the first schedule and records revision 1", () => {
    const coalescer = createToggleCoalescer<boolean>();
    const id = "item-first";
    const value = true;

    expect(coalescer.schedule(id, value)).toEqual({
      rev: 1,
      shouldStartFlush: true,
    });
    expect(coalescer.isInFlight(id)).toBe(true);
    expect(coalescer.canReconcile(id, 1)).toBe(false);
    expect(coalescer.getLatest(id)).toEqual({ rev: 1, value });
  });

  it("coalesces rapid schedules monotonically while a flush is in flight", () => {
    const coalescer = createToggleCoalescer<string>();
    const id = "item-rapid";

    expect(coalescer.schedule(id, "first")).toEqual({
      rev: 1,
      shouldStartFlush: true,
    });
    expect(coalescer.schedule(id, "second")).toEqual({
      rev: 2,
      shouldStartFlush: false,
    });
    expect(coalescer.schedule(id, "third")).toEqual({
      rev: 3,
      shouldStartFlush: false,
    });
    expect(coalescer.getLatest(id)).toEqual({ rev: 3, value: "third" });
    expect(coalescer.isInFlight(id)).toBe(true);
  });

  it("tracks intermediate and final commits and ignores stale commits", () => {
    const coalescer = createToggleCoalescer<boolean>();
    const id = "item-commit";

    coalescer.schedule(id, true);
    coalescer.schedule(id, false);
    coalescer.schedule(id, true);

    expect(coalescer.markCommitted(id, 1)).toBe(false);
    expect(coalescer.isInFlight(id)).toBe(true);

    expect(coalescer.markCommitted(id, 0)).toBe(false);
    expect(coalescer.isInFlight(id)).toBe(true);

    expect(coalescer.markCommitted(id, 3)).toBe(true);
    expect(coalescer.isInFlight(id)).toBe(false);
    expect(coalescer.canReconcile(id, 3)).toBe(true);
    expect(coalescer.canReconcile(id, 4)).toBe(false);

    expect(coalescer.markCommitted(id, 0)).toBe(false);
    expect(coalescer.canReconcile(id, 3)).toBe(true);
  });

  it("distinguishes stale failures from the latest failure", () => {
    const coalescer = createToggleCoalescer<boolean>();
    const id = "item-fail";

    coalescer.schedule(id, true);
    coalescer.schedule(id, false);

    expect(coalescer.markFailed(id, 1)).toEqual({ isLatest: false });
    expect(coalescer.isInFlight(id)).toBe(true);

    expect(coalescer.markFailed(id, 2)).toEqual({ isLatest: true });
    expect(coalescer.isInFlight(id)).toBe(false);
    expect(coalescer.canReconcile(id, 2)).toBe(false);
  });

  it("starts a new flush and increments revision after completion", () => {
    const coalescer = createToggleCoalescer<number>();
    const id = "item-next";

    expect(coalescer.schedule(id, 1)).toEqual({
      rev: 1,
      shouldStartFlush: true,
    });
    expect(coalescer.markCommitted(id, 1)).toBe(true);
    expect(coalescer.isInFlight(id)).toBe(false);

    expect(coalescer.schedule(id, 2)).toEqual({
      rev: 2,
      shouldStartFlush: true,
    });
    expect(coalescer.isInFlight(id)).toBe(true);
    expect(coalescer.getLatest(id)).toEqual({ rev: 2, value: 2 });
  });

  it("isolates multiple ids and supports non-boolean payloads", () => {
    const stringCoalescer = createToggleCoalescer<string>();

    expect(stringCoalescer.schedule("a", "alpha")).toEqual({
      rev: 1,
      shouldStartFlush: true,
    });
    expect(stringCoalescer.schedule("b", "beta")).toEqual({
      rev: 1,
      shouldStartFlush: true,
    });
    expect(stringCoalescer.schedule("a", "alpha-2")).toEqual({
      rev: 2,
      shouldStartFlush: false,
    });

    expect(stringCoalescer.getLatest("a")).toEqual({
      rev: 2,
      value: "alpha-2",
    });
    expect(stringCoalescer.getLatest("b")).toEqual({
      rev: 1,
      value: "beta",
    });
    expect(stringCoalescer.markCommitted("a", 2)).toBe(true);
    expect(stringCoalescer.isInFlight("a")).toBe(false);
    expect(stringCoalescer.isInFlight("b")).toBe(true);

    const objectCoalescer = createToggleCoalescer<{
      enabled: boolean;
      note: string;
    }>();
    const payload = { enabled: false, note: "paused" };

    expect(objectCoalescer.schedule("obj", payload)).toEqual({
      rev: 1,
      shouldStartFlush: true,
    });
    expect(objectCoalescer.getLatest("obj")).toEqual({
      rev: 1,
      value: payload,
    });
    expect(objectCoalescer.getLatest("obj")?.value).toBe(payload);
  });
});
