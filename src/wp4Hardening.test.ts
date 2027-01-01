import { beforeEach, describe, expect, it, vi } from "vitest";

const firestoreMocks = vi.hoisted(() => ({
  collection: vi.fn(),
  doc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  limit: vi.fn(),
  orderBy: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
}));

vi.mock("firebase/firestore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("firebase/firestore")>()),
  ...firestoreMocks,
}));
import { createCustomerRequest } from "./customerOrder";
import {
  hydrateCustomerRequestDocuments,
  splitCustomerRequestForWrite,
  type PersistedCustomerRequestV2,
} from "./customerRequestChunks";
import {
  assertCustomerRequestPolicy,
  customerRequestLimits,
  productSelectedOptionLimits,
} from "./customerRequestPolicy";
import {
  disabledForReview,
  parsePublicCustomerOrderingControl,
} from "./customerOrderingControl";
import {
  assertCustomerProfileSubmissionAvailable,
  assertCustomerSubmissionCooldown,
  clearCustomerSubmissionEnvelope,
  loadCustomerActiveRequestId,
  loadCustomerProfileActiveRequest,
  loadCustomerSubmissionEnvelope,
  markCustomerSubmissionUncertain,
  markCustomerSubmissionSubmitted,
  prepareCustomerSubmissionEnvelope,
  recordCustomerSubmissionAccepted,
  withCustomerSubmissionLock,
} from "./customerSubmissionRetry";
import { defaultProducts } from "./data";
import {
  evaluateOperationalIndicators,
  loadOperationalIndicators,
} from "./operationalMonitoring";
import { buildPublicProjection } from "./publicProjection";
import type { CartItem, CustomerOrderRequest } from "./types";

const product = defaultProducts.find((entry) => entry.id === "plain-greek")!;

function item(id: string, quantity = 1): CartItem {
  return {
    id,
    productId: product.id,
    productName: product.name,
    basePrice: product.price,
    selectedOptions: [],
    selectedOptionIds: [],
    quantity,
    unitPrice: product.price,
    selectedChannel: "หน้าร้าน",
    priceBreakdown: {
      basePrice: product.price,
      premiumIncludedSurcharge: 0,
      extraToppingCharges: 0,
      unitPrice: product.price,
    },
    lineTotal: product.price * quantity,
    toppingPackaging: "included",
    toppingPackagingLabel: "ใส่ท็อปปิ้งเลย",
    packagingSurchargePerUnit: 0,
    packagingSurchargeTotal: 0,
  };
}

function request(items = [item("line-0")]) {
  return createCustomerRequest(
    "request-wp4",
    "anonymous-owner",
    items,
    defaultProducts,
    {},
  );
}

