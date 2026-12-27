import { toppings } from "./data";
import {
  customerOptionLabels,
  customerStorefrontChannel,
  toCustomerRequestItem,
} from "./customerOrder";
import {
  normalizeToppingPackaging,
  orderTotals,
  packagingSurchargePerUnit,
  prepareOrderItems,
} from "./lib";
import { assertCustomerRequestPolicy } from "./customerRequestPolicy";
import { selectedOptionLabels } from "./optionCatalogue";
import type {
  CartItem,
  CustomerOrderRequest,
  OptionGroup,
  Product,
  PromotionsSettings,
  SeparatedPackagingPricing,
  ToppingAvailability,
} from "./types";

export const trustedCustomerMismatchPrefix = "คำขอไม่ตรงกับเมนูปัจจุบัน";

function mismatch(reason: string): never {
  throw new Error(`${trustedCustomerMismatchPrefix}: ${reason}`);
}

function sameValue(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function canonicalOptionLabels(
  product: Product,
  ids: string[],
  optionGroups?: OptionGroup[],
): string[] {
  if (optionGroups) {
    try {
      return selectedOptionLabels(product, ids, optionGroups);
    } catch {
      mismatch("พบรหัสตัวเลือกที่ไม่รู้จักหรือไม่รองรับสำหรับสินค้า");
    }
  }
  if (product.optionMode === "toppings") {
    ids.forEach((id) => {
      const topping = toppings.find((entry) => entry.id === id);
      if (!topping) mismatch("พบรหัสท็อปปิ้งที่ไม่รู้จัก");
      if (!product.availableToppingIds.includes(id))
        mismatch("ท็อปปิ้งนี้ไม่รองรับสำหรับสินค้า");
    });
    return customerOptionLabels(product, ids);
  }
  if (product.optionMode === "granola") {
    ids.forEach((id) => {
      if (!product.granolaOptions.includes(id))
        mismatch("ตัวเลือกกราโนล่าไม่อยู่ในเมนูปัจจุบัน");
    });
    return customerOptionLabels(product, ids);
  }
  if (ids.length) mismatch("สินค้านี้ไม่มีตัวเลือกเพิ่มเติม");
  return [];
}

function assertSnapshotMatches(submitted: CartItem, canonical: CartItem): void {
  const exactFields: Array<keyof CartItem> = [
    "productId",
    "productName",
    "basePrice",
    "selectedOptions",
    "selectedOptionIds",
    "quantity",
    "selectedChannel",
    "priceBreakdown",
    "unitPrice",
    "lineTotal",
    "toppingPackaging",
    "toppingPackagingLabel",
    "packagingSurchargePerUnit",
    "packagingSurchargeTotal",
    "originalUnitPrice",
    "discountAmount",
    "finalUnitPrice",
    "appliedPromotion",
  ];
  const different = exactFields.find(
    (field) => !sameValue(submitted[field], canonical[field]),
  );
  if (different)
    mismatch(`ข้อมูลรายการ ${different} ไม่ตรงกับข้อมูลที่เชื่อถือได้`);
}

export interface TrustedCustomerConfirmation {
  items: CartItem[];
  subtotal: number;
  total: number;
  itemCount: number;
}

/**
 * Rebuilds a pending Customer request exclusively from current private
 * configuration. The request snapshot is accepted only when it exactly equals
 * the trusted reconstruction; callers must run this inside their transaction.
 */
export function rebuildTrustedCustomerConfirmation(
  request: CustomerOrderRequest,
  privateProducts: Product[],
  availability: ToppingAvailability,
  privateOptionGroups?: OptionGroup[],
  promotions?: PromotionsSettings,
  now?: Date | string | number,
  packagingPricing?: SeparatedPackagingPricing,
): TrustedCustomerConfirmation {
  try {
    assertCustomerRequestPolicy(request, privateProducts, {
      allowLegacyPending: true,
      requireSubmittedAt:
        request.schemaVersion === 2 && Object.hasOwn(request, "submittedAt"),
      optionGroups: privateOptionGroups,
    });
  } catch (cause) {
    mismatch(cause instanceof Error ? cause.message : "รูปแบบคำขอไม่ถูกต้อง");
  }
  if (request.channel !== customerStorefrontChannel)
    mismatch("ช่องทางการสั่งซื้อไม่ใช่หน้าร้าน");
  if (!Array.isArray(request.items) || !request.items.length)
    mismatch("ไม่มีรายการสินค้า");

  const products = new Map(
    privateProducts.map((product) => [product.id, product]),
  );
  const ids = new Set<string>();
  const items = request.items.map((submitted) => {
    if (!submitted.id || ids.has(submitted.id))
      mismatch("รหัสรายการไม่ถูกต้อง");
    ids.add(submitted.id);
    if (!submitted.productId) mismatch("รหัสสินค้าไม่ถูกต้อง");
    if (!Number.isInteger(submitted.quantity) || submitted.quantity <= 0)
      mismatch("จำนวนสินค้าต้องเป็นจำนวนเต็มบวก");
    if (!Array.isArray(submitted.selectedOptionIds))
      mismatch("รูปแบบตัวเลือกสินค้าไม่ถูกต้อง");

    const product = products.get(submitted.productId);
    if (!product) mismatch("ไม่พบสินค้าในเมนูปัจจุบัน");
    if (!product.active) mismatch("สินค้านี้ปิดการขายแล้ว");
    const selectedOptions = canonicalOptionLabels(
      product,
      submitted.selectedOptionIds,
      privateOptionGroups,
    );
    let canonicalFull: CartItem;
    try {
      [canonicalFull] = prepareOrderItems(
        [
          {
            id: submitted.id,
            productId: product.id,
            productName: product.name,
            basePrice: product.price,
            selectedOptions,
            selectedOptionIds: submitted.selectedOptionIds,
            quantity: submitted.quantity,
            unitPrice: 0,
            selectedChannel: customerStorefrontChannel,
            toppingPackaging: submitted.toppingPackaging,
          },
        ],
        [product],
        customerStorefrontChannel,
        toppings,
        availability,
        privateOptionGroups,
        "customerQr",
        promotions,
        now,
        packagingPricing,
      );
    } catch (cause) {
      mismatch(
        cause instanceof Error ? cause.message : "ตัวเลือกสินค้าไม่ถูกต้อง",
      );
    }
    const canonical = toCustomerRequestItem(canonicalFull);
    const expectedSurcharge = packagingSurchargePerUnit(
      customerStorefrontChannel,
      normalizeToppingPackaging(submitted.toppingPackaging),
      packagingPricing,
    );
    if (canonical.packagingSurchargePerUnit !== expectedSurcharge)
      mismatch("ค่าบริการแยกท็อปปิ้งไม่ตรงกับเมนูปัจจุบัน");
    assertSnapshotMatches(submitted, canonical);
    return canonicalFull;
  });

  const totals = orderTotals(items);
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  if (request.subtotal !== totals.subtotal)
    mismatch("ยอดรวมก่อนส่วนลดไม่ตรงกัน");
  if (request.total !== totals.total) mismatch("ยอดรวมไม่ตรงกัน");
  if (request.itemCount !== itemCount) mismatch("จำนวนรายการไม่ตรงกัน");
  return { items, subtotal: totals.subtotal, total: totals.total, itemCount };
}
