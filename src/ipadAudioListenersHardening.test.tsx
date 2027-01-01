import { act, cleanup, render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { defaultProducts } from "./data";
import { waitingForShop } from "./customerOrder";
import { fallbackOptionGroups } from "./optionCatalogue";
import {
  serializePrivateOptionChoice,
  serializePrivateOptionGroup,
} from "./optionCataloguePersistence";
import { CATALOGUE_WRITE_TIMEOUT_MS } from "./utils/asyncQueue";
import type { CustomerOrderRequest, ShopOrder } from "./types";

const storeHarness = vi.hoisted(() => ({
  layoutAuth: null as unknown,
  layoutData: null as unknown,
}));

const posPrefsMock = vi.hoisted(() => ({
  playNotificationBeep: vi.fn(() => true),
  loadSoundEnabled: vi.fn(() => true),
}));

const staffFirestoreMock = vi.hoisted(() => ({
  getOrderById: vi.fn(async () => null),
  subscribePendingOrders: vi.fn(),
  subscribePendingCustomerRequests: vi.fn(),
}));

const productImagesMock = vi.hoisted(() => ({
  subscribeProductImages: vi.fn(),
}));

const fsState = vi.hoisted(() => {
  const snap = (id: string, value: unknown) => ({
    id,
    exists: () => value !== undefined,
    data: () => value,
  });
  return {
    snap,
    snapshotListeners: [] as Array<{
      path: string;
      next: (snapshot: unknown) => void;
      error?: (error: Error) => void;
    }>,
    txSets: [] as Array<{ path: string; data: unknown }>,
    pauseTransactionGets: false,
    pendingTransactionGets: [] as Array<{
      ref: { path: string; id: string };
      resolve: (snapshot: unknown) => void;
      reject: (error: unknown) => void;
    }>,
    transactionGetCalls: 0,
    setDocCalls: 0,
  };
});

const firestoreMock = vi.hoisted(() => ({
  collection: vi.fn((_db: unknown, ...segments: string[]) => ({
    kind: "collection",
    path: segments.join("/"),
  })),
  doc: vi.fn((_db: unknown, ...segments: string[]) => ({
    kind: "doc",
    path: segments.join("/"),
    id: segments.at(-1) ?? "",
  })),
  query: vi.fn((source: { path: string }, ...constraints: unknown[]) => ({
    kind: "query",
    path: source.path,
    constraints,
  })),
  limit: vi.fn((value: number) => ({ kind: "limit", value })),
  orderBy: vi.fn((field: string, direction?: string) => ({
    kind: "orderBy",
    field,
    direction,
  })),
  where: vi.fn((field: string, op: string, value: unknown) => ({
    kind: "where",
    field,
    op,
    value,
  })),
  startAfter: vi.fn((cursor: unknown) => ({ kind: "startAfter", cursor })),
  deleteField: vi.fn(() => "__DELETE__"),
  getDoc: vi.fn(async (ref: { path: string; id: string }) => {
    if (ref.path === "users/staff-1") {
      return fsState.snap("staff-1", { role: "staff", active: true });
    }
    if (ref.path === "settings/toppingAvailability") {
      return fsState.snap("toppingAvailability", { availability: {} });
    }
    return fsState.snap(ref.id, undefined);
  }),
  getDocs: vi.fn(async () => ({ docs: [], size: 0 })),
  onSnapshot: vi.fn(
    (
      source: { path: string },
      next: (snapshot: unknown) => void,
      error?: (cause: Error) => void,
    ) => {
      fsState.snapshotListeners.push({ path: source.path, next, error });
      return vi.fn();
    },
  ),
  runTransaction: vi.fn(
    async (_db: unknown, updateFn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        get: vi.fn((ref: { path: string; id: string }) => {
          fsState.transactionGetCalls += 1;
          if (fsState.pauseTransactionGets) {
            return new Promise((resolve, reject) => {
              fsState.pendingTransactionGets.push({ ref, resolve, reject });
            });
          }
          if (ref.path === "settings/toppingAvailability") {
            return Promise.resolve(
              fsState.snap("toppingAvailability", { availability: {} }),
            );
          }
          if (ref.path === "settings/promotions") {
            return Promise.resolve(fsState.snap("promotions", undefined));
          }
          if (ref.path === "settings/packagingPricing") {
            return Promise.resolve(fsState.snap("packagingPricing", undefined));
          }
          return Promise.resolve(fsState.snap(ref.id, undefined));
        }),
        set: vi.fn((ref: { path: string }, data: unknown) => {
          fsState.txSets.push({ path: ref.path, data });
        }),
        update: vi.fn(),
        delete: vi.fn(),
      };
      return updateFn(tx);
    },
  ),
  writeBatch: vi.fn(() => ({
    set: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    commit: vi.fn(async () => undefined),
  })),
  setDoc: vi.fn(async () => {
    fsState.setDocCalls += 1;
  }),
  updateDoc: vi.fn(async () => undefined),
}));

