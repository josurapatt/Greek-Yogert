import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PromotionOverrideModal from "./components/PromotionOverrideModal";
import ProductOptionAssignmentsField from "./components/ProductOptionAssignmentsField";
import StaffToastHost from "./components/StaffToastHost";
import { defaultProducts } from "./data";
import {
  applyCartItemUpdate,
  calculateDiscountedPriceBreakdown,
  normalizeOrderItemsForSave,
  validateSelection,
} from "./lib";
import { showStaffToast } from "./utils/staffToastBus";
import type {
  CartItem,
  OptionChoice,
  OptionGroup,
  Product,
  PromotionsSettings,
} from "./types";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const baseProduct = defaultProducts[0];

function makeChoice(overrides: Partial<OptionChoice>): OptionChoice {
  return {
    id: "choice-1",
    name: "ตัวเลือก 1",
    active: true,
    displayOrder: 0,
    classification: "normal",
    surcharge: 10,
    everUsed: false,
    ...overrides,
  };
}

function makeGroup(overrides: Partial<OptionGroup> = {}): OptionGroup {
  return {
    id: "sauce",
    displayName: "ซอส",
    active: true,
    displayOrder: 1,
    required: false,
    minSelections: 0,
    maxSelections: 2,
    allowDuplicates: false,
    pricingMode: "choice-surcharge",
    choices: [
      makeChoice({ id: "honey", name: "น้ำผึ้ง", displayOrder: 0 }),
      makeChoice({ id: "berry", name: "เบอร์รี่", displayOrder: 1 }),
      makeChoice({ id: "chocolate", name: "ช็อกโกแลต", displayOrder: 2 }),
    ],
    ...overrides,
  };
}

function makeAssignedProduct(
  groupId: string,
  overrides: Partial<Product> = {},
): Product {
  return {
    ...baseProduct,
    id: "assigned-product",
    name: "Assigned Product",
    price: 100,
    channelPrices: {
      หน้าร้าน: 100,
      Openchat: 100,
      Lineman: 100,
      Grab: 100,
    },
    optionMode: "none",
    optionGroupAssignments: [{ groupId }],
    ...overrides,
  };
}

describe("Wave 1 Part A library safeguards", () => {
  it("reports group-specific minimum and maximum validation messages", () => {
    const group = makeGroup({
      required: true,
      minSelections: 1,
      maxSelections: 2,
    });
    const product = makeAssignedProduct(group.id);
    expect(validateSelection(product, [], "หน้าร้าน", {}, [group])).toContain(
      "ซอส",
    );
    expect(
      validateSelection(
        product,
        ["honey", "berry", "chocolate"],
        "หน้าร้าน",
        {},
        [group],
      ),
    ).toBe("เลือกตัวเลือกในกลุ่ม ซอส ได้ไม่เกิน 2 อย่าง");
    expect(validateSelection(product, [], "หน้าร้าน", {}, [group])).toBe(
      "กรุณาเลือกตัวเลือกในกลุ่ม ซอส อย่างน้อย 1 อย่าง",
    );
  });

  it("prioritizes availabilityId promo config over a duplicate choiceId config", () => {
    const choice = makeChoice({
      id: "choice-copy",
      availabilityId: "shared-avail",
      surcharge: 10,
    });
    const group = makeGroup({ choices: [choice], maxSelections: 1 });
    const product = makeAssignedProduct(group.id);
    const promotions: PromotionsSettings = {
      storePromotion: {
        enabled: false,
        applyToToppings: false,
        schedule: { mode: "manual" },
        channels: {},
      },
      choicePromotions: {
        "shared-avail": {
          inheritStoreDiscount: false,
          overrideMode: "custom",
          schedule: { mode: "manual" },
          channels: {
            walkInQr: { enabled: true, type: "fixed_baht", value: 5 },
          },
        },
        "choice-copy": {
          inheritStoreDiscount: false,
          overrideMode: "custom",
          schedule: { mode: "manual" },
          channels: {
            walkInQr: { enabled: true, type: "fixed_baht", value: 1 },
          },
        },
      },
    };
    const result = calculateDiscountedPriceBreakdown(
      product,
      ["choice-copy"],
      [],
      "หน้าร้าน",
      [group],
      "หน้าร้าน",
      promotions,
    );
    expect(result.toppingDiscountAmount).toBe(5);
    expect(result.breakdown.unitPrice).toBe(105);
  });

  it("reconciles promo snapshot fields in applyCartItemUpdate", () => {
    const oldItem: CartItem = {
      id: "item-1",
      productId: "size-s",
      productName: "Size S",
      basePrice: 100,
      selectedOptions: [],
      selectedOptionIds: [],
      quantity: 2,
      unitPrice: 90,
      validationError: "old",
      originalUnitPrice: 100,
      discountAmount: 10,
      finalUnitPrice: 90,
      appliedPromotion: {
        source: "store_default",
        type: "percent",
        value: 10,
        channel: "walkInQr",
      },
      paymentMethod: "สด",
    };
    const updated = applyCartItemUpdate(oldItem, {
      unitPrice: 100,
      priceBreakdown: {
        basePrice: 100,
        premiumIncludedSurcharge: 0,
        extraToppingCharges: 0,
        unitPrice: 100,
      },
    });
    expect(updated.unitPrice).toBe(100);
    expect(updated.validationError).toBeUndefined();
    expect(updated.originalUnitPrice).toBeUndefined();
    expect(updated.discountAmount).toBeUndefined();
    expect(updated.finalUnitPrice).toBeUndefined();
    expect(updated.appliedPromotion).toBeUndefined();
    expect(updated.priceBreakdown?.unitPrice).toBe(100);

    const cleared = applyCartItemUpdate(oldItem, {
      validationError: undefined,
      appliedPromotion: undefined,
    });
    expect(cleared.validationError).toBeUndefined();
    expect(cleared.appliedPromotion).toBeUndefined();
  });

  it("strips transient cart fields in normalizeOrderItemsForSave", () => {
    const item: CartItem = {
      id: "item-1",
      productId: "size-s",
      productName: "Size S",
      basePrice: 89,
      selectedOptions: [],
      selectedOptionIds: [],
      quantity: 1,
      unitPrice: 89,
      validationError: "must clear",
      paymentMethod: "สด",
    };
    const [normalized] = normalizeOrderItemsForSave([item], "Lineman");
    expect(normalized.selectedChannel).toBe("Lineman");
    expect(normalized.validationError).toBeUndefined();
    expect(normalized.paymentMethod).toBeUndefined();
  });
});

