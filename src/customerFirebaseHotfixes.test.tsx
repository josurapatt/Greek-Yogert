import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  onAuthStateChanged: vi.fn(),
  ensureCustomerAnonymousSession: vi.fn(),
  readPublicOptionGroups: vi.fn(),
  subscribePublicOptionGroups: vi.fn(),
  collection: vi.fn(),
  doc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  limit: vi.fn(),
  onSnapshot: vi.fn(),
  orderBy: vi.fn(),
  query: vi.fn(),
  runTransaction: vi.fn(),
  serverTimestamp: vi.fn(),
  writeBatch: vi.fn(),
}));

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: mocks.onAuthStateChanged,
}));

vi.mock("firebase/firestore", () => ({
  collection: mocks.collection,
  doc: mocks.doc,
  getDoc: mocks.getDoc,
  getDocs: mocks.getDocs,
  limit: mocks.limit,
  onSnapshot: mocks.onSnapshot,
  orderBy: mocks.orderBy,
  query: mocks.query,
  runTransaction: mocks.runTransaction,
  serverTimestamp: mocks.serverTimestamp,
  writeBatch: mocks.writeBatch,
}));

vi.mock("./firebase", () => ({
  auth: { currentUser: null },
  authPersistenceReady: Promise.resolve(),
  db: { name: "customer-firestore" },
  firebaseReady: true,
}));

vi.mock("./customerAnonymousAuth", () => ({
  ensureCustomerAnonymousSession: mocks.ensureCustomerAnonymousSession,
}));

vi.mock("./optionCatalogueRepository", () => ({
  readPublicOptionGroups: mocks.readPublicOptionGroups,
  subscribePublicOptionGroups: mocks.subscribePublicOptionGroups,
}));

import { CustomerProvider, useCustomer } from "./customerFirebase";
import { toCustomerPublicProduct } from "./customerOrder";
import { loadCustomerSubmissionEnvelope } from "./customerSubmissionRetry";
import { defaultProducts } from "./data";
import { fallbackOptionGroups } from "./optionCatalogue";
import CustomerOrderPage from "./pages/CustomerOrderPage";
import CustomerStatusPage from "./pages/CustomerStatusPage";
import type {
  CartItem,
  CustomerOrderRequest,
  Product,
  ToppingAvailability,
} from "./types";

const snapshot = (id: string, value: unknown) => ({
  id,
  exists: () => value !== undefined,
  data: () => value,
});

const plain = defaultProducts.find((entry) => entry.id === "plain-greek")!;

function cartItem(
  product: Product,
  selectedOptionIds: string[] = [],
  selectedOptions: string[] = [],
): CartItem {
  return {
    id: "line-0",
    productId: product.id,
    productName: product.name,
    basePrice: product.price,
    selectedOptions,
    selectedOptionIds,
    quantity: 1,
    unitPrice: product.price,
    selectedChannel: "หน้าร้าน",
    priceBreakdown: {
      basePrice: product.price,
      premiumIncludedSurcharge: 0,
      extraToppingCharges: 0,
      unitPrice: product.price,
    },
    lineTotal: product.price,
    toppingPackaging: "included",
    toppingPackagingLabel: "ใส่ท็อปปิ้งเลย",
    packagingSurchargePerUnit: 0,
    packagingSurchargeTotal: 0,
  };
}

let currentCustomer: ReturnType<typeof useCustomer>;
let authUser: { uid: string } | null = { uid: "customer-1" };
let menuProducts: Product[] = defaultProducts;
let availability: ToppingAvailability = {};
let batchSet: ReturnType<typeof vi.fn>;
let batchCommit: ReturnType<typeof vi.fn>;

function Probe() {
  currentCustomer = useCustomer();
  return (
    <div>
      <span data-testid="uid">{currentCustomer.uid ?? "none"}</span>
      <span data-testid="control">{currentCustomer.orderingControl.status}</span>
      <span data-testid="pending">
        {currentCustomer.pendingSubmission?.state ?? "none"}
      </span>
    </div>
  );
}

