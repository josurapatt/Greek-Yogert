import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { defaultProducts } from "./data";
import { AuthProvider, DataProvider, useData } from "./store";
import type { CartItem, OptionGroup, OrderDraft, Product } from "./types";

const group: OptionGroup = {
  id: "group-custom",
  displayName: "Custom",
  required: false,
  minSelections: 0,
  maxSelections: 1,
  allowDuplicates: false,
  active: true,
  displayOrder: 100,
  pricingMode: "choice-surcharge",
  choices: [
    {
      id: "choice-custom",
      name: "Extra",
      classification: "premium",
      surcharge: 10,
      active: true,
      everUsed: false,
      displayOrder: 1,
    },
  ],
};

const product: Product = {
  ...defaultProducts[0],
  id: "product-custom",
  optionGroupAssignments: [{ groupId: group.id }],
};

const item: CartItem = {
  id: "item-1",
  productId: product.id,
  productName: product.name,
  basePrice: product.price,
  selectedOptions: ["Custom: Extra"],
  selectedOptionIds: ["choice-custom"],
  quantity: 1,
  unitPrice: 0,
};

const draft: OrderDraft = {
  customerName: "",
  channel: "หน้าร้าน",
  paymentMethod: "สด",
  items: [item],
  discount: 0,
};

const wrapper = ({ children }: { children: ReactNode }) => (
  <AuthProvider>
    <DataProvider>{children}</DataProvider>
  </AuthProvider>
);

describe("Staff orders with a custom option group", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("gym-demo-email", "shop@example.com");
    localStorage.setItem("gym-products-v1", JSON.stringify([product]));
    localStorage.setItem("gym-option-groups-v1", JSON.stringify([group]));
  });

  it("submits and then edits the order with the choice surcharge", async () => {
    const { result } = renderHook(() => useData(), { wrapper });
    let id = "";
    await act(async () => {
      const order = await result.current.submitOrder(draft);
      id = order.id;
      expect(order.items[0].unitPrice).toBe(order.items[0].basePrice! + 10);
    });
    await waitFor(() => expect(result.current.orders).toHaveLength(1));
    await act(async () => {
      await result.current.replaceOrder(id, {
        ...draft,
        items: [{ ...item, quantity: 2 }],
      });
    });
    const [edited] = result.current.orders;
    expect(edited.total).toBe((edited.items[0].basePrice! + 10) * 2);
  });
});
