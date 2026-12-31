import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultProducts } from "./data";
import { fallbackOptionGroups } from "./optionCatalogue";
import { serializePrivateOptionChoice, serializePrivateOptionGroup } from "./optionCataloguePersistence";
import type { OptionChoice, OptionGroup, Product, ShopOrder } from "./types";

const fsState = vi.hoisted(() => ({
  products: [] as Product[],
  optionGroups: [] as OptionGroup[],
  availability: {} as Record<string, boolean>,
  counters: new Map<string, number>(),
  orders: new Map<string, ShopOrder>(),
  failNextOptionGroupSave: null as Error | null,
  txSets: [] as Array<{ path: string; data: unknown }>,
  batchSets: [] as Array<{ path: string; data: unknown }>,
  docSets: [] as Array<{ path: string; data: unknown }>,
  txCalls: 0,
  batchCalls: 0,
  setDocCalls: 0,
  onSnapshotSubscribers: new Map<string, (snap: unknown) => void>(),
}));

const makeSnap = (id: string, value: unknown) => ({
  id,
  exists: () => value !== undefined,
  data: () => value,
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
      return makeSnap("staff-1", { role: "staff", active: true });
    }
    if (ref.path === "settings/toppingAvailability") {
      return makeSnap("toppingAvailability", {
        availability: fsState.availability,
      });
    }
    if (ref.path.startsWith("counters/")) {
      const date = ref.path.slice("counters/".length);
      return fsState.counters.has(date)
        ? makeSnap(date, { lastSequence: fsState.counters.get(date) })
        : makeSnap(date, undefined);
    }
    if (ref.path.startsWith("orders/")) {
      const id = ref.path.slice("orders/".length);
      return fsState.orders.has(id)
        ? makeSnap(id, fsState.orders.get(id))
        : makeSnap(id, undefined);
    }
    return makeSnap(ref.id, undefined);
  }),
  getDocs: vi.fn(async (q: { path: string }) => {
    if (q.path === "products") {
      return {
        docs: fsState.products.map((p) => makeSnap(p.id, p)),
        size: fsState.products.length,
      };
    }
    if (q.path === "optionGroups") {
      return {
        docs: fsState.optionGroups.map((g) =>
          makeSnap(g.id, serializePrivateOptionGroup(g)),
        ),
        size: fsState.optionGroups.length,
      };
    }
    const choicesMatch = q.path.match(/^optionGroups\/([^/]+)\/choices$/);
    if (choicesMatch) {
      const grp = fsState.optionGroups.find((g) => g.id === choicesMatch[1]);
      const docs = (grp?.choices ?? []).map((c) =>
        makeSnap(c.id, serializePrivateOptionChoice(c)),
      );
      return { docs, size: docs.length };
    }
    return { docs: [], size: 0 };
  }),
  onSnapshot: vi.fn(
    (
      source: { path: string },
      next: (snap: unknown) => void,
      _onError?: (err: Error) => void,
    ) => {
      fsState.onSnapshotSubscribers.set(source.path, next);
      if (source.path === "products") {
        next({
          docs: fsState.products.map((p) => makeSnap(p.id, p)),
          size: fsState.products.length,
        });
      } else if (source.path === "optionGroups") {
        next({
          docs: fsState.optionGroups.map((g) =>
            makeSnap(g.id, serializePrivateOptionGroup(g)),
          ),
          size: fsState.optionGroups.length,
        });
      } else if (source.path === "settings/toppingAvailability") {
        next(
          makeSnap("toppingAvailability", {
            availability: fsState.availability,
          }),
        );
      } else if (source.path === "settings/promotions") {
        next(makeSnap("promotions", undefined));
      } else if (source.path === "settings/packagingPricing") {
        next(makeSnap("packagingPricing", undefined));
      } else {
        const choicesMatch = source.path.match(
          /^optionGroups\/([^/]+)\/choices$/,
        );
        if (choicesMatch) {
          const grp = fsState.optionGroups.find(
            (g) => g.id === choicesMatch[1],
          );
          const docs = (grp?.choices ?? []).map((c) =>
            makeSnap(c.id, serializePrivateOptionChoice(c)),
          );
          next({ docs, size: docs.length });
        }
      }
      return vi.fn();
    },
  ),
  runTransaction: vi.fn(
    async (_db: unknown, updateFn: (tx: unknown) => Promise<unknown>) => {
      fsState.txCalls += 1;
      const tx = {
        get: async (ref: { path: string; id: string }) => {
          if (ref.path.startsWith("optionGroups/") && fsState.failNextOptionGroupSave) {
            const err = fsState.failNextOptionGroupSave;
            fsState.failNextOptionGroupSave = null;
            throw err;
          }
          return firestoreMock.getDoc(ref);
        },
        set: (ref: { path: string }, data: unknown) => {
          fsState.txSets.push({ path: ref.path, data });
          if (ref.path.startsWith("counters/")) {
            const date = ref.path.slice("counters/".length);
            fsState.counters.set(
              date,
              (data as { lastSequence: number }).lastSequence,
            );
          }
        },
        update: vi.fn(),
        delete: vi.fn(),
      };
      return updateFn(tx);
    },
  ),
  writeBatch: vi.fn(() => {
    fsState.batchCalls += 1;
    const ops: Array<{ path: string; data: unknown }> = [];
    return {
      set: (ref: { path: string }, data: unknown) => {
        ops.push({ path: ref.path, data });
      },
      update: vi.fn(),
      delete: vi.fn(),
      commit: async () => {
        fsState.batchSets.push(...ops);
      },
    };
  }),
  setDoc: vi.fn(async (ref: { path: string }, data: unknown) => {
    fsState.setDocCalls += 1;
    fsState.docSets.push({ path: ref.path, data });
  }),
  updateDoc: vi.fn(async () => undefined),
}));