describe("Wave 1 Part A UI safeguards", () => {
  it("surfaces undo failure from StaffToastHost without re-offering undo", async () => {
    render(<StaffToastHost />);
    act(() => {
      showStaffToast({
        message: "ลบแล้ว",
        onUndo: () => Promise.reject(new Error("undo failed")),
      });
    });
    fireEvent.click(screen.getByRole("button", { name: "เลิกทำ" }));
    await waitFor(() =>
      expect(screen.getByText("undo failed")).toBeTruthy(),
    );
    expect(screen.queryByRole("button", { name: "เลิกทำ" })).toBeNull();
  });

  it("supports inherit/none mode and blocks duplicate submit in PromotionOverrideModal", async () => {
    const onSave = vi.fn(async () => undefined);
    const { rerender } = render(
      <PromotionOverrideModal
        title="ทดสอบ"
        basePrices={{ walkInQr: 100, lineman: 100, grab: 100 }}
        onClose={() => undefined}
        onSave={onSave}
      />,
    );
    fireEvent.click(screen.getByLabelText("ไม่ร่วมโปรโมชั่น"));
    fireEvent.click(screen.getByRole("button", { name: /ใช้การตั้งค่านี้/ }));
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        inheritStoreDiscount: false,
        overrideMode: "none",
      }),
    );

    const pending = new Promise<void>(() => undefined);
    const slowSave = vi.fn(() => pending);
    rerender(
      <PromotionOverrideModal
        title="ทดสอบ"
        basePrices={{ walkInQr: 100, lineman: 100, grab: 100 }}
        onClose={() => undefined}
        onSave={slowSave}
      />,
    );
    const apply = screen.getByRole("button", { name: /ใช้การตั้งค่านี้/ });
    fireEvent.click(apply);
    fireEvent.click(apply);
    expect(slowSave).toHaveBeenCalledTimes(1);
    expect((apply as HTMLButtonElement).disabled).toBe(true);
    expect(
      (screen.getByRole("button", { name: "ปิด" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    rerender(
      <PromotionOverrideModal
        title="ทดสอบ"
        basePrices={{ walkInQr: 100, lineman: 100, grab: 100 }}
        saving
        saveError="บันทึกไม่สำเร็จ"
        onClose={() => undefined}
        onSave={slowSave}
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain("บันทึกไม่สำเร็จ");
  });

  it("renders invalid assignments safely and clamps out-of-range limits with hints", () => {
    const group = makeGroup({ minSelections: 0, maxSelections: 2 });
    const invalid = makeAssignedProduct(group.id, {
      optionGroupAssignments: [{ groupId: "" }],
    });
    const { rerender } = render(
      <ProductOptionAssignmentsField
        product={invalid}
        optionGroups={[group]}
        onChange={() => undefined}
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain("ไม่ถูกต้อง");

    const onChange = vi.fn();
    rerender(
      <ProductOptionAssignmentsField
        product={makeAssignedProduct(group.id, {
          optionGroupAssignments: [
            {
              groupId: group.id,
              minSelections: 0,
              maxSelections: 2,
            },
          ],
        })}
        optionGroups={[group]}
        onChange={onChange}
      />,
    );
    expect(screen.queryByRole("alert")).toBeNull();

    const minInput = screen.getByLabelText(/จำนวนเลือกขั้นต่ำ/) as HTMLInputElement;
    fireEvent.change(minInput, { target: { value: "11" } });
    expect(minInput.value).toBe("11");
    expect(screen.getByRole("alert").textContent).toContain("0–10");
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ groupId: "sauce", minSelections: 10 }),
    ]);

    const decimalInput = screen.getByLabelText(
      /จำนวนเลือกสูงสุด/,
    ) as HTMLInputElement;
    const callsBeforeDecimal = onChange.mock.calls.length;
    fireEvent.change(decimalInput, { target: { value: "1.5" } });
    expect(decimalInput.value).toBe("1.5");
    expect(onChange.mock.calls.length).toBe(callsBeforeDecimal);
  });
});