describe("WP4 balanced request policy and normalized representation", () => {
  it("uses exactly 15 atomic writes at the approved 12-line boundary", () => {
    const value = request(
      Array.from(
        { length: customerRequestLimits.maxProductLines },
        (_, index) => item(`line-${index}`),
      ),
    );
    const parts = splitCustomerRequestForWrite(value);
    expect(parts.itemDocuments.map((entry) => entry.id)).toEqual([
      "00",
      "01",
      "02",
      "03",
      "04",
      "05",
      "06",
      "07",
      "08",
      "09",
      "10",
      "11",
    ]);
    expect(parts.groups.map((entry) => entry.value.lineCount)).toEqual([6, 6]);
    expect(1 + parts.itemDocuments.length + parts.groups.length).toBe(15);
    expect(parts.parent).not.toHaveProperty("items");
  });

  it("hydrates in deterministic order and rejects missing or mismatched child metadata", () => {
    const value = request([item("first"), item("second", 2)]);
    const parts = splitCustomerRequestForWrite(value);
    const parent = {
      ...parts.parent,
      submittedAt: { toMillis: () => Date.now() },
    } as PersistedCustomerRequestV2;
    const reversed = [...parts.itemDocuments].reverse();
    expect(
      hydrateCustomerRequestDocuments(parent, reversed).items.map(
        (entry) => entry.id,
      ),
    ).toEqual(["first", "second"]);
    expect(() =>
      hydrateCustomerRequestDocuments(parent, reversed.slice(1)),
    ).toThrow();
    expect(() =>
      hydrateCustomerRequestDocuments(parent, [
        {
          ...parts.itemDocuments[0],
          value: { ...parts.itemDocuments[0].value, ownerUid: "other" },
        },
        parts.itemDocuments[1],
      ]),
    ).toThrow("ไม่ตรงกับคำขอ");
  });

  it("rejects unknown fields and over-limit values without correction", () => {
    const value = request();
    expect(() =>
      assertCustomerRequestPolicy(
        { ...value, unsupported: true } as CustomerOrderRequest,
        defaultProducts,
      ),
    ).toThrow();
    const excessive = structuredClone(value);
    excessive.items[0].quantity = 11;
    excessive.items[0].lineTotal = excessive.items[0].unitPrice * 11;
    excessive.itemCount = 11;
    excessive.subtotal = excessive.items[0].lineTotal;
    excessive.total = excessive.subtotal;
    expect(() =>
      assertCustomerRequestPolicy(excessive, defaultProducts),
    ).toThrow("1-10");
  });

  it("keeps legacy parent-embedded pending requests valid and unchanged", () => {
    const value = request();
    const { schemaVersion: _schema, retryId: _retry, ...legacy } = value;
    expect(() =>
      assertCustomerRequestPolicy(legacy, defaultProducts, {
        allowLegacyPending: true,
      }),
    ).not.toThrow();
    expect(legacy.items).toEqual(value.items);
  });

  it("projects the stricter product-specific maximum with hard caps", () => {
    const toppingProduct = {
      ...defaultProducts.find((entry) => entry.optionMode === "toppings")!,
      maxSelectedOptions: 4,
    };
    expect(productSelectedOptionLimits(toppingProduct)).toEqual({
      minimum: toppingProduct.includedToppings,
      maximum: 4,
    });
    const projection = buildPublicProjection([toppingProduct], {});
    expect(projection.menu[toppingProduct.id].maxSelectedOptions).toBe(4);
    expect(
      projection.requestPolicy.productLimits[toppingProduct.id].maximum,
    ).toBe(4);
    expect(() =>
      productSelectedOptionLimits({
        ...toppingProduct,
        maxSelectedOptions: 11,
      }),
    ).toThrow();
  });
});

