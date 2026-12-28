import { beforeEach, describe, expect, it, vi } from "vitest";

const firestoreMocks = vi.hoisted(() => ({
  subscriptions: [] as Array<{
    next: (snapshot: unknown) => void;
    error: (cause: Error) => void;
    unsubscribe: ReturnType<typeof vi.fn>;
  }>,
  collection: vi.fn((_firestore: unknown, ...segments: string[]) => ({
    path: segments.join("/"),
  })),
  doc: vi.fn((_firestore: unknown, ...segments: string[]) =>
    segments.join("/"),
  ),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  limit: vi.fn((value: number) => ({ kind: "limit", value })),
  onSnapshot: vi.fn(
    (
      _query: unknown,
      next: (snapshot: unknown) => void,
      error: (cause: Error) => void,
    ) => {
      const unsubscribe = vi.fn();
      firestoreMocks.subscriptions.push({ next, error, unsubscribe });
      return unsubscribe;
    },
  ),
  orderBy: vi.fn((field: string, direction?: string) => ({
    kind: "orderBy",
    field,
    direction,
  })),
  query: vi.fn((source: unknown, ...constraints: unknown[]) => ({
    source,
    constraints,
  })),
  startAfter: vi.fn((cursor: unknown) => ({ kind: "startAfter", cursor })),
  where: vi.fn((field: string, operator: string, value: unknown) => ({
    kind: "where",
    field,
    operator,
    value,
  })),
}));

vi.mock("firebase/firestore", () => firestoreMocks);

import { subscribePendingCustomerRequests } from "./staffFirestore";
import { waitingForShop } from "./customerOrder";
import type { CustomerOrderRequest } from "./types";

const firestore = {} as never;
const itemDocuments = new Map<string, unknown>();

const item = (id: string) => ({
  id: `line-${id}`,
  productId: "apple-ohlala",
  productName: "Apple Ohlala",
  basePrice: 69,
  selectedOptions: [],
  selectedOptionIds: [],
  quantity: 1,
  unitPrice: 69,
  lineTotal: 69,
});

const parentV2 = (id: string, extra: Record<string, unknown> = {}) => ({
  schemaVersion: 2,
  id,
  retryId: id,
  ownerUid: "owner",
  status: waitingForShop,
  channel: "หน้าร้าน",
  subtotal: 69,
  total: 69,
  itemCount: 1,
  lineCount: 1,
  itemIds: ["00"],
  itemGroupIds: ["0"],
  createdAt: "2026-07-16T00:00:00.000Z",
  updatedAt: "2026-07-16T00:00:00.000Z",
  submittedAt: "2026-07-16T00:00:00.000Z",
  ...extra,
});

const legacyRequest = (id: string): CustomerOrderRequest => ({
  schemaVersion: 2,
  id,
  ownerUid: "owner",
  status: waitingForShop,
  channel: "หน้าร้าน",
  items: [item(id)],
  subtotal: 69,
  total: 69,
  itemCount: 1,
  createdAt: "2026-07-16T00:00:00.000Z",
  updatedAt: "2026-07-16T00:00:00.000Z",
});

const document = (id: string, value: unknown) => ({
  id,
  data: () => value,
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("pending customer request subscriptions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    firestoreMocks.subscriptions.length = 0;
    itemDocuments.clear();
    firestoreMocks.getDoc.mockImplementation(async (path: string) => {
      const value = itemDocuments.get(path);
      return {
        id: path.split("/").at(-1),
        exists: () => value !== undefined,
        data: () => value,
      };
    });
  });

  it("filters V2 parents out of the legacy stream and caches/prunes hydrated items", async () => {
    itemDocuments.set(
      "customerOrderRequests/req-1/items/00",
      {
        schemaVersion: 2,
        requestId: "req-1",
        ownerUid: "owner",
        itemIndex: 0,
        item: item("req-1"),
        quantity: 1,
        lineTotal: 69,
      },
    );
    const onRows = vi.fn();
    const onError = vi.fn();
    const stop = subscribePendingCustomerRequests(firestore, onRows, onError);
    const [v2Subscription, legacySubscription] = firestoreMocks.subscriptions;

    v2Subscription.next({
      docs: [document("req-1", parentV2("req-1"))],
      size: 1,
    });
    await flush();
    expect(firestoreMocks.getDoc).toHaveBeenCalledTimes(1);
    expect(onRows).toHaveBeenLastCalledWith(
      [expect.objectContaining({ id: "req-1", items: [item("req-1")] })],
      false,
    );

    legacySubscription.next({
      docs: [
        document("req-1", parentV2("req-1")),
        document("legacy-1", legacyRequest("legacy-1")),
      ],
      size: 2,
    });
    await flush();
    expect(firestoreMocks.getDoc).toHaveBeenCalledTimes(1);
    expect(onRows.mock.calls.at(-1)?.[0].map((row: { id: string }) => row.id)).toEqual([
      "req-1",
      "legacy-1",
    ]);

    v2Subscription.next({
      docs: [document("req-1", parentV2("req-1", { customerName: "Updated" }))],
      size: 1,
    });
    await flush();
    expect(firestoreMocks.getDoc).toHaveBeenCalledTimes(1);
    expect(onRows.mock.calls.at(-1)?.[0]).toEqual([
      expect.objectContaining({ id: "req-1", customerName: "Updated" }),
      expect.objectContaining({ id: "legacy-1" }),
    ]);

    v2Subscription.next({ docs: [], size: 0 });
    await flush();
    v2Subscription.next({
      docs: [document("req-1", parentV2("req-1"))],
      size: 1,
    });
    await flush();
    expect(firestoreMocks.getDoc).toHaveBeenCalledTimes(2);
    expect(onError).not.toHaveBeenCalled();
    stop();
  });

  it("keeps fulfilled rows when one pending request fails hydration", async () => {
    itemDocuments.set("customerOrderRequests/good/items/00", {
      schemaVersion: 2,
      requestId: "good",
      ownerUid: "owner",
      itemIndex: 0,
      item: item("good"),
      quantity: 1,
      lineTotal: 69,
    });
    const onRows = vi.fn();
    const onError = vi.fn();
    subscribePendingCustomerRequests(firestore, onRows, onError);
    const [v2Subscription] = firestoreMocks.subscriptions;

    v2Subscription.next({
      docs: [
        document("good", parentV2("good")),
        document("bad", parentV2("bad")),
      ],
      size: 2,
    });
    await flush();

    expect(onError).toHaveBeenCalledOnce();
    expect(onRows).toHaveBeenCalledWith(
      [expect.objectContaining({ id: "good" })],
      false,
    );
  });
});
