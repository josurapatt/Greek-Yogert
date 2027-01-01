import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { onSnapshot } from "firebase/firestore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CustomerOrderingOperationsPanel from "./components/CustomerOrderingOperationsPanel";

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  useData: vi.fn(),
  change: vi.fn(),
  loadIndicators: vi.fn(),
  control: {
    schemaVersion: 1,
    enabled: true,
    reason: "",
    message: "",
  } as Record<string, unknown>,
}));

vi.mock("./firebase", () => ({ db: {} }));
vi.mock("./store", () => ({
  useAuth: mocks.useAuth,
  useData: mocks.useData,
}));
vi.mock("firebase/firestore", () => ({
  doc: vi.fn(() => "settings/customerOrdering"),
  onSnapshot: vi.fn((_reference, next) => {
    next({ exists: () => true, data: () => mocks.control });
    return vi.fn();
  }),
}));
vi.mock("./customerOrderingControl", async () => {
  const actual = await vi.importActual<
    typeof import("./customerOrderingControl")
  >("./customerOrderingControl");
  return {
    ...actual,
    disabledForReview: () => false,
    changeCustomerOrderingControl: mocks.change,
  };
});
vi.mock("./operationalMonitoring", () => ({
  loadOperationalIndicators: mocks.loadIndicators,
}));

afterEach(cleanup);