vi.mock("@runtime-config", () => ({
  runtimeConfig: {
    environment: "local",
    customerQrEnabled: true,
    isCustomerQrUat: false,
    isReleaseRehearsal: false,
  },
}));

vi.mock("firebase/firestore", () => firestoreMock);

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: vi.fn(
    (_auth: unknown, callback: (user: unknown) => void) => {
      callback({
        uid: "staff-1",
        email: "staff@example.com",
        isAnonymous: false,
      });
      return vi.fn();
    },
  ),
  signInWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("./firebase", () => ({
  auth: { name: "mock-auth" },
  db: { name: "mock-db" },
  firebaseReady: true,
}));

vi.mock("./store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./store")>();
  return {
    ...actual,
    useAuth: () =>
      (storeHarness.layoutAuth ?? actual.useAuth()) as ReturnType<
        typeof actual.useAuth
      >,
    useData: () =>
      (storeHarness.layoutData ?? actual.useData()) as ReturnType<
        typeof actual.useData
      >,
  };
});

vi.mock("./staffFirestore", () => staffFirestoreMock);

vi.mock("./productImages", () => productImagesMock);

vi.mock("./utils/posPreferences", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("./utils/posPreferences")>();
  return {
    ...actual,
    playNotificationBeep: posPrefsMock.playNotificationBeep,
    loadSoundEnabled: posPrefsMock.loadSoundEnabled,
  };
});

import Layout from "./components/Layout";
import { AuthProvider, DataProvider, useData } from "./store";

interface CapturedListeners {
  ordersOnRows?: (rows: ShopOrder[], incomplete: boolean) => void;
  ordersOnError?: (error: Error) => void;
  requestsOnRows?: (
    rows: CustomerOrderRequest[],
    incomplete: boolean,
  ) => void;
  requestsOnError?: (error: Error) => void;
  productImagesOnError?: (error: Error) => void;
}

let api: ReturnType<typeof useData>;
const captured: CapturedListeners = {};

function DataHarness() {
  api = useData();
  return null;
}

function renderWithDataProvider(ui: ReactElement) {
  return render(
    <AuthProvider>
      <DataProvider>{ui}</DataProvider>
    </AuthProvider>,
  );
}