vi.mock("firebase/firestore", () => firestoreMock);

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: vi.fn(
    (_auth: unknown, cb: (user: unknown) => void) => {
      cb({ uid: "staff-1", email: "staff@example.com", isAnonymous: false });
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

vi.mock("./staffFirestore", () => ({
  getOrderById: vi.fn(async () => null),
  subscribePendingOrders: vi.fn(
    (_db: unknown, onRows: (rows: ShopOrder[], incomplete: boolean) => void) => {
      onRows([], false);
      return vi.fn();
    },
  ),
  subscribePendingCustomerRequests: vi.fn(
    (_db: unknown, onRows: (rows: unknown[], incomplete: boolean) => void) => {
      onRows([], false);
      return vi.fn();
    },
  ),
}));

vi.mock("./productImages", () => ({
  subscribeProductImages: vi.fn(() => vi.fn()),
  useProductImages: () => ({}),
  useProductImage: () => null,
}));

import OptionGroupManager, {
  buildUndoOptionGroupSave,
  createStableFloatingId,
} from "./components/OptionGroupManager";
import ProductOptionAssignmentsField from "./components/ProductOptionAssignmentsField";
import StaffToastHost from "./components/StaffToastHost";
import ProductsPage from "./pages/ProductsPage";
import {
  AuthProvider,
  CartProvider,
  DataProvider,
  deriveBackupCounterSequences,
  useData,
  validateBackupOrders,
} from "./store";

function makeChoice(overrides: Partial<OptionChoice> = {}): OptionChoice {
  return {
    id: "choice-a",
    name: "น้ำผึ้ง",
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
    required: true,
    minSelections: 1,
    maxSelections: 2,
    allowDuplicates: false,
    pricingMode: "choice-surcharge",
    choices: [
      makeChoice({ id: "honey-1", availabilityId: "honey", name: "น้ำผึ้ง", displayOrder: 0 }),
      makeChoice({ id: "berry-1", availabilityId: "berry", name: "เบอร์รี่", displayOrder: 1 }),
    ],
    ...overrides,
  };
}

function makeValidOrder(overrides: Partial<ShopOrder> = {}): ShopOrder {
  return {
    id: "20261230-005",
    queueNumber: "Q005",
    businessDate: "2026-12-30",
    customerName: "ลูกค้าทดสอบ",
    channel: "หน้าร้าน",
    paymentMethod: "สด",
    status: "completed",
    items: [
      {
        id: "line-1",
        productId: "size-s",
        productName: "Size S",
        basePrice: 89,
        selectedOptions: [],
        selectedOptionIds: [],
        quantity: 1,
        unitPrice: 89,
      },
    ],
    subtotal: 89,
    discount: 0,
    total: 89,
    createdAt: "2026-12-30T03:00:00.000Z",
    updatedAt: "2026-12-30T03:05:00.000Z",
    ...overrides,
  };
}

function renderWithStore(ui: React.ReactElement, initialEntries = ["/products"]) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <DataProvider>
          <CartProvider>{ui}</CartProvider>
        </DataProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  fsState.products = structuredClone(defaultProducts.slice(0, 2));
  fsState.optionGroups = structuredClone(fallbackOptionGroups);
  fsState.availability = { banana: false };
  fsState.counters.clear();
  fsState.orders.clear();
  fsState.failNextOptionGroupSave = null;
  fsState.txSets = [];
  fsState.batchSets = [];
  fsState.docSets = [];
  fsState.txCalls = 0;
  fsState.batchCalls = 0;
  fsState.setDocCalls = 0;
  fsState.onSnapshotSubscribers.clear();
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("PR-H1 ProductOptionAssignmentsField & ProductsPage.save", () => {
  it("deletes choiceIds key instead of setting undefined, disables 11th group checkbox, fixes resolvedMin for required:false, and bubbles validation errors", () => {
    const groups = Array.from({ length: 11 }, (_, idx) =>
      makeGroup({
        id: `g-${idx}`,
        displayName: `กลุ่ม ${idx}`,
        displayOrder: idx,
        required: true,
        minSelections: 1,
        maxSelections: 2,
      }),
    );
    const onChange = vi.fn();
    const onValidationChange = vi.fn();

    const { rerender } = render(
      <ProductOptionAssignmentsField
        product={{
          ...defaultProducts[0],
          optionGroupAssignments: [
            { groupId: "g-0", choiceIds: ["honey-1"], required: false },
          ],
        }}
        optionGroups={groups}
        onChange={onChange}
        onValidationChange={onValidationChange}
      />,
    );

    // required: false with minSelections undefined resolves to "0" (not group.minSelections=1)
    const minInput = screen.getByLabelText(/จำนวนเลือกขั้นต่ำ/) as HTMLInputElement;
    expect(minInput.value).toBe("0");

    // Checking "อนุญาตตัวเลือกที่เปิดใช้งานทั้งหมด" deletes choiceIds key completely
    fireEvent.click(screen.getByLabelText("อนุญาตตัวเลือกที่เปิดใช้งานทั้งหมด"));
    const lastAssignments = onChange.mock.calls.at(-1)![0] as Array<Record<string, unknown>>;
    expect(Object.hasOwn(lastAssignments[0], "choiceIds")).toBe(false);

    // Unchecking required when assignment.minSelections === 1 deletes minSelections key
    rerender(
      <ProductOptionAssignmentsField
        product={{
          ...defaultProducts[0],
          optionGroupAssignments: [
            { groupId: "g-0", required: true, minSelections: 1, maxSelections: 2 },
          ],
        }}
        optionGroups={groups}
        onChange={onChange}
        onValidationChange={onValidationChange}
      />,
    );
    fireEvent.click(screen.getByLabelText("จำเป็นต้องเลือก"));
    const afterUncheck = onChange.mock.calls.at(-1)![0] as Array<Record<string, unknown>>;
    expect(afterUncheck[0].required).toBe(false);
    expect(Object.hasOwn(afterUncheck[0], "minSelections")).toBe(false);

    // Invalid input bubbles validation error via onValidationChange
    fireEvent.change(screen.getByLabelText(/จำนวนเลือกขั้นต่ำ/), {
      target: { value: "11" },
    });
    expect(onValidationChange.mock.calls.at(-1)?.[0]).toContain("0–10");
    fireEvent.change(screen.getByLabelText(/จำนวนเลือกสูงสุด/), {
      target: { value: "1.5" },
    });
    expect(onValidationChange.mock.calls.at(-1)?.[0]).toContain("0–10");
    fireEvent.change(screen.getByLabelText(/จำนวนเลือกขั้นต่ำ/), {
      target: { value: "1" },
    });
    fireEvent.change(screen.getByLabelText(/จำนวนเลือกสูงสุด/), {
      target: { value: "2" },
    });
    rerender(
      <ProductOptionAssignmentsField
        product={{
          ...defaultProducts[0],
          optionGroupAssignments: [
            { groupId: "g-0", required: true, minSelections: 3, maxSelections: 2 },
          ],
        }}
        optionGroups={groups}
        onChange={onChange}
        onValidationChange={onValidationChange}
      />,
    );
    expect(onValidationChange.mock.calls.at(-1)?.[0]).toContain("ไม่มากกว่า");
    rerender(
      <ProductOptionAssignmentsField
        product={{
          ...defaultProducts[0],
          optionGroupAssignments: [
            { groupId: "g-0", required: true, minSelections: 1, maxSelections: 2 },
          ],
        }}
        optionGroups={groups}
        onChange={onChange}
        onValidationChange={onValidationChange}
      />,
    );
    expect(onValidationChange.mock.calls.at(-1)?.[0]).toBe("");

    // When 10 groups are already assigned, the 11th unchecked group checkbox is disabled
    rerender(
      <ProductOptionAssignmentsField
        product={{
          ...defaultProducts[0],
          optionGroupAssignments: groups.slice(0, 10).map((g) => ({
            groupId: g.id,
          })),
        }}
        optionGroups={groups}
        onChange={onChange}
        onValidationChange={onValidationChange}
      />,
    );
    const eleventhCheckbox = screen.getByLabelText("กลุ่ม 10") as HTMLInputElement;
    expect(eleventhCheckbox.disabled).toBe(true);
  });

  it("blocks ProductsPage.save on assignment validation error and persists normalized assignments without undefined keys", async () => {
    const customGroup = makeGroup({ id: "sauce", displayName: "ซอส" });
    fsState.optionGroups = [...structuredClone(fallbackOptionGroups), customGroup];
    fsState.products = [
      {
        ...defaultProducts[0],
        id: "prod-1",
        name: "Greek Bowl",
        optionGroupAssignments: [
          { groupId: "sauce", choiceIds: undefined, required: true, minSelections: 1, maxSelections: 2 },
        ],
      },
    ];

    renderWithStore(<ProductsPage />);
    fireEvent.click(screen.getByRole("tab", { name: "เมนูหลัก" }));
    const greekCard = (
      await screen.findByRole("heading", { name: "Greek Bowl" })
    ).closest("article")!;
    fireEvent.click(within(greekCard).getByRole("button", { name: /แก้ไข/ }));
    const dialog = await screen.findByRole("dialog");

    // Enter invalid minSelections = 11 -> save must be blocked
    const minInput = within(dialog).getByLabelText(/จำนวนเลือกขั้นต่ำ/);
    fireEvent.change(minInput, { target: { value: "11" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /บันทึกสินค้า/ }));

    await waitFor(() =>
      expect(within(dialog).getAllByRole("alert").some((el) => el.textContent?.includes("0–10"))).toBe(true),
    );
    expect(fsState.txCalls).toBe(0);

    // Fix minSelections = 1 -> save commits normalized assignment without undefined keys
    fireEvent.change(minInput, { target: { value: "1" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /บันทึกสินค้า/ }));

    await waitFor(() => expect(fsState.txSets.some((op) => op.path === "products/prod-1")).toBe(true));
    const savedProd = fsState.txSets.find((op) => op.path === "products/prod-1")!.data as Product;
    expect(Object.hasOwn(savedProd.optionGroupAssignments![0], "choiceIds")).toBe(false);
    // Projection writes must also be sanitized with toFirestoreData (no undefined keys)
    const menuWrite = fsState.txSets.find((op) => op.path === "publicMenu/prod-1");
    if (menuWrite) {
      const entries = Object.entries(menuWrite.data as Record<string, unknown>);
      expect(entries.every(([, v]) => v !== undefined)).toBe(true);
    }
  });
});

describe("PR-H1 OptionGroupManager & GroupMemberPickerModal safety", () => {
  it("caps createStableFloatingId at 120 characters and builds monotonic everUsed Undo saves", () => {
    const longName = "a".repeat(150);
    const id = createStableFloatingId(longName);
    expect(id.length).toBeLessThanOrEqual(120);
    expect(id.startsWith("choice-")).toBe(true);

    const before = makeGroup({
      choices: [makeChoice({ id: "c1", active: true, everUsed: false })],
    });
    const after = makeGroup({
      choices: [
        makeChoice({ id: "c1", active: false, everUsed: false }),
        makeChoice({ id: "c2", active: true, everUsed: false, displayOrder: 1 }),
      ],
    });
    const committed = makeGroup({
      choices: [
        makeChoice({ id: "c1", active: false, everUsed: true }),
        makeChoice({ id: "c2", active: true, everUsed: false, displayOrder: 1 }),
      ],
    });
    const { next, previous } = buildUndoOptionGroupSave(
      before,
      after,
      committed,
    );
    expect(previous.choices.find((c) => c.id === "c1")?.everUsed).toBe(true);
    expect(next.choices.find((c) => c.id === "c1")).toMatchObject({
      active: true,
      everUsed: true,
    });
    // Newly added choice not present in before is preserved as inactive (no physical delete)
    expect(next.choices.find((c) => c.id === "c2")).toMatchObject({
      active: false,
    });
  });

  it("does not wake unlinked (active: false) group copies from saveChoiceEditor or applyArchivePoolChoice", async () => {
    const groupA = makeGroup({
      id: "g-a",
      displayName: "กลุ่ม A",
      choices: [
        makeChoice({
          id: "g-a-caramel",
          availabilityId: "caramel-shared",
          name: "ซอสคาราเมลพิเศษ",
          active: true,
        }),
      ],
    });
    const groupB = makeGroup({
      id: "g-b",
      displayName: "กลุ่ม B",
      displayOrder: 2,
      choices: [
        makeChoice({
          id: "g-b-caramel",
          availabilityId: "caramel-shared",
          name: "ซอสคาราเมลพิเศษ",
          active: false,
        }),
      ],
    });
    fsState.optionGroups = [groupA, groupB];
    fsState.products = [];

    renderWithStore(
      <>
        <OptionGroupManager />
        <StaffToastHost />
      </>,
    );

    // Edit Pool choice metadata -> unlinked g-b-caramel MUST stay active: false
    fireEvent.click(
      await screen.findByRole("button", { name: "แก้ไข ซอสคาราเมลพิเศษ" }),
    );
    const editorDialog = await screen.findByRole("dialog");
    fireEvent.change(within(editorDialog).getByLabelText("ราคาเพิ่มเริ่มต้น"), {
      target: { value: "20" },
    });
    fireEvent.click(
      within(editorDialog).getByRole("button", { name: /บันทึกรายละเอียด/ }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const gbChoiceWrites = fsState.txSets.filter(
      (op) => op.path === "optionGroups/g-b/choices/g-b-caramel",
    );
    expect(gbChoiceWrites.length).toBeGreaterThan(0);
    expect((gbChoiceWrites.at(-1)!.data as OptionChoice).active).toBe(false);
    expect((gbChoiceWrites.at(-1)!.data as OptionChoice).surcharge).toBe(20);

    // Archive from Pool -> only active groupA is written; restore keeps unlinked groupB false
    fsState.txSets = [];
    fireEvent.click(
      screen.getByRole("button", { name: "เก็บถาวร ซอสคาราเมลพิเศษ" }),
    );
    await waitFor(() =>
      expect(
        fsState.txSets.some(
          (op) => op.path === "optionGroups/g-a/choices/g-a-caramel",
        ),
      ).toBe(true),
    );
    expect(
      fsState.txSets.some(
        (op) => op.path === "optionGroups/g-b/choices/g-b-caramel",
      ),
    ).toBe(false);

    // Switch to เก็บถาวร pool filter and restore -> must NOT wake any group choice in Firestore
    fsState.txSets = [];
    fireEvent.click(screen.getByRole("button", { name: "เก็บถาวร" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "กู้คืน ซอสคาราเมลพิเศษ" }),
    );
    await waitFor(() =>
      expect(
        screen.getByText('กู้คืน "ซอสคาราเมลพิเศษ" แล้ว'),
      ).toBeTruthy(),
    );
    expect(
      fsState.txSets.some(
        (op) => op.path === "optionGroups/g-a/choices/g-a-caramel",
      ),
    ).toBe(false);
    expect(
      fsState.txSets.some(
        (op) => op.path === "optionGroups/g-b/choices/g-b-caramel",
      ),
    ).toBe(false);
  });

  it("shows save errors inside GroupMemberPickerModal and keeps it open on failure", async () => {
    const groupA = makeGroup({
      id: "g-a",
      displayName: "กลุ่ม A",
      choices: [
        makeChoice({
          id: "g-a-honey",
          availabilityId: "honey",
          name: "น้ำผึ้ง",
          active: true,
        }),
      ],
    });
    fsState.optionGroups = [groupA];
    fsState.products = [];

    renderWithStore(<OptionGroupManager />);
    const groupCard = (await screen.findByRole("heading", { name: "กลุ่ม A" })).closest(
      "article",
    )!;
    fireEvent.click(
      within(groupCard).getByRole("button", { name: /เลือกสมาชิกในกลุ่ม/ }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: /เลือกสมาชิกเข้ากลุ่ม กลุ่ม A/,
    });

    fsState.failNextOptionGroupSave = Object.assign(new Error("permission-denied"), {
      code: "permission-denied",
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: /บันทึกสมาชิกในกลุ่ม/ }),
    );

    await waitFor(() =>
      expect(within(dialog).getByRole("alert").textContent).toContain("ไม่มีสิทธิ์"),
    );
    expect(screen.getByRole("dialog", { name: /เลือกสมาชิกเข้ากลุ่ม กลุ่ม A/ })).toBeTruthy();
  });
});

describe("PR-H1 Backup validation, availability sync, and monotonic counters", () => {
  it("validates backup orders and derives max sequence per businessDate", () => {
    const valid = makeValidOrder();
    expect(validateBackupOrders([valid])).toEqual([valid]);

    expect(() => validateBackupOrders([{ ...valid, id: "" }])).toThrow(
      "ข้อมูลออเดอร์ในไฟล์สำรองไม่ถูกต้อง",
    );
    expect(() => validateBackupOrders([{ ...valid, id: "a/b" }])).toThrow(
      "id ไม่ถูกต้อง",
    );
    expect(() => validateBackupOrders([valid, valid])).toThrow("id ซ้ำกัน");
    expect(() =>
      validateBackupOrders([{ ...valid, businessDate: "30-12-2026" }]),
    ).toThrow("businessDate ไม่ถูกต้อง");
    expect(() =>
      validateBackupOrders([{ ...valid, status: "unknown" as never }]),
    ).toThrow("status ไม่ถูกต้อง");
    expect(() => validateBackupOrders([{ ...valid, items: [] }])).toThrow(
      "items ไม่ถูกต้อง",
    );
    expect(() => validateBackupOrders([{ ...valid, total: -1 }])).toThrow(
      "total ไม่ถูกต้อง",
    );
    expect(() =>
      validateBackupOrders([{ ...valid, subtotal: Number.NaN }]),
    ).toThrow("subtotal ไม่ถูกต้อง");
    expect(() =>
      validateBackupOrders([
        {
          ...valid,
          items: [
            {
              ...valid.items[0],
              selectedOptionIds: ["banana", undefined as never],
            },
          ],
        },
      ]),
    ).toThrow("undefined");

    const seqs = deriveBackupCounterSequences([
      makeValidOrder({ id: "20261230-003", queueNumber: "Q003", businessDate: "2026-12-30" }),
      makeValidOrder({ id: "20261230-012", queueNumber: "Q012", businessDate: "2026-12-30" }),
      makeValidOrder({ id: "20261231-007", queueNumber: "custom", businessDate: "2026-12-31" }),
      makeValidOrder({ id: "bad-id", queueNumber: "bad", businessDate: "2026-12-29" }),
    ]);
    expect(seqs.get("2026-12-30")).toBe(12);
    expect(seqs.get("2026-12-31")).toBe(7);
    expect(seqs.has("2026-12-29")).toBe(false);
  });

  it("rejects malformed orders before writes, writes publicSettings/toppingAvailability, and updates counters monotonically", async () => {
    let api!: ReturnType<typeof useData>;
    function Harness() {
      api = useData();
      return null;
    }
    renderWithStore(<Harness />);
    await waitFor(() => expect(api.loading).toBe(false));

    // Malformed order fails BEFORE writeBatch / runTransaction / setDoc
    await expect(
      api.importBackup({
        products: fsState.products,
        orders: [{ ...makeValidOrder(), total: -5 }],
      }),
    ).rejects.toThrow("ข้อมูลออเดอร์ในไฟล์สำรองไม่ถูกต้อง");
    expect(fsState.batchCalls).toBe(0);
    expect(fsState.txCalls).toBe(0);
    expect(fsState.setDocCalls).toBe(0);

    // Counters: missing -> create(5), lower(2) -> raise(12), higher(20) -> keep(20)
    fsState.counters.set("2026-12-29", 2);
    fsState.counters.set("2026-12-30", 20);
    await api.importBackup({
      products: fsState.products,
      orders: [
        makeValidOrder({ id: "20261228-005", queueNumber: "Q005", businessDate: "2026-12-28" }),
        makeValidOrder({ id: "20261229-012", queueNumber: "Q012", businessDate: "2026-12-29" }),
        makeValidOrder({ id: "20261230-008", queueNumber: "Q008", businessDate: "2026-12-30" }),
      ],
    });

    const availWrite = fsState.batchSets.find(
      (op) => op.path === "publicSettings/toppingAvailability",
    );
    expect(availWrite?.data).toEqual({ availability: { banana: false } });
    expect(fsState.counters.get("2026-12-28")).toBe(5);
    expect(fsState.counters.get("2026-12-29")).toBe(12);
    expect(fsState.counters.get("2026-12-30")).toBe(20);
    expect(
      fsState.txSets.some((op) => op.path === "counters/2026-12-30"),
    ).toBe(false);
  });
});
