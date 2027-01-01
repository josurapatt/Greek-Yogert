import { describe, expect, it } from "vitest";
import {
  aggregateSalesChannels,
  aggregatePaymentMethodSales,
  bangkokHour,
  buildOrderExportRows,
  completedSalesSummary,
  computeDeliveryPayout,
  computeOrderCashDue,
  filterOrdersByDateRange,
  filterOrdersByExclusions,
  normalizeSalesChannel,
  roundCurrency,
} from "./reporting";
import type { CartItem, OrderChannel, PaymentMethod, ShopOrder } from "./types";

const item = (paymentMethod: CartItem["paymentMethod"] = "สด"): CartItem => ({
  id: crypto.randomUUID(),
  productId: "plain-greek",
  productName: "Plain Greek",
  basePrice: 59,
  selectedOptions: [],
  selectedOptionIds: [],
  quantity: 1,
  unitPrice: 59,
  lineTotal: 59,
  paymentMethod,
});

const order = (
  id: string,
  channel: OrderChannel,
  total: number,
  createdAt = "2026-07-12T01:30:00.000Z",
  status: ShopOrder["status"] = "completed",
): ShopOrder => ({
  id,
  queueNumber: `Q${id}`,
  businessDate: "2026-07-12",
  customerName: "ลูกค้า",
  channel,
  paymentMethod: "สด",
  status,
  items: [item()],
  subtotal: total,
  discount: 0,
  total,
  createdAt,
  updatedAt: createdAt,
});

describe("sales-channel reporting", () => {
  it("groups completed sales amount and order count by channel", () => {
    const report = aggregateSalesChannels([
      order("1", "หน้าร้าน", 100),
      order("2", "หน้าร้าน", 50),
      order("3", "Lineman", 200),
      order("4", "Grab", 300),
      order("5", "Openchat", 400),
      order("6", "Grab", 999, undefined, "cancelled"),
    ]);
    expect(report.channels).toEqual([
      { channel: "หน้าร้าน", sales: 150, orderCount: 2 },
      { channel: "Lineman", sales: 200, orderCount: 1 },
      { channel: "Grab", sales: 300, orderCount: 1 },
      { channel: "Openchat", sales: 400, orderCount: 1 },
    ]);
  });

  it("counts a mixed-payment order once under its sales channel", () => {
    const mixed = {
      ...order("mixed", "หน้าร้าน", 118),
      paymentMethod: "สด" as PaymentMethod,
      paymentMethods: ["สด", "โอน"] as const,
      items: [item("สด"), item("โอน")],
    } as ShopOrder;
    const storefront = aggregateSalesChannels([mixed]).channels[0];
    expect(storefront).toEqual({
      channel: "หน้าร้าน",
      sales: 118,
      orderCount: 1,
    });
  });

  it("normalizes readable legacy channel spellings", () => {
    expect(normalizeSalesChannel("LINE MAN")).toBe("Lineman");
    expect(normalizeSalesChannel("OpenChat")).toBe("Openchat");
    expect(normalizeSalesChannel("storefront")).toBe("หน้าร้าน");
  });

  it("separates missing and unknown legacy channels from known totals", () => {
    const missing = { ...order("missing", "Grab", 75), channel: undefined };
    const unknown = { ...order("unknown", "Grab", 25), channel: "Telephone" };
    const report = aggregateSalesChannels([
      missing as unknown as ShopOrder,
      unknown as unknown as ShopOrder,
    ]);
    expect(report.channels.every((entry) => entry.sales === 0)).toBe(true);
    expect(report.unknown).toEqual({ sales: 100, orderCount: 2 });
  });

  it("applies the supplied filtered order set", () => {
    const all = [
      order("in-range", "Grab", 120),
      order("outside-range", "Grab", 500),
    ];
    const filtered = aggregateSalesChannels(
      all.filter((entry) => entry.id === "in-range"),
    );
    expect(filtered.channels.find((entry) => entry.channel === "Grab")).toEqual(
      { channel: "Grab", sales: 120, orderCount: 1 },
    );
  });
});

