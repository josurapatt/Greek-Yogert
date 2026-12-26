import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CustomerOrderingOperationsPanel from "./components/CustomerOrderingOperationsPanel";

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
vi.mock("./customerOrderingControl", () => ({
  customerOrderingControlSchemaVersion: 1,
  disabledForReview: () => false,
  changeCustomerOrderingControl: mocks.change,
}));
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
      reason: "",
      message: "",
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
});