describe("WP4 stable retry envelope", () => {
  beforeEach(() => localStorage.clear());

  it("reuses one stable request ID across uncertainty and retry", () => {
    const first = prepareCustomerSubmissionEnvelope("owner", [item("line")], {
      customerName: "ทดสอบ",
    });
    markCustomerSubmissionUncertain(first);
    const second = prepareCustomerSubmissionEnvelope("owner", [item("line")], {
      customerName: "ทดสอบ",
    });
    expect(second.retryId).toBe(first.retryId);
    expect(loadCustomerSubmissionEnvelope("owner")?.state).toBe("uncertain");
    clearCustomerSubmissionEnvelope("owner");
    expect(loadCustomerSubmissionEnvelope("owner")).toBeNull();
  });

  it("enforces the five-second client cooldown without changing values", () => {
    recordCustomerSubmissionAccepted("owner", 10_000);
    expect(() => assertCustomerSubmissionCooldown("owner", 14_999)).toThrow(
      "5 วินาที",
    );
    expect(() =>
      assertCustomerSubmissionCooldown("owner", 15_000),
    ).not.toThrow();
  });

  it("keeps one active request after cooldown expiry and across a corrupted envelope", () => {
    const first = prepareCustomerSubmissionEnvelope("owner", [item("first")], {
      customerName: "คำขอแรก",
    });
    const secondTab = prepareCustomerSubmissionEnvelope(
      "owner",
      [item("different")],
      { customerName: "คำขอใหม่" },
    );
    expect(secondTab.retryId).toBe(first.retryId);
    markCustomerSubmissionSubmitted(first);
    recordCustomerSubmissionAccepted("owner", 10_000);
    expect(() =>
      assertCustomerSubmissionCooldown("owner", 15_000),
    ).not.toThrow();
    expect(loadCustomerActiveRequestId("owner")).toBe(first.retryId);

    const envelopeStorageKey = Object.keys(localStorage).find((key) =>
      key.startsWith("greek-more-customer-submit-v2:"),
    )!;
    localStorage.setItem(envelopeStorageKey, "{corrupted");
    expect(loadCustomerSubmissionEnvelope("owner")).toBeNull();
    expect(loadCustomerActiveRequestId("owner")).toBe(first.retryId);
    expect(loadCustomerActiveRequestId("different-owner")).toBeNull();

    clearCustomerSubmissionEnvelope("owner", "different-terminal-request");
    expect(loadCustomerActiveRequestId("owner")).toBe(first.retryId);
    clearCustomerSubmissionEnvelope("owner", first.retryId);
    expect(loadCustomerActiveRequestId("owner")).toBeNull();
  });

  it("fails closed when the browser-profile identity changes", () => {
    const first = prepareCustomerSubmissionEnvelope(
      "owner",
      [item("first")],
      {},
    );
    markCustomerSubmissionSubmitted(first);

    expect(loadCustomerProfileActiveRequest("different-owner")).toEqual({
      status: "blocked",
      requestId: first.retryId,
    });
    expect(() =>
      assertCustomerProfileSubmissionAvailable("different-owner"),
    ).toThrow("ไม่สร้างคำขอใหม่");
    clearCustomerSubmissionEnvelope("different-owner");
    expect(loadCustomerActiveRequestId("owner")).toBe(first.retryId);
  });

  it("does not emit recursive storage events for an unchanged active pointer", () => {
    const first = prepareCustomerSubmissionEnvelope(
      "owner",
      [item("first")],
      {},
    );
    markCustomerSubmissionSubmitted(first);
    const storageEvent = vi.fn();
    window.addEventListener(
      "greek-more-customer-submission-storage",
      storageEvent,
    );

    expect(loadCustomerActiveRequestId("owner")).toBe(first.retryId);
    expect(storageEvent).not.toHaveBeenCalled();

    window.removeEventListener(
      "greek-more-customer-submission-storage",
      storageEvent,
    );
  });

  it("queues browser-profile submissions behind one shared lock", async () => {
    const requestLock = vi.fn(
      async (_name: string, callback: () => Promise<unknown>) => callback(),
    );
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: { request: requestLock },
    });
    await expect(
      withCustomerSubmissionLock("owner", async () => "completed"),
    ).resolves.toBe("completed");
    expect(requestLock.mock.calls[0][0]).toBe(
      "greek-more-customer-submit:profile-v1",
    );
    expect(requestLock.mock.calls[0]).toHaveLength(2);
    Reflect.deleteProperty(navigator, "locks");
  });
});