const menuDocs = () =>
  menuProducts.map((product) =>
    snapshot(product.id, toCustomerPublicProduct(product, fallbackOptionGroups)),
  );

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  authUser = { uid: "customer-1" };
  menuProducts = defaultProducts;
  availability = {};
  mocks.ensureCustomerAnonymousSession.mockResolvedValue({ uid: "anon-1" });
  mocks.readPublicOptionGroups.mockResolvedValue(
    structuredClone(fallbackOptionGroups),
  );
  mocks.subscribePublicOptionGroups.mockReturnValue(vi.fn());
  mocks.collection.mockImplementation(
    (_firestore: unknown, ...segments: string[]) => segments.join("/"),
  );
  mocks.doc.mockImplementation(
    (_firestore: unknown, ...segments: string[]) => segments.join("/"),
  );
  mocks.limit.mockImplementation((value: number) => ({
    type: "limit",
    value,
  }));
  mocks.orderBy.mockImplementation((field: string) => ({
    type: "orderBy",
    field,
  }));
  mocks.query.mockImplementation((...parts: unknown[]) => ({ parts }));
  mocks.serverTimestamp.mockReturnValue({ __serverTimestamp: true });
  mocks.runTransaction.mockImplementation(
    async (_firestore: unknown, task: (transaction: unknown) => unknown) =>
      task({
        get: vi.fn(),
        set: vi.fn(),
        update: vi.fn(),
      }),
  );
  batchSet = vi.fn();
  batchCommit = vi.fn().mockResolvedValue(undefined);
  mocks.writeBatch.mockReturnValue({
    set: batchSet,
    commit: batchCommit,
  });
  mocks.onAuthStateChanged.mockImplementation(
    (
      _auth: unknown,
      listener: (user: { uid: string } | null) => void,
    ) => {
      listener(authUser);
      return vi.fn();
    },
  );
  mocks.getDocs.mockImplementation((source: { parts: unknown[] }) => {
    if (source.parts[0] === "publicMenu")
      return Promise.resolve({ docs: menuDocs() });
    return Promise.resolve({ docs: [] });
  });
  mocks.getDoc.mockImplementation((path: string) => {
    if (path === "publicSettings/toppingAvailability")
      return Promise.resolve(
        snapshot("toppingAvailability", { availability }),
      );
    if (path === "publicSettings/promotions")
      return Promise.resolve(snapshot("promotions", undefined));
    if (path === "publicSettings/packagingPricing")
      return Promise.resolve(snapshot("packagingPricing", undefined));
    if (path.startsWith("customerOrderRequests/"))
      return Promise.resolve(
        snapshot(path.split("/").at(-1) ?? "request", undefined),
      );
    return Promise.resolve(snapshot(path, undefined));
  });
  mocks.onSnapshot.mockImplementation(
    (target: unknown, next?: (value: unknown) => void) => {
      if (typeof target === "string") {
        if (target === "publicSettings/customerOrdering") {
          next?.(
            snapshot("customerOrdering", {
              schemaVersion: 1,
              enabled: true,
              message: "",
              updatedAt: { toMillis: () => 1 },
              changeId: "control-1",
            }),
          );
        } else if (target === "publicSettings/toppingAvailability") {
          next?.(snapshot("toppingAvailability", { availability }));
        } else if (target === "publicSettings/promotions") {
          next?.(snapshot("promotions", undefined));
        } else if (target === "publicSettings/packagingPricing") {
          next?.(snapshot("packagingPricing", undefined));
        }
      } else if (
        target &&
        typeof target === "object" &&
        (target as { parts?: unknown[] }).parts?.[0] === "publicMenu"
      ) {
        next?.({ docs: menuDocs() });
      }
      return vi.fn();
    },
  );
  Object.defineProperty(navigator, "locks", {
    configurable: true,
    value: {
      request: vi.fn(async (_name: string, task: () => Promise<unknown>) =>
        task(),
      ),
    },
  });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, "locks");
});

async function renderProviderProbe() {
  render(
    <CustomerProvider enabled>
      <Probe />
    </CustomerProvider>,
  );
  await waitFor(() =>
    expect(screen.getByTestId("uid").textContent).toBe("customer-1"),
  );
  await waitFor(() =>
    expect(screen.getByTestId("control").textContent).toBe("enabled"),
  );
}

