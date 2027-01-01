import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultProducts } from "./data";
import { separatedPackagingAvailabilityId } from "./lib";
import { fallbackOptionGroups } from "./optionCatalogue";
import type { OptionGroup, Product, ToppingAvailability } from "./types";
import {
  AVAILABILITY_TIMEOUT_MESSAGE,
  AVAILABILITY_WRITE_TIMEOUT_MS,
  createSerialQueue,
  withTimeout,
} from "./utils/asyncQueue";
import type { SerialQueueTaskContext } from "./utils/asyncQueue";

const mocks = vi.hoisted(() => ({
  catalogueError: "",
  syncError: "",
  optionGroups: [] as OptionGroup[],
  products: [] as Product[],
  toppingAvailability: {} as ToppingAvailability,
  saveOptionGroup: vi.fn(async () => undefined),
  saveProduct: vi.fn(async () => undefined),
  setToppingAvailability: vi.fn(async () => undefined),
}));

vi.mock("./store", () => ({
  useData: () => ({
    optionGroups: mocks.optionGroups,
    catalogueError: mocks.catalogueError,
    syncError: mocks.syncError,
    products: mocks.products,
    toppingAvailability: mocks.toppingAvailability,
    saveOptionGroup: mocks.saveOptionGroup,
    saveProduct: mocks.saveProduct,
    setToppingAvailability: mocks.setToppingAvailability,
  }),
}));

import GlobalPackagingAvailabilityToggle from "./components/GlobalPackagingAvailabilityToggle";
import ProductsPage from "./pages/ProductsPage";

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.catalogueError = "";
  mocks.syncError = "";
  mocks.optionGroups = structuredClone(fallbackOptionGroups);
  mocks.products = structuredClone(defaultProducts).slice(0, 2);
  mocks.toppingAvailability = {};
});

describe("asyncQueue helpers", () => {
  it("runs concurrent tasks sequentially and recovers after a rejected task", async () => {
    const queue = createSerialQueue();
    const events: string[] = [];
    const first = createDeferred<undefined>();

    const p1 = queue.enqueue(async () => {
      events.push("first:start");
      await first.promise;
      events.push("first:reject");
      throw new Error("boom");
    });
    const p2 = queue.enqueue(async () => {
      events.push("second:start");
      return "ok";
    });

    await Promise.resolve();
    expect(events).toEqual(["first:start"]);

    first.resolve(undefined);
    await expect(p1).rejects.toThrow("boom");
    await expect(p2).resolves.toBe("ok");
    expect(events).toEqual(["first:start", "first:reject", "second:start"]);
  });

  it("rejects stalled promises with deadline-exceeded after timeoutMs", async () => {
    vi.useFakeTimers();
    const never = new Promise<void>(() => undefined);
    const wrapped = withTimeout(never, 5000);
    const expectation = expect(wrapped).rejects.toMatchObject({
      code: "deadline-exceeded",
      message: AVAILABILITY_TIMEOUT_MESSAGE,
    });
    await vi.advanceTimersByTimeAsync(5000);
    await expectation;
  });
});