describe("payment-method reporting", () => {
  it("aggregates completed single-payment and legacy orders", () => {
    const cash = order("cash", "หน้าร้าน", 100);
    const platform = {
      ...order("platform", "Grab", 200),
      paymentMethod: "Platform" as const,
      items: [{ ...item(), paymentMethod: undefined }],
    };
    const report = aggregatePaymentMethodSales([cash, platform]);
    expect(report.methods).toEqual([
      { paymentMethod: "สด", sales: 100 },
      { paymentMethod: "โอน", sales: 0 },
      { paymentMethod: "โครงการ", sales: 0 },
      { paymentMethod: "Platform", sales: 200 },
    ]);
  });

  it("splits mixed payments by payable line amount without duplication", () => {
    const mixed = {
      ...order("mixed", "หน้าร้าน", 180),
      items: [
        { ...item("สด"), unitPrice: 100, lineTotal: 100 },
        { ...item("โอน"), unitPrice: 80, lineTotal: 80 },
      ],
    };
    const report = aggregatePaymentMethodSales([mixed]);
    expect(
      report.methods.find((entry) => entry.paymentMethod === "สด")?.sales,
    ).toBe(100);
    expect(
      report.methods.find((entry) => entry.paymentMethod === "โอน")?.sales,
    ).toBe(80);
    expect(report.methods.reduce((sum, entry) => sum + entry.sales, 0)).toBe(
      180,
    );
  });

  it("attributes packaging surcharge to its line payment and reconciles discounts", () => {
    const mixed = {
      ...order("packaging", "Lineman", 171),
      items: [
        {
          ...item("สด"),
          unitPrice: 105,
          lineTotal: 105,
          packagingSurchargePerUnit: 5,
          packagingSurchargeTotal: 5,
        },
        { ...item("โอน"), unitPrice: 85, lineTotal: 85 },
      ],
      subtotal: 190,
      discount: 19,
    };
    const report = aggregatePaymentMethodSales([mixed]);
    expect(
      report.methods.find((entry) => entry.paymentMethod === "สด")?.sales,
    ).toBeCloseTo(94.5);
    expect(
      report.methods.find((entry) => entry.paymentMethod === "โอน")?.sales,
    ).toBeCloseTo(76.5);
    expect(
      report.methods.reduce((sum, entry) => sum + entry.sales, 0),
    ).toBeCloseTo(171);
  });

  it("keeps unknown methods separate and uses the supplied filtered set", () => {
    const unknown = {
      ...order("unknown-payment", "หน้าร้าน", 90),
      paymentMethod: "Voucher" as ShopOrder["paymentMethod"],
      items: [{ ...item(), paymentMethod: undefined }],
    };
    const excluded = order("excluded", "หน้าร้าน", 500);
    const report = aggregatePaymentMethodSales(
      [unknown, excluded].filter((entry) => entry.id === "unknown-payment"),
    );
    expect(report.unknown).toBe(90);
    expect(report.methods.every((entry) => entry.sales === 0)).toBe(true);
  });
});

describe("hourly stacked sales aggregation", () => {
  it("uses the local Thailand hour instead of UTC", () => {
    expect(bangkokHour("2026-07-12T01:30:00.000Z")).toBe(8);
    expect(
      aggregateSalesChannels([order("1", "Grab", 100)]).hourly[0].hour,
    ).toBe(8);
  });

  it("builds separate channel segments whose sum equals the hourly total", () => {
    const hour = aggregateSalesChannels([
      order("1", "หน้าร้าน", 400),
      order("2", "Lineman", 300),
      order("3", "Grab", 200),
      order("4", "Openchat", 100),
    ]).hourly[0];
    expect(hour.channels).toEqual({
      หน้าร้าน: 400,
      Lineman: 300,
      Grab: 200,
      Openchat: 100,
    });
    expect(hour.total).toBe(1000);
    expect(
      Object.values(hour.channels).reduce((sum, value) => sum + value, 0),
    ).toBe(hour.total);
  });

  it("sorts multiple local-hour buckets chronologically", () => {
    const report = aggregateSalesChannels([
      order("late", "Grab", 100, "2026-07-12T04:00:00.000Z"),
      order("early", "Grab", 100, "2026-07-12T01:00:00.000Z"),
      order("middle", "Grab", 100, "2026-07-12T02:00:00.000Z"),
    ]);
    expect(report.hourly.map((entry) => entry.hour)).toEqual([8, 9, 11]);
  });

  it("returns a valid empty chart state", () => {
    expect(aggregateSalesChannels([]).hourly).toEqual([]);
  });
});

