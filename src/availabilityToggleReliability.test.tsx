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
  it("tracks pending product toggles independently with optimistic UI and unlocks after failure", async () => {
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
    expect(firstToggle.disabled).toBe(true);
    expect(secondToggle.disabled).toBe(false);

    fireEvent.click(secondToggle);
    expect(secondToggle.checked).toBe(false);
    expect(firstToggle.disabled).toBe(true);
    expect(secondToggle.disabled).toBe(true);

    await act(async () => {
      p1.reject(new Error("network failed"));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(firstToggle.disabled).toBe(false);
      expect(firstToggle.checked).toBe(true);
      expect(secondToggle.disabled).toBe(true);
      expect(screen.getByRole("alert").textContent).toContain(
        "ไม่สามารถเปลี่ยนสถานะเมนูได้",
      );
    });

    await act(async () => {
      p2.resolve(undefined);
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(secondToggle.disabled).toBe(false);
    });
  });

  it("unlocks a hung product toggle on timeout and shows a retry alert", async () => {
    vi.useFakeTimers();
    mocks.saveProduct.mockImplementation(() => new Promise(() => undefined));

    render(<ProductsPage />);
    const toggle = screen.getByLabelText(
      `เปิดขาย ${mocks.products[0].name}`,
    ) as HTMLInputElement;

    fireEvent.click(toggle);
    expect(toggle.disabled).toBe(true);
    expect(toggle.checked).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(AVAILABILITY_WRITE_TIMEOUT_MS);
    });

    expect(toggle.disabled).toBe(false);
    expect(toggle.checked).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain(
      "ไม่สามารถเชื่อมต่อเพื่อบันทึกแคตตาล็อกได้",
    );
  });

  it("flips a Main Menu switch on the 1st click, sends disabledSource: 'menu', and does not snap back before snapshot arrives", async () => {
    mocks.saveProduct.mockResolvedValueOnce(undefined);

    render(<ProductsPage />);
    fireEvent.click(screen.getByRole("tab", { name: "เมนูหลัก" }));

    const firstName = mocks.products[0].name;
    const toggle = screen.getByLabelText(
      `สถานะเปิดขาย ${firstName}`,
    ) as HTMLInputElement;
    expect(toggle.checked).toBe(true);

    fireEvent.click(toggle);
    await waitFor(() => {
      expect(mocks.saveProduct).toHaveBeenCalledTimes(1);
      expect(toggle.disabled).toBe(false);
    });
    expect(mocks.saveProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        id: mocks.products[0].id,
        active: false,
        disabledSource: "menu",
      }),
    );
    // Must stay flipped even though mocks.products has not been updated yet!
    expect(toggle.checked).toBe(false);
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
    await waitFor(() => expect(toggle.disabled).toBe(false));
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
    await waitFor(() => expect(toggle.disabled).toBe(false));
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
    fireEvent.click(screen.getByRole("tab", { name: "เมนูหลัก" }));

    const t1 = screen.getByLabelText(
      `สถานะเปิดขาย ${mocks.products[0].name}`,
    ) as HTMLInputElement;
    const t2 = screen.getByLabelText(
      `สถานะเปิดขาย ${mocks.products[1].name}`,
    ) as HTMLInputElement;

    fireEvent.click(t1);
    fireEvent.click(t2);
    await waitFor(() => {
      expect(t1.disabled).toBe(false);
      expect(t2.disabled).toBe(false);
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
});