describe("customer submission pre-write failures", () => {
  it("clears a prepared envelope after a sold-out product validation failure and stays usable", async () => {
    await renderProviderProbe();
    menuProducts = defaultProducts.filter(
      (product) => product.id !== "plain-greek",
    );

    await act(async () => {
      await expect(
        currentCustomer.submit([cartItem(plain)], {}),
      ).rejects.toThrow("ไม่พบสินค้านี้ในเมนูปัจจุบัน");
    });

    expect(loadCustomerSubmissionEnvelope("customer-1")).toBeNull();
    expect(currentCustomer.pendingSubmission).toBeNull();
    expect(screen.getByTestId("pending").textContent).toBe("none");

    menuProducts = defaultProducts;
    let request: CustomerOrderRequest | undefined;
    await act(async () => {
      request = await currentCustomer.submit([cartItem(plain)], {});
    });

    expect(request?.id).toBeTruthy();
    expect(currentCustomer.pendingSubmission).toBeNull();
    expect(loadCustomerSubmissionEnvelope("customer-1")?.state).toBe(
      "submitted",
    );
    expect(batchSet).toHaveBeenCalled();
    expect(batchCommit).toHaveBeenCalledOnce();
  });

  it("clears a prepared envelope when a pre-write public catalogue read fails", async () => {
    mocks.readPublicOptionGroups.mockRejectedValueOnce(
      new Error("catalogue unavailable"),
    );
    await renderProviderProbe();

    await act(async () => {
      await expect(
        currentCustomer.submit([cartItem(plain)], {}),
      ).rejects.toThrow("catalogue unavailable");
    });

    expect(loadCustomerSubmissionEnvelope("customer-1")).toBeNull();
    expect(currentCustomer.pendingSubmission).toBeNull();
    expect(screen.getByTestId("pending").textContent).toBe("none");
    expect(batchSet).not.toHaveBeenCalled();
  });

  it("keeps an uncertain envelope when batch.commit fails and the recovery probe misses", async () => {
    batchCommit.mockRejectedValueOnce(new Error("commit failed"));
    await renderProviderProbe();

    await act(async () => {
      await expect(
        currentCustomer.submit([cartItem(plain)], {}),
      ).rejects.toThrow("ยังยืนยันผลการส่งไม่ได้");
    });

    expect(loadCustomerSubmissionEnvelope("customer-1")?.state).toBe(
      "uncertain",
    );
    expect(currentCustomer.pendingSubmission?.state).toBe("uncertain");
    expect(screen.getByTestId("pending").textContent).toBe("uncertain");
    expect(currentCustomer.activeRequestId).toBeNull();
  });
});

describe("customer anonymous auth failure recovery", () => {
  beforeEach(() => {
    authUser = null;
  });

  it("shows the auth error and recovers on retry in CustomerStatusPage", async () => {
    mocks.ensureCustomerAnonymousSession
      .mockRejectedValueOnce(new Error("auth unavailable"))
      .mockResolvedValueOnce({ uid: "anon-recovered" });

    render(
      <CustomerProvider enabled>
        <MemoryRouter initialEntries={["/order/status/request-1"]}>
          <Routes>
            <Route
              path="/order/status/:requestId"
              element={<CustomerStatusPage />}
            />
          </Routes>
        </MemoryRouter>
      </CustomerProvider>,
    );

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(
        "auth unavailable",
      ),
    );
    const retry = screen.getByRole("button", {
      name: "ลองเชื่อมต่ออีกครั้ง",
    });
    fireEvent.click(retry);

    await waitFor(() =>
      expect(mocks.ensureCustomerAnonymousSession).toHaveBeenCalledTimes(2),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "ลองเชื่อมต่ออีกครั้ง" }),
      ).toBeNull(),
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("กำลังอัปเดตสถานะ…")).toBeTruthy();
  });

  it("shows the auth error and recovers on retry in CustomerOrderPage", async () => {
    mocks.ensureCustomerAnonymousSession
      .mockRejectedValueOnce(new Error("auth unavailable"))
      .mockResolvedValueOnce({ uid: "anon-recovered" });

    render(
      <CustomerProvider enabled>
        <MemoryRouter initialEntries={["/order"]}>
          <CustomerOrderPage />
        </MemoryRouter>
      </CustomerProvider>,
    );

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(
        "auth unavailable",
      ),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "ลองเชื่อมต่ออีกครั้ง" }),
    );

    await waitFor(() =>
      expect(mocks.ensureCustomerAnonymousSession).toHaveBeenCalledTimes(2),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "ลองเชื่อมต่ออีกครั้ง" }),
      ).toBeNull(),
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      screen.getByRole("heading", { name: "สั่ง Greek & More" }),
    ).toBeTruthy();
  });

  it("reports a missing request id in CustomerStatusPage", async () => {
    render(
      <CustomerProvider enabled>
        <MemoryRouter initialEntries={["/order/status"]}>
          <Routes>
            <Route path="/order/status" element={<CustomerStatusPage />} />
          </Routes>
        </MemoryRouter>
      </CustomerProvider>,
    );

    await waitFor(() => expect(screen.getByText("ไม่พบคำขอ")).toBeTruthy());
  });
});