describe("WP4 operational controls and balanced indicators", () => {
  const now = Date.parse("2026-07-15T00:00:00.000Z");
  const at = (millis: number) => ({ toMillis: () => millis });
  const pending = (count: number, oldestMinutes = 0) =>
    Array.from({ length: count }, (_, index) => ({
      ...request(),
      id: `request-${index}`,
      ownerUid: `owner-${index}`,
      submittedAt: at(now - (index === 0 ? oldestMinutes : 0) * 60_000),
    }));
  const evaluate = (
    overrides: Partial<
      Parameters<typeof evaluateOperationalIndicators>[0]
    > = {},
  ) =>
    evaluateOperationalIndicators({
      now,
      pending: [],
      latestRequests: [],
      confirmationAttempts: [],
      decisions: [],
      controlHealthy: true,
      projectionHealthy: true,
      disabledSince: null,
      ...overrides,
    });
  const severity = (rows: ReturnType<typeof evaluate>, id: string) =>
    rows.find((entry) => entry.id === id)?.severity;

  it("applies the exact backlog, age, owner, and burst thresholds", () => {
    expect(
      severity(evaluate({ pending: pending(10) }), "pending-backlog"),
    ).toBe("warning");
    expect(
      severity(evaluate({ pending: pending(20) }), "pending-backlog"),
    ).toBe("critical");
    expect(
      severity(evaluate({ pending: pending(1, 16) }), "oldest-pending"),
    ).toBe("warning");
    expect(
      severity(evaluate({ pending: pending(1, 31) }), "oldest-pending"),
    ).toBe("critical");
    const recent = pending(40).map((entry) => ({ ...entry, ownerUid: "same" }));
    expect(
      severity(
        evaluate({ latestRequests: recent.slice(0, 3) }),
        "repeated-owner",
      ),
    ).toBe("warning");
    expect(
      severity(
        evaluate({ latestRequests: recent.slice(0, 5) }),
        "repeated-owner",
      ),
    ).toBe("critical");
    expect(
      severity(
        evaluate({ latestRequests: recent.slice(0, 20) }),
        "intake-burst",
      ),
    ).toBe("warning");
    expect(severity(evaluate({ latestRequests: recent }), "intake-burst")).toBe(
      "critical",
    );
  });

  it("applies mismatch, rejection, integrity, and extended-disable thresholds", () => {
    const attempts = Array.from({ length: 20 }, (_, index) => ({
      eventType: "confirmation_attempt",
      outcome: index < 4 ? "trusted_mismatch" : "confirmed",
      occurredAt: at(now),
    }));
    const decisions = Array.from({ length: 20 }, (_, index) => ({
      eventType: "request_decision",
      outcome: index < 10 ? "rejected" : "confirmed",
      occurredAt: at(now),
    }));
    const rows = evaluate({
      confirmationAttempts: attempts,
      decisions,
      controlHealthy: false,
      projectionHealthy: false,
      disabledSince: now - 31 * 60_000,
    });
    expect(severity(rows, "confirmation-mismatch")).toBe("warning");
    expect(severity(rows, "rejection-rate")).toBe("critical");
    expect(severity(rows, "control-health")).toBe("critical");
    expect(severity(rows, "projection-health")).toBe("critical");
    expect(severity(rows, "extended-disable")).toBe("reminder");
  });

  it("counts confirmation confirms alongside request decisions for the latest 20", () => {
    const confirmationAttempts = Array.from({ length: 20 }, (_, index) => ({
      eventType: "confirmation_attempt",
      outcome: index < 2 ? "trusted_mismatch" : "confirmed",
      occurredAt: at(now),
    }));
    const decisions = Array.from({ length: 2 }, () => ({
      eventType: "request_decision",
      outcome: "rejected",
      occurredAt: at(now),
    }));
    const rows = evaluate({ confirmationAttempts, decisions });
    const rejection = rows.find((entry) => entry.id === "rejection-rate");
    expect(rejection?.severity).toBe("ok");
    expect(rejection?.detail).toContain("10%");
    expect(rejection?.severity).not.toBe("critical");
  });

  it("keeps rejection rate ok when the latest 20 decisions are confirmations", () => {
    const decisions = Array.from({ length: 20 }, (_, index) => ({
      eventType: "request_decision",
      outcome: "rejected",
      occurredAt: at(now - 120_000 + index),
    }));
    const confirmationAttempts = Array.from({ length: 20 }, (_, index) => ({
      eventType: "confirmation_attempt",
      outcome: "confirmed",
      occurredAt: at(now - index),
    }));
    const rows = evaluate({ decisions, confirmationAttempts });
    const rejection = rows.find((entry) => entry.id === "rejection-rate");
    expect(rejection?.severity).toBe("ok");
    expect(rejection?.detail).toContain("0%");
  });

  it("marks a 50% rejection rate among 20 rejected and confirmed decisions as critical", () => {
    const decisions = Array.from({ length: 10 }, () => ({
      eventType: "request_decision",
      outcome: "rejected",
      occurredAt: at(now),
    }));
    const confirmationAttempts = Array.from({ length: 10 }, () => ({
      eventType: "confirmation_attempt",
      outcome: "confirmed",
      occurredAt: at(now),
    }));
    const rows = evaluate({ decisions, confirmationAttempts });
    const rejection = rows.find((entry) => entry.id === "rejection-rate");
    expect(rejection?.severity).toBe("critical");
    expect(rejection?.detail).toContain("50%");
  });

  it("deduplicates a confirmed_request present in both decisions and confirmation attempts", () => {
    const confirmedDecisions = Array.from({ length: 10 }, (_, index) => ({
      eventType: "request_decision",
      outcome: "confirmed",
      requestId: `request-${index}`,
      occurredAt: at(now),
    }));
    const decisions = [
      ...Array.from({ length: 10 }, () => ({
        eventType: "request_decision",
        outcome: "rejected",
        occurredAt: at(now - 1),
      })),
      ...confirmedDecisions,
    ];
    const confirmationAttempts = confirmedDecisions.map((event) => ({
      eventType: "confirmation_attempt",
      outcome: "confirmed",
      requestId: event.requestId,
      occurredAt: event.occurredAt,
    }));
    const rows = evaluate({ decisions, confirmationAttempts });
    const rejection = rows.find((entry) => entry.id === "rejection-rate");
    expect(rejection?.severity).toBe("critical");
    expect(rejection?.detail).toContain("50% ของ 20");
  });

  it("queries publicOptionGroups with the public read limit", async () => {
    firestoreMocks.collection.mockImplementation(
      (_firestore: unknown, ...segments: string[]) => segments.join("/"),
    );
    firestoreMocks.doc.mockImplementation(
      (_firestore: unknown, ...segments: string[]) => segments.join("/"),
    );
    firestoreMocks.limit.mockImplementation((value: number) => ({
      type: "limit",
      value,
    }));
    firestoreMocks.orderBy.mockImplementation((field: string) => ({
      type: "orderBy",
      field,
    }));
    firestoreMocks.query.mockImplementation((...parts: unknown[]) => ({ parts }));
    firestoreMocks.where.mockImplementation(
      (field: string, operation: string, value: unknown) => ({
        type: "where",
        field,
        operation,
        value,
      }),
    );
    firestoreMocks.getDocs.mockResolvedValue({ docs: [] });
    firestoreMocks.getDoc.mockResolvedValue({
      exists: () => false,
      data: () => undefined,
    });

    await loadOperationalIndicators({} as never, {
      pending: [],
      products: [],
      availability: {},
      now,
    });

    const publicOptionGroupsQuery = (
      firestoreMocks.getDocs.mock.calls as Array<[{ parts: unknown[] }]>
    )
      .map(([value]) => value)
      .find((value) => value?.parts?.[0] === "publicOptionGroups");
    expect(publicOptionGroupsQuery).toBeDefined();
    expect(publicOptionGroupsQuery?.parts).toContainEqual({
      type: "limit",
      value: 20,
    });
  });

  it("fails closed on malformed public controls and recognizes extended disablement", () => {
    expect(parsePublicCustomerOrderingControl(null).enabled).toBe(false);
    expect(
      parsePublicCustomerOrderingControl({ schemaVersion: 1, enabled: true })
        .status,
    ).toBe("invalid");
    expect(
      parsePublicCustomerOrderingControl({
        schemaVersion: 1,
        enabled: true,
        message: "",
        updatedAt: at(now),
        changeId: "change",
      }).enabled,
    ).toBe(true);
    expect(
      disabledForReview(
        {
          schemaVersion: 1,
          enabled: false,
          message: "",
          reason: "review",
          updatedAt: at(now - 31 * 60_000),
          updatedBy: "staff",
          changeId: "change",
          disabledAt: at(now - 31 * 60_000),
        },
        now,
      ),
    ).toBe(true);
  });
});