function makeRequest(
  overrides: Partial<CustomerOrderRequest> = {},
): CustomerOrderRequest {
  const now = new Date().toISOString();
  return {
    id: "req-1",
    ownerUid: "owner-1",
    status: waitingForShop,
    channel: "หน้าร้าน",
    items: [],
    subtotal: 0,
    total: 0,
    itemCount: 0,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function listenersFor(path: string) {
  const matches = fsState.snapshotListeners.filter(
    (listener) => listener.path === path,
  );
  expect(matches.length).toBeGreaterThan(0);
  return matches;
}

function emitSnapshot(path: string, snapshot: unknown) {
  listenersFor(path).forEach((listener) => listener.next(snapshot));
}

function emitSnapshotError(path: string, error: Error) {
  listenersFor(path).forEach((listener) => listener.error?.(error));
}

async function renderLoadedDataHarness() {
  renderWithDataProvider(<DataHarness />);
  await waitFor(() => {
    expect(staffFirestoreMock.subscribePendingOrders).toHaveBeenCalledTimes(1);
    expect(
      fsState.snapshotListeners.some(
        (listener) => listener.path === "products",
      ),
    ).toBe(true);
    expect(
      fsState.snapshotListeners.some(
        (listener) => listener.path === "settings/toppingAvailability",
      ),
    ).toBe(true);
  });
  await act(async () => {
    emitSnapshot("products", {
      docs: defaultProducts.slice(0, 2).map((product) => ({
        id: product.id,
        data: () => product,
      })),
      size: 2,
    });
    emitSnapshot(
      "settings/toppingAvailability",
      fsState.snap("toppingAvailability", { availability: { banana: false } }),
    );
  });
  await waitFor(() => {
    expect(api.loading).toBe(false);
    expect(api.products.length).toBeGreaterThan(0);
    expect(api.toppingAvailability).toEqual({ banana: false });
  });
  await act(async () => {
    await Promise.resolve();
  });
}

async function flushMicrotasks(rounds = 5) {
  for (let index = 0; index < rounds; index += 1) {
    await Promise.resolve();
  }
}

describe("Layout notification beep freshness uses submittedAt", () => {
  beforeEach(() => {
    storeHarness.layoutAuth = {
      logout: vi.fn(async () => undefined),
      isDemo: false,
    };
    storeHarness.layoutData = {
      orders: [],
      customerRequests: [],
      syncError: "",
      isSaving: false,
      loading: false,
    };
  });

  it("beeps for a fresh submittedAt even when createdAt is skewed in the past", async () => {
    const { rerender } = render(
      <MemoryRouter>
        <Layout>
          <div>content</div>
        </Layout>
      </MemoryRouter>,
    );
    expect(posPrefsMock.playNotificationBeep).not.toHaveBeenCalled();

    storeHarness.layoutData = {
      orders: [],
      customerRequests: [
        makeRequest({
          id: "req-fresh",
          createdAt: new Date(Date.now() - 60 * 60_000).toISOString(),
          submittedAt: { toMillis: () => Date.now() },
        }),
      ],
      syncError: "",
      isSaving: false,
      loading: false,
    };
    rerender(
      <MemoryRouter>
        <Layout>
          <div>content</div>
        </Layout>
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(posPrefsMock.playNotificationBeep).toHaveBeenCalledTimes(1),
    );
  });

  it("does not beep for a stale submittedAt even when createdAt looks fresh", async () => {
    const { rerender } = render(
      <MemoryRouter>
        <Layout>
          <div>content</div>
        </Layout>
      </MemoryRouter>,
    );
    expect(posPrefsMock.playNotificationBeep).not.toHaveBeenCalled();

    storeHarness.layoutData = {
      orders: [],
      customerRequests: [
        makeRequest({
          id: "req-stale",
          createdAt: new Date().toISOString(),
          submittedAt: { toMillis: () => Date.now() - 60 * 60_000 },
        }),
      ],
      syncError: "",
      isSaving: false,
      loading: false,
    };
    rerender(
      <MemoryRouter>
        <Layout>
          <div>content</div>
        </Layout>
      </MemoryRouter>,
    );

    await act(async () => {
      await flushMicrotasks();
    });
    expect(posPrefsMock.playNotificationBeep).not.toHaveBeenCalled();
  });
});

describe("DataProvider listener errors and option catalogue subscription", () => {
  beforeEach(() => {
    storeHarness.layoutAuth = null;
    storeHarness.layoutData = null;
    fsState.snapshotListeners = [];
    fsState.txSets = [];
    fsState.pauseTransactionGets = false;
    fsState.pendingTransactionGets = [];
    fsState.transactionGetCalls = 0;
    fsState.setDocCalls = 0;
    for (const key of Object.keys(captured) as Array<keyof CapturedListeners>) {
      captured[key] = undefined;
    }
    staffFirestoreMock.subscribePendingOrders.mockImplementation(
      (
        _db: unknown,
        onRows: (rows: ShopOrder[], incomplete: boolean) => void,
        onError: (error: Error) => void,
      ) => {
        captured.ordersOnRows = onRows;
        captured.ordersOnError = onError;
        return vi.fn();
      },
    );
    staffFirestoreMock.subscribePendingCustomerRequests.mockImplementation(
      (
        _db: unknown,
        onRows: (rows: CustomerOrderRequest[], incomplete: boolean) => void,
        onError: (error: Error) => void,
      ) => {
        captured.requestsOnRows = onRows;
        captured.requestsOnError = onError;
        return vi.fn();
      },
    );
    productImagesMock.subscribeProductImages.mockImplementation(
      (_db: unknown, onError: (error: Error) => void) => {
        captured.productImagesOnError = onError;
        return vi.fn();
      },
    );
  });

  it("captures listener errors for orders, customer requests, and product images without a healthy availability snapshot clearing them", async () => {
    renderWithDataProvider(<DataHarness />);
    await waitFor(() => {
      expect(
        staffFirestoreMock.subscribePendingOrders,
      ).toHaveBeenCalledTimes(1);
      expect(
        staffFirestoreMock.subscribePendingCustomerRequests,
      ).toHaveBeenCalledTimes(1);
      expect(
        productImagesMock.subscribeProductImages,
      ).toHaveBeenCalledTimes(1);
      expect(captured.ordersOnError).toBeTypeOf("function");
      expect(captured.requestsOnError).toBeTypeOf("function");
      expect(captured.productImagesOnError).toBeTypeOf("function");
      expect(
        fsState.snapshotListeners.some(
          (listener) => listener.path === "products",
        ),
      ).toBe(true);
      expect(
        fsState.snapshotListeners.some(
          (listener) => listener.path === "settings/toppingAvailability",
        ),
      ).toBe(true);
    });

    await act(async () => {
      emitSnapshotError("products", new Error("products listener failed"));
    });
    expect(api.syncError).toContain("รายการสินค้า");

    await act(async () => {
      captured.ordersOnError?.(new Error("orders listener failed"));
      captured.requestsOnError?.(new Error("requests listener failed"));
    });
    expect(api.syncError).toContain("รายการสินค้า");

    await act(async () => {
      emitSnapshot(
        "settings/toppingAvailability",
        fsState.snap("toppingAvailability", { availability: { banana: false } }),
      );
    });
    expect(api.syncError).toContain("รายการสินค้า");
    expect(api.toppingAvailability).toEqual({ banana: false });

    await act(async () => {
      emitSnapshot("products", {
        docs: defaultProducts.slice(0, 2).map((product) => ({
          id: product.id,
          data: () => product,
        })),
        size: 2,
      });
    });
    expect(api.syncError).toContain("คิวออเดอร์");

    await act(async () => {
      emitSnapshot(
        "settings/toppingAvailability",
        fsState.snap("toppingAvailability", { availability: { banana: true } }),
      );
    });
    expect(api.syncError).toContain("คิวออเดอร์");

    await act(async () => {
      captured.ordersOnRows?.([], false);
    });
    expect(api.syncError).toContain("คำขอ QR");

    await act(async () => {
      captured.requestsOnRows?.([], false);
    });
    expect(api.syncError).toBe("");

    await act(async () => {
      captured.productImagesOnError?.(new Error("images listener failed"));
    });
    expect(api.syncError).toContain("รูปสินค้า");
  });

  it("keeps an option group overflow error when a healthy sibling option group emits", async () => {
    const [groupA, groupB] = fallbackOptionGroups;
    renderWithDataProvider(<DataHarness />);
    await waitFor(() => {
      expect(
        fsState.snapshotListeners.some(
          (listener) => listener.path === "optionGroups",
        ),
      ).toBe(true);
    });

    await act(async () => {
      emitSnapshot("optionGroups", {
        docs: [groupA, groupB].map((group) => ({
          id: group.id,
          data: () => serializePrivateOptionGroup(group),
        })),
        size: 2,
      });
    });
    await waitFor(() => {
      expect(
        fsState.snapshotListeners.some(
          (listener) =>
            listener.path === `optionGroups/${groupA.id}/choices`,
        ),
      ).toBe(true);
      expect(
        fsState.snapshotListeners.some(
          (listener) =>
            listener.path === `optionGroups/${groupB.id}/choices`,
        ),
      ).toBe(true);
    });

    const choicesSnapshot = (group: typeof groupA) => ({
      docs: group.choices.map((choice) => ({
        id: choice.id,
        data: () => serializePrivateOptionChoice(choice),
      })),
      size: group.choices.length,
    });

    await act(async () => {
      emitSnapshot(
        `optionGroups/${groupA.id}/choices`,
        choicesSnapshot(groupA),
      );
      emitSnapshot(
        `optionGroups/${groupB.id}/choices`,
        choicesSnapshot(groupB),
      );
    });
    expect(api.catalogueError).toBe("");
    const validGroups = api.optionGroups;
    expect(
      validGroups.find((group) => group.id === groupA.id)?.choices.length,
    ).toBe(groupA.choices.length);

    await act(async () => {
      emitSnapshot(`optionGroups/${groupA.id}/choices`, {
        docs: Array.from({ length: 51 }, (_, index) => ({
          id: `overflow-${index}`,
          data: () => ({}),
        })),
        size: 51,
      });
    });
    expect(api.catalogueError).toContain(
      "exceeds the maximum of 50 choices",
    );
    expect(api.optionGroups).toBe(validGroups);

    await act(async () => {
      emitSnapshot(
        `optionGroups/${groupB.id}/choices`,
        choicesSnapshot(groupB),
      );
      await flushMicrotasks();
    });
    expect(api.catalogueError).toContain(
      "exceeds the maximum of 50 choices",
    );
    expect(api.optionGroups).toBe(validGroups);
  });
});

describe("DataProvider timed-out catalogue writes", () => {
  beforeEach(() => {
    storeHarness.layoutAuth = null;
    storeHarness.layoutData = null;
    fsState.snapshotListeners = [];
    fsState.txSets = [];
    fsState.pauseTransactionGets = false;
    fsState.pendingTransactionGets = [];
    fsState.transactionGetCalls = 0;
    fsState.setDocCalls = 0;
    staffFirestoreMock.subscribePendingOrders.mockImplementation(() => vi.fn());
    staffFirestoreMock.subscribePendingCustomerRequests.mockImplementation(
      () => vi.fn(),
    );
    productImagesMock.subscribeProductImages.mockImplementation(() => vi.fn());
  });

  it("rejects saveProduct with deadline-exceeded and does not write or mutate local products after timeout", async () => {
    await renderLoadedDataHarness();
    const originalProducts = api.products;
    const originalProduct = originalProducts[0];
    const editedProduct = {
      ...originalProduct,
      name: "SHOULD NOT BE APPLIED",
    };

    vi.useFakeTimers();
    try {
      fsState.pauseTransactionGets = true;
      let savePromise!: Promise<void>;
      act(() => {
        savePromise = api.saveProduct(editedProduct);
      });
      await act(async () => {
        await flushMicrotasks();
      });
      expect(fsState.transactionGetCalls).toBeGreaterThan(0);

      const rejection = savePromise.then(
        () => {
          throw new Error("saveProduct should have timed out");
        },
        (error: unknown) => error,
      );
      act(() => {
        vi.advanceTimersByTime(CATALOGUE_WRITE_TIMEOUT_MS);
      });
      const timeoutError = await rejection;
      expect(timeoutError).toMatchObject({ code: "deadline-exceeded" });
      expect(fsState.txSets).toHaveLength(0);

      await act(async () => {
        fsState.pendingTransactionGets.forEach(({ ref, resolve }) => {
          resolve(fsState.snap(ref.id, undefined));
        });
        await flushMicrotasks();
      });
      expect(fsState.txSets).toHaveLength(0);
      expect(api.products).toBe(originalProducts);
      expect(
        api.products.find((product) => product.id === originalProduct.id)
          ?.name,
      ).toBe(originalProduct.name);
    } finally {
      fsState.pauseTransactionGets = false;
      vi.useRealTimers();
    }
  });

  it("rejects setToppingAvailability with deadline-exceeded and does not write or mutate local availability after timeout", async () => {
    await renderLoadedDataHarness();
    const originalAvailability = api.toppingAvailability;

    vi.useFakeTimers();
    try {
      fsState.pauseTransactionGets = true;
      let availabilityPromise!: Promise<void>;
      act(() => {
        availabilityPromise = api.setToppingAvailability("mango", true);
      });
      await act(async () => {
        await flushMicrotasks();
      });
      expect(fsState.transactionGetCalls).toBeGreaterThan(0);

      const rejection = availabilityPromise.then(
        () => {
          throw new Error("setToppingAvailability should have timed out");
        },
        (error: unknown) => error,
      );
      act(() => {
        vi.advanceTimersByTime(CATALOGUE_WRITE_TIMEOUT_MS);
      });
      const timeoutError = await rejection;
      expect(timeoutError).toMatchObject({ code: "deadline-exceeded" });
      expect(fsState.txSets).toHaveLength(0);

      await act(async () => {
        fsState.pendingTransactionGets.forEach(({ ref, resolve }) => {
          resolve(fsState.snap(ref.id, undefined));
        });
        await flushMicrotasks();
      });
      expect(fsState.txSets).toHaveLength(0);
      expect(api.toppingAvailability).toBe(originalAvailability);
      expect(api.toppingAvailability).not.toHaveProperty("mango");
    } finally {
      fsState.pauseTransactionGets = false;
      vi.useRealTimers();
    }
  });
});

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