describe("Customer Ordering Operations authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.control = {
      schemaVersion: 1,
      enabled: true,
      reason: "initial",
      message: "",
      updatedAt: { toMillis: () => 1 },
      updatedBy: "staff-1",
      changeId: "change-1",
      disabledAt: null,
    };
    mocks.useData.mockReturnValue({
      products: [],
      toppingAvailability: {},
      customerRequests: [],
    });
    mocks.loadIndicators.mockImplementation(async () => ({
      control: mocks.control,
      indicators: [
        {
          id: "backlog",
          label: "Pending backlog",
          severity: "warning",
          detail: "warning threshold reached",
        },
        {
          id: "projection",
          label: "Projection V2 integrity",
          severity: "critical",
          detail: "projection mismatch",
        },
      ],
    }));
    mocks.change.mockResolvedValue(undefined);
  });

  it("lets ordinary Staff perform an emergency disable and shows indicators", async () => {
    mocks.useAuth.mockReturnValue({ user: { uid: "ordinary" } });
    const view = render(<CustomerOrderingOperationsPanel />);
    await screen.findByText("Projection V2 integrity");
    expect(view.container.querySelector(".indicator.warning")).toBeTruthy();
    expect(view.container.querySelector(".indicator.critical")).toBeTruthy();
    const inputs = view.container.querySelectorAll(
      '.operations-action-form input:not([type="checkbox"])',
    );
    fireEvent.change(inputs[0], { target: { value: "Emergency maintenance" } });
    fireEvent.change(inputs[1], { target: { value: "Please contact Staff" } });
    fireEvent.click(view.container.querySelector("button.danger")!);
    await waitFor(() =>
      expect(mocks.change).toHaveBeenCalledWith(
        {},
        expect.objectContaining({
          enabled: false,
          actorUid: "ordinary",
          canManageCustomerOrdering: false,
          reason: "Emergency maintenance",
        }),
      ),
    );
    await screen.findByText("ปิดรับคำสั่งซื้อใหม่แล้ว");
    await waitFor(() => {
      expect(mocks.loadIndicators).toHaveBeenCalledTimes(2);
      expect(
        (
          screen.getByRole("button", {
            name: "อัปเดตตัวชี้วัด",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
    });
  });

  it("does not let ordinary Staff re-enable intake", async () => {
    mocks.control = {
      schemaVersion: 1,
      enabled: false,
      reason: "maintenance",
      message: "closed",
      updatedAt: { toMillis: () => 1 },
      updatedBy: "staff-1",
      changeId: "change-1",
      disabledAt: { toMillis: () => 1 },
    };
    mocks.useAuth.mockReturnValue({ user: { uid: "ordinary" } });
    const view = render(<CustomerOrderingOperationsPanel />);
    await screen.findByText("Projection V2 integrity");
    const input = view.container.querySelector(
      '.operations-action-form input:not([type="checkbox"])',
    )!;
    fireEvent.change(input, { target: { value: "Reviewed" } });
    fireEvent.click(view.container.querySelector('input[type="checkbox"]')!);
    const enable = view.container.querySelector(
      "button.primary",
    ) as HTMLButtonElement;
    expect(enable.disabled).toBe(true);
    fireEvent.click(enable);
    expect(mocks.change).not.toHaveBeenCalled();
  });

  it("lets capable Staff re-enable only after reason and confirmation", async () => {
    mocks.control = {
      schemaVersion: 1,
      enabled: false,
      reason: "maintenance",
      message: "closed",
      updatedAt: { toMillis: () => 1 },
      updatedBy: "staff-1",
      changeId: "change-1",
      disabledAt: { toMillis: () => 1 },
    };
    mocks.useAuth.mockReturnValue({
      user: { uid: "capable", canManageCustomerOrdering: true },
    });
    const view = render(<CustomerOrderingOperationsPanel />);
    await screen.findByText("Projection V2 integrity");
    const enable = view.container.querySelector(
      "button.primary",
    ) as HTMLButtonElement;
    expect(enable.disabled).toBe(true);
    fireEvent.change(
      view.container.querySelector(
        '.operations-action-form input:not([type="checkbox"])',
      )!,
      { target: { value: "Incident reviewed" } },
    );
    expect(enable.disabled).toBe(true);
    fireEvent.click(view.container.querySelector('input[type="checkbox"]')!);
    expect(enable.disabled).toBe(false);
    fireEvent.click(enable);
    await waitFor(() =>
      expect(mocks.change).toHaveBeenCalledWith(
        {},
        expect.objectContaining({
          enabled: true,
          actorUid: "capable",
          canManageCustomerOrdering: true,
          reason: "Incident reviewed",
        }),
      ),
    );
    await screen.findByText("เปิดรับคำสั่งซื้อของลูกค้าแล้ว");
    await waitFor(() => {
      expect(mocks.loadIndicators).toHaveBeenCalledTimes(2);
      expect(
        (
          screen.getByRole("button", {
            name: "อัปเดตตัวชี้วัด",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
    });
  });

  it("supports controls-only mode with editable quick presets and no indicators", () => {
    mocks.useAuth.mockReturnValue({ user: { uid: "ordinary" } });
    render(<CustomerOrderingOperationsPanel mode="controls-only" />);

    expect(screen.queryByText("Projection V2 integrity")).toBeNull();
    expect(mocks.loadIndicators).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("button", { name: "คิวหน้าร้านแน่นมาก" }),
    );
    const reasonInput = screen.getByLabelText(
      "เหตุผล (จำเป็น)",
    ) as HTMLInputElement;
    const messageInput = screen.getByLabelText(
      "ข้อความแจ้งลูกค้า",
    ) as HTMLInputElement;
    expect(reasonInput.value).toBe("คิวหน้าร้านแน่นมาก");
    expect(messageInput.value).toContain("คิวหน้าร้านแน่นมาก");

    fireEvent.change(reasonInput, { target: { value: "คิวแน่นพิเศษ" } });
    expect(reasonInput.value).toBe("คิวแน่นพิเศษ");
  });

  it("supports indicators-only mode without kill-switch controls", async () => {
    mocks.useAuth.mockReturnValue({ user: { uid: "ordinary" } });
    const view = render(
      <CustomerOrderingOperationsPanel mode="indicators-only" />,
    );

    await screen.findByText("Projection V2 integrity");
    expect(view.container.querySelector("button.danger")).toBeNull();
    expect(
      screen.getByRole("button", { name: "อัปเดตตัวชี้วัด" }),
    ).toBeTruthy();
  });

  it("shows the loading state before onSnapshot emits and hides all action buttons", () => {
    vi.mocked(onSnapshot).mockImplementationOnce(() => vi.fn());
    mocks.useAuth.mockReturnValue({ user: { uid: "ordinary" } });

    render(<CustomerOrderingOperationsPanel />);

    expect(screen.getByText("กำลังตรวจสอบสถานะการรับคำสั่งซื้อ…")).toBeTruthy();
    expect(screen.getByText("กำลังโหลดสถานะ…")).toBeTruthy();
    expect(screen.queryByText("ปิดรับคำสั่งซื้อใหม่")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "ปิดรับคำสั่งซื้อฉุกเฉิน" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "เปิดรับคำสั่งซื้ออีกครั้ง" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "คิวหน้าร้านแน่นมาก" }),
    ).toBeNull();
  });

  it("treats every 8-field malformed control variant as invalid even after refresh", async () => {
    const validEnabled = {
      schemaVersion: 1,
      enabled: true,
      reason: "initial",
      message: "",
      updatedAt: { toMillis: () => 1 },
      updatedBy: "staff-1",
      changeId: "change-1",
      disabledAt: null,
    };
    const missingChangeId = Object.fromEntries(
      Object.entries(validEnabled).filter(([key]) => key !== "changeId"),
    );
    const malformedVariants: Record<string, unknown>[] = [
      missingChangeId,
      {
        ...validEnabled,
        enabled: false,
        reason: "maintenance",
        disabledAt: null,
      },
      { ...validEnabled, extraKey: "unexpected" },
      { ...validEnabled, reason: "" },
    ];
    mocks.useAuth.mockReturnValue({
      user: { uid: "capable", canManageCustomerOrdering: true },
    });

    for (const malformed of malformedVariants) {
      cleanup();
      vi.clearAllMocks();
      mocks.control = malformed;
      mocks.loadIndicators.mockResolvedValue({
        control: malformed,
        indicators: [],
      });

      render(<CustomerOrderingOperationsPanel />);

      expect(screen.getByText(/เอกสารควบคุมไม่ถูกต้อง/)).toBeTruthy();
      expect(
        screen.queryByRole("button", { name: "ปิดรับคำสั่งซื้อฉุกเฉิน" }),
      ).toBeNull();
      expect(
        screen.queryByRole("button", { name: "เปิดรับคำสั่งซื้ออีกครั้ง" }),
      ).toBeNull();

      fireEvent.click(
        screen.getByRole("button", { name: "อัปเดตตัวชี้วัด" }),
      );
      await waitFor(() =>
        expect(mocks.loadIndicators).toHaveBeenCalledTimes(2),
      );
      expect(screen.getByText(/เอกสารควบคุมไม่ถูกต้อง/)).toBeTruthy();
      expect(
        screen.queryByRole("button", { name: "ปิดรับคำสั่งซื้อฉุกเฉิน" }),
      ).toBeNull();
      expect(
        screen.queryByRole("button", { name: "เปิดรับคำสั่งซื้ออีกครั้ง" }),
      ).toBeNull();
    }
  });

  it("ignores a slower older refresh that resolves after a newer refresh", async () => {
    const older = createDeferred<{
      control: Record<string, unknown>;
      indicators: Array<{
        id: string;
        label: string;
        severity: "ok";
        detail: string;
      }>;
    }>();
    const newer = createDeferred<{
      control: Record<string, unknown>;
      indicators: Array<{
        id: string;
        label: string;
        severity: "ok";
        detail: string;
      }>;
    }>();
    mocks.loadIndicators
      .mockImplementationOnce(() => older.promise)
      .mockImplementationOnce(() => newer.promise);
    mocks.useAuth.mockReturnValue({ user: { uid: "ordinary" } });

    render(<CustomerOrderingOperationsPanel />);
    await waitFor(() => expect(mocks.loadIndicators).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "อัปเดตตัวชี้วัด" }));
    await waitFor(() => expect(mocks.loadIndicators).toHaveBeenCalledTimes(2));

    await act(async () => {
      newer.resolve({
        control: mocks.control,
        indicators: [
          {
            id: "newer",
            label: "Newer indicator",
            severity: "ok",
            detail: "fresh",
          },
        ],
      });
      await Promise.resolve();
    });
    await screen.findByText("Newer indicator");

    await act(async () => {
      older.resolve({
        control: mocks.control,
        indicators: [
          {
            id: "older",
            label: "Older indicator",
            severity: "ok",
            detail: "stale",
          },
        ],
      });
      await Promise.resolve();
    });

    expect(screen.queryByText("Older indicator")).toBeNull();
    expect(screen.getByText("Newer indicator")).toBeTruthy();
  });

  it("ignores a slower older refresh that rejects after a newer refresh", async () => {
    const older = createDeferred<{
      control: Record<string, unknown>;
      indicators: [];
    }>();
    const newer = createDeferred<{
      control: Record<string, unknown>;
      indicators: Array<{
        id: string;
        label: string;
        severity: "ok";
        detail: string;
      }>;
    }>();
    mocks.loadIndicators
      .mockImplementationOnce(() => older.promise)
      .mockImplementationOnce(() => newer.promise);
    mocks.useAuth.mockReturnValue({ user: { uid: "ordinary" } });

    render(<CustomerOrderingOperationsPanel />);
    await waitFor(() => expect(mocks.loadIndicators).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "อัปเดตตัวชี้วัด" }));
    await waitFor(() => expect(mocks.loadIndicators).toHaveBeenCalledTimes(2));

    await act(async () => {
      newer.resolve({
        control: mocks.control,
        indicators: [
          {
            id: "newer",
            label: "Newer indicator",
            severity: "ok",
            detail: "fresh",
          },
        ],
      });
      await Promise.resolve();
    });
    await screen.findByText("Newer indicator");

    await act(async () => {
      older.reject(new Error("stale refresh failed"));
      await Promise.resolve();
    });

    expect(screen.getByText("Newer indicator")).toBeTruthy();
    expect(screen.queryByText("โหลดข้อมูลแบบจำกัดไม่สำเร็จ")).toBeNull();
  });
});
