import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { createCustomerRequest, confirmCustomerRequest } from "./customerOrder";
import { defaultProducts } from "./data";
import {
  AuthProvider,
  CartProvider,
  DataProvider,
  useCart,
  useData,
} from "./store";
import type { CartItem, OptionGroup, Product } from "./types";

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
      channelSurcharges: { หน้าร้าน: 11, customerQr: 25 },
      active: true,
      everUsed: false,
      displayOrder: 1,
    },
  ],
};
const product: Product = {
  ...defaultProducts[0],
  id: "product-custom",
  optionMode: "none",
  includedToppings: 0,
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

const wrapper = ({ children }: { children: ReactNode }) => (
  <AuthProvider>
    <DataProvider>
      <CartProvider>{children}</CartProvider>
    </DataProvider>
  </AuthProvider>
);

describe("editing a confirmed Customer QR order", () => {
  const request = createCustomerRequest(
    "request-1",
    "owner-1",
    [item],
    [product],
    {},
    {},
    undefined,
    [group],
  );
  const { order } = confirmCustomerRequest(request, "สด", 1);

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("gym-demo-email", "shop@example.com");
    localStorage.setItem("gym-products-v1", JSON.stringify([product]));
    localStorage.setItem("gym-option-groups-v1", JSON.stringify([group]));
    localStorage.setItem("gym-orders-v1", JSON.stringify([order]));
  });

  it("keeps the Customer QR price through edit, revalidate and save", async () => {
    const { result } = renderHook(
      () => ({ data: useData(), cart: useCart() }),
      { wrapper },
    );
    const { products, optionGroups } = result.current.data;
    const expected = order.total;

    act(() => result.current.cart.editOrder(order, products, {}, optionGroups));
    act(() => result.current.cart.revalidate(products, {}, optionGroups));
    expect(result.current.cart.items[0].unitPrice).toBe(expected);

    await act(async () => {
      await result.current.data.replaceOrder(order.id, {
        customerName: "renamed",
        channel: "หน้าร้าน",
        paymentMethod: "สด",
        items: result.current.cart.items,
        discount: 0,
      });
    });
    await waitFor(() =>
      expect(result.current.data.orders[0].customerName).toBe("renamed"),
    );
    expect(result.current.data.orders[0].total).toBe(expected);
  });

  it("uses the channel price after switching away and restores it on return", () => {
    const { result } = renderHook(
      () => ({ data: useData(), cart: useCart() }),
      { wrapper },
    );
    const { products, optionGroups } = result.current.data;
    const price = () => result.current.cart.items[0].unitPrice;

    act(() => result.current.cart.editOrder(order, products, {}, optionGroups));
    act(() =>
      result.current.cart.changeChannel("Openchat", products, {}, optionGroups),
    );
    expect(price()).toBe(order.total - 14);
    act(() =>
      result.current.cart.changeChannel("หน้าร้าน", products, {}, optionGroups),
    );
    expect(price()).toBe(order.total);
  });
});