describe("WP4 operational indicator promotions and packaging parity", () => {
  const joinedPath = (_firestore: unknown, ...segments: string[]) =>
    segments.join("/");

  function setupFirestoreMocks(options: {
    expected: ReturnType<typeof buildPublicProjection>;
    publicPromotions?: unknown;
    publicPackagingPricing?: unknown;
  }) {
    const { expected, publicPromotions, publicPackagingPricing } = options;
    firestoreMocks.collection.mockImplementation(joinedPath);
    firestoreMocks.doc.mockImplementation(joinedPath);
    firestoreMocks.limit.mockImplementation((value: number) => ({
      type: "limit",
      value,
    }));
    firestoreMocks.orderBy.mockImplementation((field: string) => ({
      type: "orderBy",
      field,
    }));
    firestoreMocks.query.mockImplementation((...parts: unknown[]) => ({
      parts,
    }));
    firestoreMocks.where.mockImplementation(
      (field: string, operation: string, value: unknown) => ({
        type: "where",
        field,
        operation,
        value,
      }),
    );
    firestoreMocks.getDocs.mockImplementation(
      (target: { parts?: unknown[] } | undefined) => {
        if (target?.parts?.[0] === "publicOptionGroups") {
          return Promise.resolve({
            docs: Object.entries(expected.optionGroups).map(([id, data]) => ({
              id,
              data: () => data,
            })),
          });
        }
        return Promise.resolve({ docs: [] });
      },
    );
    firestoreMocks.getDoc.mockImplementation((path: string) => {
      switch (path) {
        case "publicProjectionControl/current":
          return Promise.resolve({
            exists: () => true,
            data: () => expected.control,
          });
        case "publicSettings/customerRequestPolicy":
          return Promise.resolve({
            exists: () => true,
            data: () => expected.requestPolicy,
          });
        case "publicSettings/toppingAvailability":
          return Promise.resolve({
            exists: () => true,
            data: () => ({ availability: expected.availability }),
          });
        case "publicSettings/promotions":
          return Promise.resolve(
            publicPromotions === undefined
              ? { exists: () => false, data: () => undefined }
              : { exists: () => true, data: () => publicPromotions },
          );
        case "publicSettings/packagingPricing":
          return Promise.resolve(
            publicPackagingPricing === undefined
              ? { exists: () => false, data: () => undefined }
              : { exists: () => true, data: () => publicPackagingPricing },
          );
        default:
          return Promise.resolve({
            exists: () => false,
            data: () => undefined,
          });
      }
    });
  }

  const projectionSeverity = (
    indicators: Awaited<ReturnType<typeof loadOperationalIndicators>>["indicators"],
  ) => indicators.find((entry) => entry.id === "projection-health")?.severity;

  const activePromotions = {
    storePromotion: {
      enabled: true,
      applyToToppings: false,
      schedule: { mode: "manual" as const },
      channels: {
        walkInQr: { enabled: true, type: "percent" as const, value: 10 },
        lineman: { enabled: false, type: "percent" as const, value: 10 },
        grab: { enabled: false, type: "percent" as const, value: 10 },
      },
    },
    choicePromotions: {},
  };

  const nonZeroPackagingPricing = { walkInQr: 5, lineman: 5, grab: 5 };

  const stalePromotionsDoc = {
    schemaVersion: 1,
    storePromotion: {
      enabled: true,
      type: "percent",
      value: 10,
      scheduleMode: "manual",
      applyToToppings: false,
    },
    productOverrides: {},
    choiceOverrides: {},
  };

  const stalePackagingPricingDoc = { schemaVersion: 1, walkInQr: 5 };

  it("keeps projection-health ok when default promotions and packaging docs are absent", async () => {
    const expected = buildPublicProjection([], {});
    setupFirestoreMocks({ expected });

    const result = await loadOperationalIndicators({} as never, {
      pending: [],
      products: [],
      availability: {},
    });

    expect(projectionSeverity(result.indicators)).toBe("ok");
  });

  it("marks projection-health critical when non-default promotions or packaging pricing is expected but missing publicly", async () => {
    const promotionsExpected = buildPublicProjection(
      [],
      {},
      undefined,
      activePromotions,
    );
    setupFirestoreMocks({ expected: promotionsExpected });
    const promotionsResult = await loadOperationalIndicators({} as never, {
      pending: [],
      products: [],
      availability: {},
      promotions: activePromotions,
    });
    expect(projectionSeverity(promotionsResult.indicators)).toBe("critical");

    const packagingExpected = buildPublicProjection(
      [],
      {},
      undefined,
      undefined,
      nonZeroPackagingPricing,
    );
    setupFirestoreMocks({ expected: packagingExpected });
    const packagingResult = await loadOperationalIndicators({} as never, {
      pending: [],
      products: [],
      availability: {},
      packagingPricing: nonZeroPackagingPricing,
    });
    expect(projectionSeverity(packagingResult.indicators)).toBe("critical");
  });

  it("marks projection-health critical when default promotions or packaging pricing is expected but a stale doc exists", async () => {
    const expected = buildPublicProjection([], {});

    setupFirestoreMocks({
      expected,
      publicPromotions: stalePromotionsDoc,
    });
    const promotionsResult = await loadOperationalIndicators({} as never, {
      pending: [],
      products: [],
      availability: {},
    });
    expect(projectionSeverity(promotionsResult.indicators)).toBe("critical");

    setupFirestoreMocks({
      expected,
      publicPackagingPricing: stalePackagingPricingDoc,
    });
    const packagingResult = await loadOperationalIndicators({} as never, {
      pending: [],
      products: [],
      availability: {},
    });
    expect(projectionSeverity(packagingResult.indicators)).toBe("critical");
  });
});