describe("availability toggle reliability", () => {
  it("tracks pending product toggles independently with optimistic UI, coalescing, and rollback on failure", async () => {
    const p1 = createDeferred<undefined>();
    const p2 = createDeferred<undefined>();
    mocks.saveProduct
      .mockImplementationOnce(() => p1.promise)
      .mockImplementationOnce(() => p2.promise);

    render(<ProductsPage />);
    const firstName = mocks.products[0].name;
    const secondName = mocks.products[1].name;
    const firstToggle = screen.getByLabelText(
      `เปิดขาย ${firstName}`,
    ) as HTMLInputElement;
    const secondToggle = screen.getByLabelText(
      `เปิดขาย ${secondName}`,
    ) as HTMLInputElement;

    expect(firstToggle.checked).toBe(true);
    expect(secondToggle.checked).toBe(true);

    fireEvent.click(firstToggle);
    expect(firstToggle.checked).toBe(false);
    expect(firstToggle.getAttribute("aria-busy")).toBe("true");
    expect(secondToggle.getAttribute("aria-busy")).toBeNull();

    fireEvent.click(secondToggle);
    expect(secondToggle.checked).toBe(false);
    expect(firstToggle.getAttribute("aria-busy")).toBe("true");
    expect(secondToggle.getAttribute("aria-busy")).toBe("true");

    await act(async () => {
      p1.reject(new Error("network failed"));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(firstToggle.getAttribute("aria-busy")).toBeNull();
      expect(firstToggle.checked).toBe(true);
      expect(secondToggle.getAttribute("aria-busy")).toBe("true");
      expect(screen.getByRole("alert").textContent).toContain(
        "ไม่สามารถเปลี่ยนสถานะเมนูได้",
      );
    });

    await act(async () => {
      p2.resolve(undefined);
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(secondToggle.getAttribute("aria-busy")).toBeNull();
    });
  });

  it("unlocks a hung product toggle on timeout without falsely claiming offline when navigator.onLine is true", async () => {
    vi.useFakeTimers();
    const originalOnLine = navigator.onLine;
    Object.defineProperty(navigator, "onLine", {
      value: true,
      configurable: true,
    });
    try {
      mocks.saveProduct.mockImplementation(() => new Promise(() => undefined));

      render(<ProductsPage />);
      const toggle = screen.getByLabelText(
        `เปิดขาย ${mocks.products[0].name}`,
      ) as HTMLInputElement;

      fireEvent.click(toggle);
      expect(toggle.getAttribute("aria-busy")).toBe("true");
      expect(toggle.checked).toBe(false);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(AVAILABILITY_WRITE_TIMEOUT_MS);
      });

      expect(toggle.getAttribute("aria-busy")).toBeNull();
      expect(toggle.checked).toBe(true);
      const alertText = screen.getByRole("alert").textContent ?? "";
      expect(alertText).toContain("การบันทึกใช้เวลานานกว่าปกติ");
      expect(alertText).not.toContain("ตรวจสอบอินเทอร์เน็ต");
    } finally {
      Object.defineProperty(navigator, "onLine", {
        value: originalOnLine,
        configurable: true,
      });
    }
  });

  it("shows a genuine offline message when navigator.onLine is false", async () => {
    const originalOnLine = navigator.onLine;
    Object.defineProperty(navigator, "onLine", {
      value: false,
      configurable: true,
    });
    try {
      mocks.saveProduct.mockRejectedValueOnce(
        Object.assign(new Error("offline timeout"), {
          code: "deadline-exceeded",
        }),
      );
      render(<ProductsPage />);
      fireEvent.click(screen.getByLabelText(`เปิดขาย ${mocks.products[0].name}`));
      await waitFor(() => {
        expect(screen.getByRole("alert").textContent).toContain(
          "อุปกรณ์ไม่ได้เชื่อมต่ออินเทอร์เน็ต",
        );
      });
    } finally {
      Object.defineProperty(navigator, "onLine", {
        value: originalOnLine,
        configurable: true,
      });
    }
  });

  it("coalesces rapid 3-tap toggles on the same switch (OFF -> ON -> OFF) without intermediate bounce", async () => {
    const firstWrite = createDeferred<undefined>();
    const finalWrite = createDeferred<undefined>();
    mocks.saveProduct
      .mockImplementationOnce(() => firstWrite.promise)
      .mockImplementationOnce(() => finalWrite.promise);

    const view = render(<ProductsPage />);
    const label = `เปิดขาย ${mocks.products[0].name}`;
    const getToggle = () => screen.getByLabelText(label) as HTMLInputElement;

    // 3 rapid taps while first write is still in flight: true -> false -> true -> false
    fireEvent.click(getToggle());
    expect(getToggle().checked).toBe(false);
    fireEvent.click(getToggle());
    expect(getToggle().checked).toBe(true);
    fireEvent.click(getToggle());
    expect(getToggle().checked).toBe(false);

    // Resolve first write while newer intent (rev 3) is waiting
    await act(async () => {
      firstWrite.resolve(undefined);
      await Promise.resolve();
    });
    // Wait until the coalesced second write (rev 3) actually starts
    await waitFor(() => {
      expect(mocks.saveProduct).toHaveBeenCalledTimes(2);
    });
    // Simulate stale snapshot arriving with active: true — MUST NOT bounce switch back!
    mocks.products = [
      { ...mocks.products[0], active: true },
      mocks.products[1],
    ];
    view.rerender(<ProductsPage />);
    expect(getToggle().checked).toBe(false);

    // Finish coalesced final write
    await act(async () => {
      finalWrite.resolve(undefined);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(getToggle().getAttribute("aria-busy")).toBeNull();
    });
    expect(getToggle().checked).toBe(false);
    expect(mocks.saveProduct).toHaveBeenCalledTimes(2);
    expect(mocks.saveProduct).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: mocks.products[0].id,
        active: false,
        disabledSource: "availability",
      }),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("handles rapid consecutive toggles across 4 different products with zero bounce or offline alert", async () => {
    mocks.products = structuredClone(defaultProducts).slice(0, 4);
    mocks.saveProduct.mockResolvedValue(undefined);

    render(<ProductsPage />);

    const toggles = mocks.products.map(
      (product) =>
        screen.getByLabelText(`เปิดขาย ${product.name}`) as HTMLInputElement,
    );
    for (const toggle of toggles) {
      fireEvent.click(toggle);
    }
    await waitFor(() => {
      for (const toggle of toggles) {
        expect(toggle.getAttribute("aria-busy")).toBeNull();
        expect(toggle.checked).toBe(false);
      }
    });
    expect(mocks.saveProduct).toHaveBeenCalledTimes(4);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows visual divider in Main Menu and completely hides menu-disabled items in Stock Check", () => {
    mocks.products = [
      { ...defaultProducts[0], active: true },
      {
        ...defaultProducts[1],
        active: false,
        disabledSource: "availability",
      },
    ];
    const view = render(<ProductsPage />);
    expect(screen.queryByRole("separator")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "เมนูหลัก" }));
    expect(screen.queryByRole("separator")).toBeNull();

    mocks.products = [
      { ...defaultProducts[0], active: true },
      {
        ...defaultProducts[1],
        active: false,
        disabledSource: "availability",
      },
      { ...defaultProducts[2], active: false, disabledSource: "menu" },
    ];
    view.rerender(<ProductsPage />);
    const menuDivider = screen.getByRole("separator", {
      name: "ปิดการขายจากเมนูหลัก (1 รายการ)",
    });
    expect(menuDivider).toBeTruthy();

    // V4-2 intentional UX upgrade: discontinued items are hidden from เช็คของหมด
    fireEvent.click(screen.getByRole("tab", { name: "เช็คของหมด" }));
    expect(screen.queryByRole("separator")).toBeNull();
    expect(screen.queryByText(defaultProducts[2].name)).toBeNull();
    expect(screen.getByText(/ซ่อนเมนูที่ปิดขายจากเมนูหลัก 1 รายการ/)).toBeTruthy();
  });

  it("discontinues a product via the Edit Product Modal red button and sets disabledSource: 'menu'", async () => {
    mocks.saveProduct.mockResolvedValueOnce(undefined);

    render(<ProductsPage />);
    fireEvent.click(screen.getByRole("tab", { name: "เมนูหลัก" }));

    // No outer toggle switches on เมนูหลัก cards
    expect(screen.queryByLabelText(`สถานะเปิดขาย ${mocks.products[0].name}`)).toBeNull();

    const firstCard = screen.getByText(mocks.products[0].name).closest("article")!;
    fireEvent.click(
      Array.from(firstCard.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("แก้ไข"),
      )!,
    );
    expect(screen.getByText("ยกเลิกขายเมนูนี้")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "ยกเลิก" }));

    await waitFor(() => {
      expect(mocks.saveProduct).toHaveBeenCalledTimes(1);
    });
    expect(mocks.saveProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        id: mocks.products[0].id,
        active: false,
        disabledSource: "menu",
      }),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("sends disabledSource: 'availability' when toggled OFF from Stock Check and clears it when re-enabled", async () => {
    mocks.saveProduct.mockResolvedValue(undefined);

    render(<ProductsPage />);
    const firstName = mocks.products[0].name;
    const toggle = screen.getByLabelText(
      `เปิดขาย ${firstName}`,
    ) as HTMLInputElement;

    fireEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-busy")).toBeNull());
    expect(mocks.saveProduct).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        id: mocks.products[0].id,
        active: false,
        disabledSource: "availability",
      }),
    );
    expect(toggle.checked).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();

    // Turn back ON on the very next single click
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-busy")).toBeNull());
    expect(mocks.saveProduct).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        id: mocks.products[0].id,
        active: true,
        disabledSource: undefined,
      }),
    );
    expect(toggle.checked).toBe(true);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("handles rapid toggles across multiple products with zero false internet alerts", async () => {
    mocks.saveProduct.mockResolvedValue(undefined);

    render(<ProductsPage />);

    const t1 = screen.getByLabelText(
      `เปิดขาย ${mocks.products[0].name}`,
    ) as HTMLInputElement;
    const t2 = screen.getByLabelText(
      `เปิดขาย ${mocks.products[1].name}`,
    ) as HTMLInputElement;

    fireEvent.click(t1);
    fireEvent.click(t2);
    await waitFor(() => {
      expect(t1.getAttribute("aria-busy")).toBeNull();
      expect(t2.getAttribute("aria-busy")).toBeNull();
    });
    expect(t1.checked).toBe(false);
    expect(t2.checked).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("surfaces listener syncError visibly on ProductsPage", () => {
    mocks.syncError = "การเชื่อมต่อรายการสินค้าขาดหาย กรุณารีเฟรชหน้าเว็บ";
    render(<ProductsPage />);
    expect(screen.getByRole("alert").textContent).toContain(
      "การเชื่อมต่อรายการสินค้าขาดหาย",
    );
  });

  it("disables GlobalPackagingAvailabilityToggle while saving and shows Thai error on failure", async () => {
    const pending = createDeferred<undefined>();
    mocks.setToppingAvailability.mockImplementationOnce(() => pending.promise);

    render(<GlobalPackagingAvailabilityToggle />);
    const toggle = screen.getByLabelText(
      "แยกท็อปปิ้งพร้อมขาย",
    ) as HTMLInputElement;
    expect(toggle.checked).toBe(true);

    fireEvent.click(toggle);
    expect(mocks.setToppingAvailability).toHaveBeenCalledWith(
      separatedPackagingAvailabilityId,
      false,
    );
    expect(toggle.disabled).toBe(true);
    expect(toggle.checked).toBe(false);

    await act(async () => {
      pending.reject(new Error("failed"));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(toggle.disabled).toBe(false);
      expect(toggle.checked).toBe(true);
      expect(screen.getByRole("alert").textContent).toContain(
        "ไม่สามารถเปลี่ยนสถานะแยกท็อปปิ้งได้",
      );
    });
  });

  it("clears optimisticProductState after markCommitted when storedProducts already matches and via Edit Product Modal save/discontinue", async () => {
    const firstWrite = createDeferred<undefined>();
    const secondWrite = createDeferred<undefined>();
    mocks.saveProduct
      .mockImplementationOnce(() => firstWrite.promise)
      .mockImplementationOnce(() => secondWrite.promise);

    const view = render(<ProductsPage />);
    const label = `เปิดขาย ${mocks.products[0].name}`;
    const getToggle = () => screen.getByLabelText(label) as HTMLInputElement;

    expect(getToggle().checked).toBe(true);

    // Rapid OFF -> ON while the first write is pending.
    fireEvent.click(getToggle());
    expect(getToggle().checked).toBe(false);
    fireEvent.click(getToggle());
    expect(getToggle().checked).toBe(true);
    expect(getToggle().getAttribute("aria-busy")).toBe("true");

    await act(async () => {
      firstWrite.resolve(undefined);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(mocks.saveProduct).toHaveBeenCalledTimes(2);
    });

    // storedProducts already has active: true when the final write commits.
    await act(async () => {
      secondWrite.resolve(undefined);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(getToggle().getAttribute("aria-busy")).toBeNull();
    });
    expect(getToggle().checked).toBe(true);

    // No stale optimistic override: an external active: false update reflects immediately.
    mocks.products = [
      { ...mocks.products[0], active: false, disabledSource: "availability" },
      mocks.products[1],
    ];
    view.rerender(<ProductsPage />);
    expect(getToggle().checked).toBe(false);

    // Edit Product Modal saveProduct clears lingering optimistic state.
    cleanup();
    mocks.products = structuredClone(defaultProducts).slice(0, 2);
    mocks.saveProduct.mockResolvedValue(undefined);
    const lingeringWrite = createDeferred<undefined>();
    mocks.saveProduct.mockImplementationOnce(() => lingeringWrite.promise);

    render(<ProductsPage />);
    const modalToggle = screen.getByLabelText(
      `เปิดขาย ${mocks.products[0].name}`,
    ) as HTMLInputElement;
    fireEvent.click(modalToggle);
    expect(modalToggle.checked).toBe(false);
    await act(async () => {
      lingeringWrite.resolve(undefined);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(modalToggle.getAttribute("aria-busy")).toBeNull();
    });
    expect(modalToggle.checked).toBe(false);

    fireEvent.click(screen.getByRole("tab", { name: "เมนูหลัก" }));
    const firstCard = screen
      .getByText(mocks.products[0].name)
      .closest("article")!;
    fireEvent.click(
      Array.from(firstCard.querySelectorAll("button")).find((button) =>
        button.textContent?.includes("แก้ไข"),
      )!,
    );
    fireEvent.click(screen.getByRole("button", { name: /บันทึกสินค้า/ }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    fireEvent.click(screen.getByRole("tab", { name: "เช็คของหมด" }));
    expect(
      (screen.getByLabelText(`เปิดขาย ${mocks.products[0].name}`) as HTMLInputElement)
        .checked,
    ).toBe(true);

    // Edit Product Modal discontinue also clears lingering optimistic state.
    const discontinueWrite = createDeferred<undefined>();
    mocks.saveProduct.mockImplementationOnce(() => discontinueWrite.promise);
    const discontinueToggle = screen.getByLabelText(
      `เปิดขาย ${mocks.products[0].name}`,
    ) as HTMLInputElement;
    fireEvent.click(discontinueToggle);
    expect(discontinueToggle.checked).toBe(false);
    await act(async () => {
      discontinueWrite.resolve(undefined);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(discontinueToggle.getAttribute("aria-busy")).toBeNull();
    });
    expect(discontinueToggle.checked).toBe(false);

    fireEvent.click(screen.getByRole("tab", { name: "เมนูหลัก" }));
    const discontinueCard = screen
      .getByText(mocks.products[0].name)
      .closest("article")!;
    fireEvent.click(
      Array.from(discontinueCard.querySelectorAll("button")).find((button) =>
        button.textContent?.includes("แก้ไข"),
      )!,
    );
    fireEvent.click(screen.getByRole("button", { name: "ยกเลิก" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    fireEvent.click(screen.getByRole("tab", { name: "เช็คของหมด" }));
    expect(
      (screen.getByLabelText(`เปิดขาย ${mocks.products[0].name}`) as HTMLInputElement)
        .checked,
    ).toBe(true);
  });

  it("coalesces 3 rapid choice taps (OFF -> ON -> OFF) without dropping taps or bouncing on stale toppingAvailability", async () => {
    const firstWrite = createDeferred<undefined>();
    const finalWrite = createDeferred<undefined>();
    mocks.setToppingAvailability
      .mockImplementationOnce(() => firstWrite.promise)
      .mockImplementationOnce(() => finalWrite.promise);

    const view = render(<ProductsPage />);
    const availabilityId = "banana";
    const label = "เปิดขาย กล้วย";
    const getToggle = () => screen.getByLabelText(label) as HTMLInputElement;

    expect(getToggle().checked).toBe(true);

    // 3 rapid taps: OFF -> ON -> OFF while the first write is still in flight.
    fireEvent.click(getToggle());
    expect(getToggle().checked).toBe(false);
    fireEvent.click(getToggle());
    expect(getToggle().checked).toBe(true);
    fireEvent.click(getToggle());
    expect(getToggle().checked).toBe(false);
    expect(getToggle().getAttribute("aria-busy")).toBe("true");

    expect(mocks.setToppingAvailability.mock.calls[0]).toEqual([
      availabilityId,
      false,
    ]);
    expect(mocks.setToppingAvailability.mock.calls[0]).toHaveLength(2);

    await act(async () => {
      firstWrite.resolve(undefined);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(mocks.setToppingAvailability).toHaveBeenCalledTimes(2);
    });
    // Coalesced rev 3 writes false again instead of the intermediate ON (true).
    expect(mocks.setToppingAvailability.mock.calls[1]).toEqual([
      availabilityId,
      false,
    ]);
    expect(mocks.setToppingAvailability.mock.calls[1]).toHaveLength(2);

    // Stale snapshot arriving with available: true must not bounce the toggle ON.
    mocks.toppingAvailability = { [availabilityId]: true };
    view.rerender(<ProductsPage />);
    expect(getToggle().checked).toBe(false);
    expect(getToggle().getAttribute("aria-busy")).toBe("true");

    await act(async () => {
      finalWrite.resolve(undefined);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(getToggle().getAttribute("aria-busy")).toBeNull();
    });
    expect(getToggle().checked).toBe(false);
    expect(mocks.setToppingAvailability).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("separates queue wait from executionTimeoutMs and guards stale post-timeout continuation", async () => {
    vi.useFakeTimers();
    const queue = createSerialQueue();
    let taskBContext: SerialQueueTaskContext | undefined;

    const taskA = queue.enqueue(
      () =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, 12_000);
        }),
    );
    const taskB = queue.enqueue(
      (ctx) => {
        taskBContext = ctx;
        return new Promise<void>((resolve) => {
          setTimeout(() => {
            ctx.throwIfTimedOut();
            resolve();
          }, 5_000);
        });
      },
      { executionTimeoutMs: 15_000 },
    );

    await vi.advanceTimersByTimeAsync(12_000);
    await vi.advanceTimersByTimeAsync(5_000);
    await expect(taskA).resolves.toBeUndefined();
    await expect(taskB).resolves.toBeUndefined();
    expect(taskBContext?.timedOut).toBe(false);

    const timedQueue = createSerialQueue();
    let staleContext: SerialQueueTaskContext | undefined;
    let releaseLate: (() => void) | undefined;
    const timedTask = timedQueue.enqueue(
      (ctx) => {
        staleContext = ctx;
        return new Promise<void>((resolve) => {
          releaseLate = resolve;
        });
      },
      { executionTimeoutMs: 5_000 },
    );
    const rejection = expect(timedTask).rejects.toMatchObject({
      code: "deadline-exceeded",
    });
    await vi.advanceTimersByTimeAsync(5_000);
    await rejection;
    expect(staleContext?.timedOut).toBe(true);
    expect(() => staleContext?.throwIfTimedOut()).toThrow();
    try {
      staleContext?.throwIfTimedOut();
    } catch (error) {
      expect(error).toMatchObject({ code: "deadline-exceeded" });
    }
    releaseLate?.();
  });
});