describe("reporting numeric hardening", () => {
  const withComputedTotal = (overrides: Partial<CartItem> = {}): CartItem => ({
    ...item(),
    ...overrides,
  });

  const makeOrder = (overrides: Partial<ShopOrder> = {}): ShopOrder => ({
    ...order("base", "หน้าร้าน", 100),
    ...overrides,
  });

  it("roundCurrency removes floating-point drift and sanitizes non-finite/negative values", () => {
    expect(roundCurrency(0.1 + 0.2)).toBe(0.3);
    expect(roundCurrency(Number.NaN)).toBe(0);
    expect(roundCurrency(Number.POSITIVE_INFINITY)).toBe(0);
    expect(roundCurrency(Number.NEGATIVE_INFINITY)).toBe(0);
    expect(roundCurrency(-12.345)).toBe(-12.34);
    expect(roundCurrency(-1.239)).toBe(-1.24);
  });

  it("computeDeliveryPayout keeps exact baht precision on fractional sale amounts", () => {
    const lineman = computeDeliveryPayout(199.99, 32.1);
    expect(lineman).toEqual({
      postPromoSales: 199.99,
      gpRatePercent: 32.1,
      gpFee: 64.2,
      vatOnGp: 4.49,
      totalDeduction: 68.69,
      effectiveRatePercent: 34.35,
      netPayout: 131.3,
    });

    const grab = computeDeliveryPayout(333.33, 30);
    expect(grab).toEqual({
      postPromoSales: 333.33,
      gpRatePercent: 30,
      gpFee: 100,
      vatOnGp: 7,
      totalDeduction: 107,
      effectiveRatePercent: 32.1,
      netPayout: 226.33,
    });
  });

  it("computeDeliveryPayout clamps 100% GP and never returns negative netPayout", () => {
    const fullGp = computeDeliveryPayout(100, 100);
    expect(fullGp.gpRatePercent).toBe(100);
    expect(fullGp.gpFee).toBe(100);
    expect(fullGp.vatOnGp).toBe(7);
    expect(fullGp.totalDeduction).toBe(107);
    expect(fullGp.netPayout).toBe(0);

    const overHundred = computeDeliveryPayout(250, 150);
    expect(overHundred.gpRatePercent).toBe(100);
    expect(overHundred.netPayout).toBe(0);
    expect(overHundred.totalDeduction).toBe(267.5);
  });

  it("computeDeliveryPayout sanitizes NaN, Infinity, and negative inputs", () => {
    const cases: Array<[number, number]> = [
      [Number.NaN, Number.NaN],
      [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY],
      [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY],
      [-100, -25],
      [100, Number.POSITIVE_INFINITY],
      [Number.NaN, 30],
    ];
    for (const [sales, rate] of cases) {
      const result = computeDeliveryPayout(sales, rate);
      expect(Object.values(result).every(Number.isFinite)).toBe(true);
      expect(Object.values(result).every((value) => value >= 0)).toBe(true);
    }
  });

  it("completedSalesSummary excludes cancelled/pending and avoids floating-point drift", () => {
    const summary = completedSalesSummary([
      makeOrder({ id: "a", total: 0.1, discount: 0.1, promoDiscountTotal: 0.1 }),
      makeOrder({ id: "b", total: 0.2, discount: 0.2, promoDiscountTotal: 0.2 }),
      makeOrder({ id: "cancelled", total: 500, status: "cancelled" }),
      makeOrder({ id: "pending", total: 900, status: "pending" }),
    ]);
    expect(summary.completed.map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(summary.sales).toBe(0.3);
    expect(summary.manualDiscountTotal).toBe(0.3);
    expect(summary.promoDiscountTotal).toBe(0.3);
    expect(summary.totalDiscount).toBe(0.6);
    expect(summary.cups).toBe(2);
  });

  it("completedSalesSummary guards non-finite and negative totals, discounts, and quantities", () => {
    const summary = completedSalesSummary([
      makeOrder({
        id: "bad-totals",
        total: Number.NaN,
        discount: Number.NEGATIVE_INFINITY,
        promoDiscountTotal: Number.POSITIVE_INFINITY,
        items: [
          withComputedTotal({
            quantity: Number.NaN,
            unitPrice: 50,
            lineTotal: Number.NaN,
            discountAmount: Number.POSITIVE_INFINITY,
          }),
        ],
      }),
      makeOrder({
        id: "negative-and-infinity",
        total: -500,
        discount: Number.NaN,
        promoDiscountTotal: -20,
        items: [
          withComputedTotal({
            quantity: Number.POSITIVE_INFINITY,
            unitPrice: -10,
            lineTotal: Number.NEGATIVE_INFINITY,
            discountAmount: Number.NaN,
          }),
          withComputedTotal({
            quantity: -3,
            unitPrice: Number.POSITIVE_INFINITY,
            lineTotal: -99,
            discountAmount: -5,
          }),
        ],
      }),
    ]);
    expect(summary.sales).toBe(0);
    expect(summary.manualDiscountTotal).toBe(0);
    expect(summary.promoDiscountTotal).toBe(0);
    expect(summary.totalDiscount).toBe(0);
    expect(summary.cups).toBe(0);
    expect(
      Object.values(summary)
        .filter((value): value is number => typeof value === "number")
        .every(Number.isFinite),
    ).toBe(true);
  });

  it("filterOrdersByExclusions counts only completed excluded items and ignores cancelled/pending", () => {
    const orders = [
      makeOrder({
        id: "completed",
        items: [
          withComputedTotal({ productId: "excluded" }),
          withComputedTotal({ productId: "excluded" }),
          withComputedTotal({ productId: "kept" }),
        ],
      }),
      makeOrder({
        id: "cancelled",
        status: "cancelled",
        items: [withComputedTotal({ productId: "excluded", quantity: 9 })],
      }),
      makeOrder({
        id: "pending",
        status: "pending",
        items: [withComputedTotal({ productId: "excluded", quantity: 7 })],
      }),
    ];
    const result = filterOrdersByExclusions(
      orders,
      [],
      ["excluded"],
      {
        excluded: "cat-a",
        kept: "cat-b",
      },
      { completedOnlyCount: true },
    );
    expect(result.excludedCount).toBe(2);
    expect(result.orders).toHaveLength(1);
    expect(result.orders[0].id).toBe("completed");
    expect(result.orders[0].items.map((entry) => entry.productId)).toEqual([
      "kept",
    ]);

    const defaultResult = filterOrdersByExclusions(orders, [], ["excluded"], {
      excluded: "cat-a",
      kept: "cat-b",
    });
    expect(defaultResult.excludedCount).toBe(18);
  });

  it("filterOrdersByExclusions handles non-finite order/item fields safely", () => {
    const result = filterOrdersByExclusions(
      [
        makeOrder({
          id: "mixed",
          total: Number.NaN,
          discount: Number.POSITIVE_INFINITY,
          promoDiscountTotal: Number.NEGATIVE_INFINITY,
          items: [
            withComputedTotal({
              productId: "excluded",
              quantity: Number.NaN,
              unitPrice: Number.POSITIVE_INFINITY,
              lineTotal: Number.NEGATIVE_INFINITY,
              discountAmount: Number.NaN,
            }),
            withComputedTotal({
              productId: "kept",
              quantity: 2,
              unitPrice: 25,
              lineTotal: Number.NaN,
              discountAmount: Number.POSITIVE_INFINITY,
            }),
          ],
        }),
      ],
      ["cat-excluded"],
      [],
      { excluded: "cat-excluded", kept: "cat-kept" },
    );
    expect(result.excludedCount).toBe(0);
    expect(result.orders).toHaveLength(1);
    const recomputed = result.orders[0];
    expect(recomputed.subtotal).toBe(50);
    expect(recomputed.total).toBeGreaterThanOrEqual(0);
    expect(
      [
        recomputed.subtotal,
        recomputed.discount,
        recomputed.promoDiscountTotal,
        recomputed.total,
      ].every(Number.isFinite),
    ).toBe(true);
  });

  it("filterOrdersByDateRange ignores malformed businessDate and includes exact inclusive bounds", () => {
    const todayStr = "2026-07-12";
    const orders = [
      makeOrder({ id: "start-week", businessDate: "2026-07-06" }),
      makeOrder({ id: "month-start", businessDate: "2026-07-01" }),
      makeOrder({ id: "year-start", businessDate: "2026-01-01" }),
      makeOrder({ id: "before-year", businessDate: "2025-12-31" }),
      makeOrder({ id: "today", businessDate: "2026-07-12" }),
      makeOrder({ id: "tomorrow", businessDate: "2026-07-13" }),
      makeOrder({ id: "empty", businessDate: "" }),
      makeOrder({ id: "garbage", businessDate: "not-a-date" }),
      makeOrder({ id: "slash", businessDate: "2026/07/12" }),
      makeOrder({ id: "undefined-date", businessDate: undefined }),
    ];
    const ids = (range: Parameters<typeof filterOrdersByDateRange>[1]) =>
      filterOrdersByDateRange(orders, range, todayStr).map((entry) => entry.id);

    expect(ids("today")).toEqual(["today"]);
    expect(ids("week")).toEqual(["start-week", "today"]);
    expect(ids("month")).toEqual(["start-week", "month-start", "today"]);
    expect(ids("year")).toEqual([
      "start-week",
      "month-start",
      "year-start",
      "today",
    ]);
    expect(ids("all")).toEqual(orders.map((entry) => entry.id));
  });

  it("aggregatePaymentMethodSales guards NaN/Infinity/zero-gross mixed payments without NaN", () => {
    const report = aggregatePaymentMethodSales([
      makeOrder({ id: "nan-total", total: Number.NaN }),
      makeOrder({ id: "inf-total", total: Number.POSITIVE_INFINITY }),
      makeOrder({ id: "negative-total", total: -50 }),
      makeOrder({
        id: "zero-gross-mixed",
        total: 100,
        items: [
          withComputedTotal({
            paymentMethod: "สด",
            quantity: Number.NaN,
            unitPrice: Number.POSITIVE_INFINITY,
            lineTotal: Number.NaN,
          }),
          withComputedTotal({
            paymentMethod: "โอน",
            quantity: -2,
            unitPrice: Number.NEGATIVE_INFINITY,
            lineTotal: -10,
          }),
        ],
      }),
      makeOrder({
        id: "mixed-rounding",
        total: 100,
        items: [
          withComputedTotal({
            paymentMethod: "สด",
            unitPrice: 100,
            lineTotal: 100,
          }),
          withComputedTotal({
            paymentMethod: "โอน",
            unitPrice: 100,
            lineTotal: 100,
          }),
        ],
      }),
    ]);
    expect(report.methods.every((entry) => Number.isFinite(entry.sales))).toBe(
      true,
    );
    expect(report.methods.every((entry) => entry.sales >= 0)).toBe(true);
    expect(Number.isFinite(report.unknown)).toBe(true);
    expect(report.unknown).toBeGreaterThanOrEqual(0);
    expect(report.methods.find((entry) => entry.paymentMethod === "สด")?.sales).toBe(
      50,
    );
    expect(report.methods.find((entry) => entry.paymentMethod === "โอน")?.sales).toBe(
      50,
    );
  });

  it("aggregateSalesChannels guards NaN/Infinity/negative totals and invalid timestamps", () => {
    const report = aggregateSalesChannels([
      makeOrder({ id: "nan", channel: "Grab", total: Number.NaN }),
      makeOrder({
        id: "inf",
        channel: "Lineman",
        total: Number.POSITIVE_INFINITY,
        createdAt: "bad-date",
      }),
      makeOrder({
        id: "negative",
        channel: "Openchat",
        total: -40,
        createdAt: "",
      }),
      makeOrder({ id: "valid", channel: "หน้าร้าน", total: 0.1 }),
      makeOrder({ id: "valid-2", channel: "หน้าร้าน", total: 0.2 }),
    ]);
    expect(report.channels.every((entry) => Number.isFinite(entry.sales))).toBe(
      true,
    );
    expect(report.channels.every((entry) => entry.sales >= 0)).toBe(true);
    expect(Number.isFinite(report.unknown.sales)).toBe(true);
    expect(
      report.hourly.every(
        (entry) =>
          Number.isFinite(entry.total) &&
          Object.values(entry.channels).every(Number.isFinite),
      ),
    ).toBe(true);
    expect(
      report.channels.find((entry) => entry.channel === "หน้าร้าน")?.sales,
    ).toBe(0.3);
  });

  it("computeOrderCashDue guards NaN/Infinity/zero-gross and rounds mixed cash portions", () => {
    expect(
      computeOrderCashDue(makeOrder({ total: Number.NaN, paymentMethod: "สด" })),
    ).toBe(0);
    expect(
      computeOrderCashDue(
        makeOrder({ total: Number.POSITIVE_INFINITY, paymentMethod: "สด" }),
      ),
    ).toBe(0);
    expect(computeOrderCashDue(makeOrder({ total: -20, paymentMethod: "สด" }))).toBe(
      0,
    );
    expect(
      computeOrderCashDue(
        makeOrder({
          total: 100,
          items: [
            withComputedTotal({
              paymentMethod: "สด",
              quantity: Number.NaN,
              lineTotal: Number.NaN,
            }),
            withComputedTotal({
              paymentMethod: "โอน",
              quantity: -1,
              lineTotal: Number.POSITIVE_INFINITY,
            }),
          ],
        }),
      ),
    ).toBe(0);
    expect(
      computeOrderCashDue(
        makeOrder({
          total: Number.POSITIVE_INFINITY,
          items: [
            withComputedTotal({ paymentMethod: "สด", lineTotal: 100 }),
            withComputedTotal({ paymentMethod: "โอน", lineTotal: 100 }),
          ],
        }),
      ),
    ).toBe(0);
    expect(
      computeOrderCashDue(
        makeOrder({
          total: 101,
          items: [
            withComputedTotal({ paymentMethod: "สด", lineTotal: 100 }),
            withComputedTotal({ paymentMethod: "โอน", lineTotal: 100 }),
          ],
        }),
      ),
    ).toBe(51);
  });

  it("buildOrderExportRows guards non-finite item/order numeric values and skips pending", () => {
    const rows = buildOrderExportRows([
      makeOrder({ id: "pending", status: "pending", total: 999 }),
      makeOrder({
        id: "malformed",
        discount: Number.POSITIVE_INFINITY,
        total: Number.NaN,
        promoDiscountTotal: Number.NEGATIVE_INFINITY,
        items: [
          withComputedTotal({
            quantity: Number.NaN,
            unitPrice: Number.POSITIVE_INFINITY,
            lineTotal: Number.NEGATIVE_INFINITY,
            originalUnitPrice: Number.NaN,
            discountAmount: Number.NaN,
            packagingSurchargePerUnit: Number.NEGATIVE_INFINITY,
            packagingSurchargeTotal: Number.POSITIVE_INFINITY,
          }),
          withComputedTotal({
            quantity: -2,
            unitPrice: -50,
            lineTotal: -100,
            discountAmount: -5,
          }),
        ],
      }),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row["เลขออเดอร์"] === "malformed")).toBe(true);
    const guardedColumns = [
      "จำนวน",
      "ราคาหลัก",
      "ค่าพรีเมียม",
      "ค่าเพิ่มพิเศษ",
      "ค่าบรรจุภัณฑ์ต่อถ้วย",
      "ค่าบรรจุภัณฑ์รวม",
      "ราคาปกติต่อชิ้น",
      "ส่วนลดโปรโมชั่นต่อชิ้น",
      "ราคาต่อชิ้น",
      "ยอดรวมรายการ",
      "ส่วนลดโปรโมชั่นทั้งออเดอร์",
      "ส่วนลดทั้งออเดอร์",
      "ยอดสุทธิทั้งออเดอร์",
    ] as const;
    for (const row of rows) {
      for (const column of guardedColumns) {
        expect(Number.isFinite(row[column] as number)).toBe(true);
        expect(row[column] as number).toBeGreaterThanOrEqual(0);
      }
    }
    expect(rows[0]["จำนวน"]).toBe(0);
    expect(rows[0]["ค่าบรรจุภัณฑ์ต่อถ้วย"]).toBe(0);
    expect(rows[0]["ค่าบรรจุภัณฑ์รวม"]).toBe(0);
    expect(rows[0]["ยอดรวมรายการ"]).toBe(0);
    expect(rows[0]["ส่วนลดทั้งออเดอร์"]).toBe(0);
    expect(rows[0]["ยอดสุทธิทั้งออเดอร์"]).toBe(0);

    const negativePromoRows = buildOrderExportRows([
      makeOrder({
        id: "neg-promo",
        promoDiscountTotal: -25,
        items: [
          withComputedTotal({
            basePrice: Number.NaN,
            priceBreakdown: {
              basePrice: Number.NaN,
              premiumIncludedSurcharge: Number.NEGATIVE_INFINITY,
              extraToppingCharges: -10,
              unitPrice: 50,
            },
          }),
        ],
      }),
    ]);
    expect(negativePromoRows[0]["ส่วนลดโปรโมชั่นทั้งออเดอร์"]).toBe(0);
    expect(negativePromoRows[0]["ราคาหลัก"]).toBe(0);
    expect(negativePromoRows[0]["ค่าพรีเมียม"]).toBe(0);
    expect(negativePromoRows[0]["ค่าเพิ่มพิเศษ"]).toBe(0);
  });
});
