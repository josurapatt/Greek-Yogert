import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { defaultProducts } from "./src/data";
import {
  createStableCatalogueId,
  prepareOptionGroupSave,
} from "./src/catalogueAdmin";
import { customerOptionLabels } from "./src/customerOrder";
import { toFirestoreData } from "./src/firestoreData";
import {
  readPrivateOptionGroups,
  writePrivateOptionGroup,
} from "./src/optionCatalogueRepository";
import {
  buildPublicProjection,
  publicProjectionWritePlan,
  publicProjectionControlId,
} from "./src/publicProjection";

let environment: RulesTestEnvironment;
const passwordToken = {
  firebase: { sign_in_provider: "password" },
} as const;
const anonymousToken = {
  firebase: { sign_in_provider: "anonymous" },
} as const;
const asFirestore = (db: ReturnType<RulesTestContext["firestore"]>) =>
  db as unknown as Firestore;
const waitingForShop = "รอร้านยืนยัน";
const acceptedByShop = "ร้านรับออเดอร์แล้ว";
const rejectedByShop = "ปฏิเสธ";

const item = <T extends Record<string, unknown> = Record<string, never>>(
  id = "line-1",
  overrides: T = {} as T,
) => ({
  id,
  productId: "plain-greek",
  productName: "Plain Greek",
  basePrice: 59,
  selectedOptions: [],
  selectedOptionIds: [],
  quantity: 1,
  unitPrice: 59,
  selectedChannel: "หน้าร้าน",
  priceBreakdown: {
    basePrice: 59,
    premiumIncludedSurcharge: 0,
    extraToppingCharges: 0,
    unitPrice: 59,
  },
  lineTotal: 59,
  toppingPackaging: "included",
  toppingPackagingLabel: "ใส่ท็อปปิ้งเลย",
  packagingSurchargePerUnit: 0,
  packagingSurchargeTotal: 0,
  ...overrides,
});

const request = (
  id = "request-a",
  ownerUid = "customer-a",
  overrides: Record<string, unknown> = {},
) => ({
  schemaVersion: 2,
  id,
  retryId: id,
  ownerUid,
  status: waitingForShop,
  channel: "หน้าร้าน",
  customerName: "ลูกค้าทดสอบ",
  customerNote: "",
  items: [item()],
  subtotal: 59,
  total: 59,
  itemCount: 1,
  createdAt: "2026-07-14T00:00:00.000Z",
  updatedAt: "2026-07-14T00:00:00.000Z",
  submittedAt: serverTimestamp(),
  ...overrides,
});

const storedRequest = (
  id = "request-a",
  ownerUid = "customer-a",
  overrides: Record<string, unknown> = {},
) => ({
  ...request(id, ownerUid, overrides),
  submittedAt: new Date("2026-07-14T00:00:00.000Z"),
});

const order = (overrides: Record<string, unknown> = {}) => ({
  id: "20260714-001",
  queueNumber: "Q001",
  businessDate: "2026-07-14",
  customerName: "ลูกค้าทดสอบ",
  items: [{ id: "line-1" }],
  subtotal: 59,
  discount: 0,
  total: 59,
  status: "pending",
  createdAt: "2026-07-14T00:00:00.000Z",
  updatedAt: "2026-07-14T00:00:00.000Z",
  ...overrides,
});

const publicProduct = (id = "plain-greek") => ({
  id,
  name: "Plain Greek",
  emoji: "🥣",
  description: [],
  active: true,
  storefrontPrice: 59,
  optionMode: "none",
  includedToppings: 0,
  maxSelectedOptions: 0,
  granolaOptions: [],
  availableToppingIds: [],
  premiumIncludedSurcharge: 0,
  extraNormalPrice: 0,
  extraPremiumPrice: 0,
  supportsSeparatedToppingPackaging: true,
});

const optionGroup = (id = "toppings", options: { public?: boolean } = {}) => ({
  id,
  displayName: "ท็อปปิ้ง",
  active: true,
  displayOrder: 10,
  required: true,
  minSelections: 0,
  maxSelections: 10,
  allowDuplicates: true,
  pricingMode: "legacy-topping",
  choices: [
    {
      id: "banana",
      name: "กล้วย",
      active: true,
      displayOrder: 0,
      classification: "normal",
      surcharge: 0,
      availabilityId: "banana",
      ...(options.public ? {} : { everUsed: true }),
    },
  ],
});

const privateOptionGroup = (id = "toppings") => {
  const { choices: _choices, ...group } = optionGroup(id);
  void _choices;
  return group;
};

const privateOptionChoice = (
  id: string,
  overrides: Record<string, unknown> = {},
) => ({
  name: id === "banana" ? "กล้วย" : `Choice ${id}`,
  active: true,
  displayOrder: 0,
  classification: "normal",
  surcharge: 0,
  everUsed: false,
  ...overrides,
});

const seed = async (data: Record<string, unknown>) =>
  environment.withSecurityRulesDisabled(async (context) => {
    const database = context.firestore();
    await Promise.all(
      Object.entries(data).map(([path, value]) =>
        setDoc(doc(database, path), value),
      ),
    );
  });

const seedRuntime = async (enabled = true) =>
  seed({
    "settings/customerOrdering": {
      schemaVersion: 1,
      enabled,
      message: enabled ? "" : "ปิดชั่วคราว",
      reason: "test baseline",
      updatedAt: new Date("2026-07-14T00:00:00.000Z"),
      updatedBy: "seed",
      changeId: "seed-change",
      disabledAt: enabled ? null : new Date("2026-07-14T00:00:00.000Z"),
    },
    "publicSettings/customerOrdering": {
      schemaVersion: 1,
      enabled,
      message: enabled ? "" : "ปิดชั่วคราว",
      updatedAt: new Date("2026-07-14T00:00:00.000Z"),
      changeId: "seed-change",
    },
    "publicSettings/customerRequestPolicy": {
      schemaVersion: 2,
      fingerprint: "wp4-test",
      productLimits: {
        "plain-greek": {
          minimum: 0,
          maximum: 0,
          allowedIds: [],
          allowedLabels: [],
        },
      },
    },
    "publicProjectionControl/current": {
      schemaVersion: 2,
      fingerprint: "wp4-test",
      menuIds: ["plain-greek"],
    },
  });

const normalizedRequestParts = (value: ReturnType<typeof request>) => {
  const { items, submittedAt: _submittedAt, ...fields } = value;
  void _submittedAt;
  const itemDocuments = items.map((entry, index) => ({
    id: String(index).padStart(2, "0"),
    value: {
      schemaVersion: 2,
      requestId: value.id,
      ownerUid: value.ownerUid,
      itemIndex: index,
      item: entry,
      quantity: entry.quantity,
      lineTotal: entry.lineTotal,
    },
  }));
  const groups = [] as Array<{ id: string; value: Record<string, unknown> }>;
  for (let index = 0; index < itemDocuments.length; index += 6) {
    const groupItems = itemDocuments.slice(index, index + 6);
    groups.push({
      id: String(groups.length),
      value: {
        schemaVersion: 2,
        requestId: value.id,
        ownerUid: value.ownerUid,
        groupIndex: groups.length,
        itemIds: groupItems.map((entry) => entry.id),
        lineCount: groupItems.length,
        itemCount: groupItems.reduce(
          (sum, entry) => sum + Number(entry.value.quantity),
          0,
        ),
        subtotal: groupItems.reduce(
          (sum, entry) => sum + Number(entry.value.lineTotal),
          0,
        ),
      },
    });
  }
  const parent = {
    ...fields,
    lineCount: items.length,
    itemIds: itemDocuments.map((entry) => entry.id),
    itemGroupIds: groups.map((entry) => entry.id),
  };
  return { parent, itemDocuments, groups };
};

const writeCustomerRequest = (
  database: Firestore,
  value: ReturnType<typeof request>,
) => {
  const { parent, itemDocuments, groups } = normalizedRequestParts(value);
  const batch = writeBatch(database);
  batch.set(doc(database, "customerOrderRequests", value.id as string), {
    ...parent,
    submittedAt: serverTimestamp(),
  });
  itemDocuments.forEach((entry) =>
    batch.set(
      doc(
        database,
        "customerOrderRequests",
        value.id as string,
        "items",
        entry.id,
      ),
      entry.value,
    ),
  );
  groups.forEach((entry) =>
    batch.set(
      doc(
        database,
        "customerOrderRequests",
        value.id as string,
        "itemGroups",
        entry.id,
      ),
      entry.value,
    ),
  );
  return batch.commit();
};

beforeAll(async () => {
  environment = await initializeTestEnvironment({
    projectId: "production-security-rules",
    firestore: { rules: readFileSync("firestore.production.rules", "utf8") },
  });
});
beforeEach(async () => environment.clearFirestore());
afterAll(async () => environment?.cleanup());

describe("WP4 Production-candidate Firestore authorization", () => {
  it("denies unauthenticated access and all anonymous private access", async () => {
    const unauthenticated = environment.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(unauthenticated, "publicMenu/plain-greek")));
    await assertFails(writeCustomerRequest(asFirestore(unauthenticated), request("x")));
    const customer = environment
      .authenticatedContext("customer-a", anonymousToken)
      .firestore();
    await assertFails(getDoc(doc(customer, "products/plain-greek")));
    await assertFails(getDoc(doc(customer, "settings/customerOrdering")));
    await assertFails(getDoc(doc(customer, "users/customer-a")));
  });

  it("allows bounded anonymous public reads and an exact owned V2 request", async () => {
    await seedRuntime();
    await seed({
      "publicMenu/plain-greek": publicProduct(),
      "publicSettings/toppingAvailability": { availability: {} },
      "customerOrderRequests/request-a": storedRequest(),
    });
    const customer = environment
      .authenticatedContext("customer-a", anonymousToken)
      .firestore();
    const other = environment
      .authenticatedContext("customer-b", anonymousToken)
      .firestore();
    await assertSucceeds(getDoc(doc(customer, "publicMenu/plain-greek")));
    await assertSucceeds(
      getDocs(query(collection(customer, "publicMenu"), limit(100))),
    );
    await assertFails(getDocs(collection(customer, "publicMenu")));
    await assertSucceeds(
      writeCustomerRequest(asFirestore(customer), request("request-new")),
    );
    await assertSucceeds(
      getDoc(doc(customer, "customerOrderRequests/request-a")),
    );
    await assertFails(
      getDocs(query(collection(customer, "customerOrderRequests"), limit(1))),
    );
    await assertFails(getDoc(doc(other, "customerOrderRequests/request-a")));
  });

  it("keeps private groups Staff-only and allows only bounded public-group reads", async () => {
    await seed({
      "optionGroups/toppings": privateOptionGroup(),
      "publicOptionGroups/toppings": optionGroup("toppings", {
        public: true,
      }),
      "users/staff": { role: "staff", active: true },
      "users/inactive-staff": { role: "staff", active: false },
    });
    const customer = environment
      .authenticatedContext("customer-a", anonymousToken)
      .firestore();
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    const inactiveStaff = environment
      .authenticatedContext("inactive-staff", passwordToken)
      .firestore();
    await assertFails(getDoc(doc(customer, "optionGroups/toppings")));
    await assertFails(
      getDocs(query(collection(customer, "optionGroups"), limit(20))),
    );
    await assertFails(
      setDoc(doc(customer, "publicOptionGroups/forged"), optionGroup("forged")),
    );
    await assertSucceeds(getDoc(doc(customer, "publicOptionGroups/toppings")));
    await assertSucceeds(
      getDocs(query(collection(customer, "publicOptionGroups"), limit(20))),
    );
    await assertFails(getDocs(collection(customer, "publicOptionGroups")));
    await assertFails(
      getDocs(query(collection(customer, "publicOptionGroups"), limit(21))),
    );
    await assertSucceeds(getDoc(doc(staff, "optionGroups/toppings")));
    await assertSucceeds(
      getDocs(query(collection(staff, "optionGroups"), limit(20))),
    );
    await assertSucceeds(
      getDocs(query(collection(staff, "optionGroups"), limit(21))),
    );
    await assertFails(
      getDocs(query(collection(staff, "optionGroups"), limit(22))),
    );
    await assertFails(getDocs(collection(staff, "optionGroups")));
    await assertSucceeds(
      setDoc(doc(staff, "optionGroups/custom"), privateOptionGroup("custom")),
    );
    await assertFails(
      setDoc(
        doc(inactiveStaff, "optionGroups/inactive-write"),
        privateOptionGroup("inactive-write"),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(staff, "publicOptionGroups/custom"),
        optionGroup("custom", { public: true }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "publicOptionGroups/wrong-id"),
        optionGroup("other", { public: true }),
      ),
    );
  });

  it("proves the bounded private Choice-document lifecycle with 50-choice atomic writes", async () => {
    await seed({
      "users/staff": { role: "staff", active: true },
      "users/inactive-staff": { role: "staff", active: false },
    });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    const inactiveStaff = environment
      .authenticatedContext("inactive-staff", passwordToken)
      .firestore();
    const ordinaryUser = environment
      .authenticatedContext("ordinary-user", passwordToken)
      .firestore();
    const customer = environment
      .authenticatedContext("customer-a", anonymousToken)
      .firestore();
    const groupPath = "optionGroups/phase-a";
    const choiceIds = Array.from(
      { length: 50 },
      (_, index) => `choice-${String(index).padStart(2, "0")}`,
    );

    const createBatch = writeBatch(staff);
    createBatch.set(doc(staff, groupPath), privateOptionGroup("phase-a"));
    choiceIds.forEach((choiceId, index) =>
      createBatch.set(
        doc(staff, groupPath, "choices", choiceId),
        privateOptionChoice(choiceId, {
          displayOrder: index,
          everUsed: index === 0,
        }),
      ),
    );
    await assertSucceeds(createBatch.commit());

    const reorderBatch = writeBatch(staff);
    choiceIds.forEach((choiceId, index) =>
      reorderBatch.set(doc(staff, groupPath, "choices", choiceId), {
        ...privateOptionChoice(choiceId, {
          displayOrder: choiceIds.length - index - 1,
          everUsed: index === 0,
        }),
      }),
    );
    await assertSucceeds(reorderBatch.commit());

    const usedChoiceRef = doc(staff, groupPath, "choices", choiceIds[0]);
    const unusedChoiceRef = doc(staff, groupPath, "choices", choiceIds[1]);
    await assertFails(
      setDoc(
        usedChoiceRef,
        privateOptionChoice(choiceIds[0], {
          displayOrder: 49,
          everUsed: false,
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        usedChoiceRef,
        privateOptionChoice(choiceIds[0], {
          name: "Edited used choice",
          displayOrder: 49,
          classification: "premium",
          surcharge: 25,
          everUsed: true,
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        unusedChoiceRef,
        privateOptionChoice(choiceIds[1], {
          displayOrder: 48,
          everUsed: true,
        }),
      ),
    );
    await assertSucceeds(
      setDoc(doc(staff, groupPath), {
        ...privateOptionGroup("phase-a"),
        active: false,
      }),
    );
    await assertSucceeds(
      setDoc(
        unusedChoiceRef,
        privateOptionChoice(choiceIds[1], {
          active: false,
          displayOrder: 48,
          everUsed: true,
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, groupPath, "choices", "forged"),
        privateOptionChoice("forged", { id: "conflict" }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, groupPath, "choices", "invalid"),
        privateOptionChoice("invalid", { surcharge: -1 }),
      ),
    );
    await assertFails(deleteDoc(usedChoiceRef));
    await assertFails(deleteDoc(doc(staff, groupPath)));
    await assertFails(
      setDoc(
        doc(customer, groupPath, "choices", "customer-write"),
        privateOptionChoice("customer-write"),
      ),
    );
    await assertFails(
      setDoc(
        doc(inactiveStaff, groupPath, "choices", "inactive-write"),
        privateOptionChoice("inactive-write"),
      ),
    );
    await assertFails(
      setDoc(
        doc(ordinaryUser, groupPath, "choices", "ordinary-write"),
        privateOptionChoice("ordinary-write"),
      ),
    );
  });

  it("enforces strict per-choice public validation (<=10) and live group core bounds (11..20)", async () => {
    await seed({
      "users/staff": { role: "staff", active: true },
    });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    const choices20 = Array.from({ length: 20 }, (_, index) => ({
      id: `choice-${index}`,
      name: `Choice ${index}`,
      active: true,
      displayOrder: index,
      classification: "premium",
      surcharge: 10,
      availabilityId: `avail-${index}`,
    }));
    const choices10 = choices20.slice(0, 10);

    // Tier 1 boundary (10 choices)
    await assertSucceeds(
      setDoc(doc(staff, "publicOptionGroups/channel-pricing-10"), {
        ...optionGroup("channel-pricing-10", { public: true }),
        choices: choices10,
      }),
    );

    // Production-shaped granola-flavour (12 choices: 4 with availabilityId + 8 without, Tier 2)
    const granolaChoices = [
      { id: "กล้วย", name: "กล้วย", active: true, displayOrder: 0, classification: "normal", surcharge: 0, availabilityId: "granola-banana" },
      { id: "เบอร์รี่รวม", name: "เบอร์รี่รวม", active: true, displayOrder: 1, classification: "normal", surcharge: 0, availabilityId: "granola-berry" },
      { id: "ช็อกโกแลต", name: "ช็อกโกแลต", active: true, displayOrder: 2, classification: "normal", surcharge: 0, availabilityId: "granola-chocolate" },
      { id: "น้ำผึ้ง", name: "น้ำผึ้ง", active: true, displayOrder: 3, classification: "normal", surcharge: 0, availabilityId: "granola-honey" },
      { id: "กราโนล่าน้ำผึ้ง", name: "กราโนล่าน้ำผึ้ง", active: true, displayOrder: 4, classification: "normal", surcharge: 0 },
      { id: "กราโนล่าเบอร์รี่รวม", name: "กราโนล่าเบอร์รี่รวม", active: true, displayOrder: 5, classification: "normal", surcharge: 0 },
      { id: "กราโนล่าชอคโกแลต", name: "กราโนล่าชอคโกแลต", active: true, displayOrder: 6, classification: "normal", surcharge: 0 },
      { id: "น้ำผึ้งเปล่า", name: "น้ำผึ้งเปล่า", active: true, displayOrder: 7, classification: "normal", surcharge: 0 },
      { id: "บราวนี่", name: "บราวนี่", active: true, displayOrder: 8, classification: "normal", surcharge: 0 },
      { id: "โอริโอ้บด", name: "โอริโอ้บด", active: true, displayOrder: 9, classification: "normal", surcharge: 0 },
      { id: "บิสคอฟ(ชิ้น)", name: "บิสคอฟ(ชิ้น)", active: true, displayOrder: 10, classification: "normal", surcharge: 0 },
      { id: "บิสคอฟ(บด)", name: "บิสคอฟ(บด)", active: true, displayOrder: 11, classification: "normal", surcharge: 0 },
    ];
    await assertSucceeds(
      setDoc(doc(staff, "publicOptionGroups/granola-flavour"), {
        ...optionGroup("granola-flavour", { public: true }),
        choices: granolaChoices,
      }),
    );

    // Tier 2 boundary (20 choices)
    await assertSucceeds(
      setDoc(doc(staff, "publicOptionGroups/channel-pricing-20"), {
        ...optionGroup("channel-pricing-20", { public: true }),
        choices: choices20,
      }),
    );

    // Reject leaked private fields at Tier 1 boundary (index 9)
    await assertFails(
      setDoc(doc(staff, "publicOptionGroups/leaked-ever-used-10"), {
        ...optionGroup("leaked-ever-used-10", { public: true }),
        choices: choices10.map((entry, index) =>
          index === 9 ? { ...entry, everUsed: true } : entry,
        ),
      }),
    );
    await assertFails(
      setDoc(doc(staff, "publicOptionGroups/leaked-surcharges-10"), {
        ...optionGroup("leaked-surcharges-10", { public: true }),
        choices: choices10.map((entry, index) =>
          index === 9 ? { ...entry, channelSurcharges: { Grab: 10 } } : entry,
        ),
      }),
    );

    // Reject leaked private fields and invalid surcharge at Tier 2 boundary (index 19)
    await assertFails(
      setDoc(doc(staff, "publicOptionGroups/leaked-ever-used-20"), {
        ...optionGroup("leaked-ever-used-20", { public: true }),
        choices: choices20.map((entry, index) =>
          index === 19 ? { ...entry, everUsed: true } : entry,
        ),
      }),
    );
    await assertFails(
      setDoc(doc(staff, "publicOptionGroups/leaked-surcharges-20"), {
        ...optionGroup("leaked-surcharges-20", { public: true }),
        choices: choices20.map((entry, index) =>
          index === 19 ? { ...entry, channelSurcharges: { Grab: 10 } } : entry,
        ),
      }),
    );
    await assertFails(
      setDoc(doc(staff, "publicOptionGroups/negative-surcharge-20"), {
        ...optionGroup("negative-surcharge-20", { public: true }),
        choices: choices20.map((entry, index) =>
          index === 19 ? { ...entry, surcharge: -1 } : entry,
        ),
      }),
    );

    // Reject invalid Tier 1 choice fields
    for (const [label, invalidChoice] of [
      ["negative-surcharge", { ...choices10[0], surcharge: -1 }],
      ["excess-surcharge", { ...choices10[0], surcharge: 5001 }],
      ["invalid-class", { ...choices10[0], classification: "vip" }],
      ["empty-name", { ...choices10[0], name: "" }],
      ["empty-id", { ...choices10[0], id: "" }],
      ["non-string-id", { ...choices10[0], id: 123 }],
      ["non-string-name", { ...choices10[0], name: 123 }],
      ["non-bool-active", { ...choices10[0], active: "yes" }],
    ] as const) {
      await assertFails(
        setDoc(doc(staff, `publicOptionGroups/${label}`), {
          ...optionGroup(label, { public: true }),
          choices: [invalidChoice],
        }),
      );
    }
    const { surcharge: _removedSurcharge, ...missingSurcharge } = choices10[0];
    void _removedSurcharge;
    await assertFails(
      setDoc(doc(staff, "publicOptionGroups/missing-surcharge"), {
        ...optionGroup("missing-surcharge", { public: true }),
        choices: [missingSurcharge],
      }),
    );
  });

  it("enforces public choice key allowlist and 50-choice ceiling on large groups while validating canonical channel overrides", async () => {
    await seed({
      "users/staff": { role: "staff", active: true },
    });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    const choices = Array.from({ length: 50 }, (_, index) => ({
      id: `choice-${index}`,
      name: `Choice ${index}`,
      active: true,
      displayOrder: index,
      classification: "premium",
      surcharge: 10,
      availabilityId: `avail-${index}`,
    }));

    await assertSucceeds(
      setDoc(doc(staff, "publicOptionGroups/channel-pricing"), {
        ...optionGroup("channel-pricing", { public: true }),
        choices,
      }),
    );

    // Reject 50th choice leaking private fields
    await assertFails(
      setDoc(doc(staff, "publicOptionGroups/leaked-ever-used"), {
        ...optionGroup("leaked-ever-used", { public: true }),
        choices: choices.map((entry, index) =>
          index === 49 ? { ...entry, everUsed: true } : entry,
        ),
      }),
    );
    await assertFails(
      setDoc(doc(staff, "publicOptionGroups/leaked-surcharges"), {
        ...optionGroup("leaked-surcharges", { public: true }),
        choices: choices.map((entry, index) =>
          index === 49 ? { ...entry, channelSurcharges: { Grab: 10 } } : entry,
        ),
      }),
    );
    await assertFails(
      setDoc(doc(staff, "publicOptionGroups/too-many"), {
        ...optionGroup("too-many", { public: true }),
        choices: [...choices, { ...choices[0], id: "choice-50" }],
      }),
    );

    await assertFails(
      setDoc(
        doc(staff, "optionGroups/channel-pricing/choices/unsupported"),
        privateOptionChoice("unsupported", {
          channelSurcharges: { marketplace: 10 },
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "optionGroups/channel-pricing/choices/negative"),
        privateOptionChoice("negative", {
          channelSurcharges: { Grab: -1 },
        }),
      ),
    );
  });

  it("allows active Staff without elevated capability to control shared availability", async () => {
    await seed({
      "users/active-staff": { role: "staff", active: true },
    });
    const staff = environment
      .authenticatedContext("active-staff", passwordToken)
      .firestore();

    await assertSucceeds(
      setDoc(doc(staff, "settings/toppingAvailability"), {
        availability: { banana: false },
        updatedAt: "2026-07-31T00:00:00.000Z",
      }),
    );
  });

  it.each([
    ["one Choice", ["ทดสอบ"], ["choice-mzin37"]],
    [
      "multiple Choices",
      ["ทดสอบ", "น้ำผึ้ง"],
      ["choice-mzin37", "choice-zrtiv6"],
    ],
  ])(
    "saves a fresh Thai-only group with %s through the complete Catalogue transaction",
    async (_label, choiceNames, expectedChoiceIds) => {
      await seedRuntime();
      await seed({
        "users/staff": { role: "staff", active: true },
        "settings/toppingAvailability": { availability: {} },
        ...Object.fromEntries(
          defaultProducts.map((product) => [`products/${product.id}`, product]),
        ),
      });
      const staff = environment
        .authenticatedContext("staff", passwordToken)
        .firestore();
      const catalogue = await readPrivateOptionGroups(asFirestore(staff));
      const groupId = createStableCatalogueId(
        "group",
        "ทดสอบ UAT 2",
        catalogue.map((group) => group.id),
      );
      const existingChoiceIds = new Set(
        catalogue.flatMap((group) => group.choices.map((choice) => choice.id)),
      );
      const choices = choiceNames.map((name, index) => {
        const id = createStableCatalogueId("choice", name, existingChoiceIds);
        existingChoiceIds.add(id);
        return {
          id,
          name,
          active: true,
          displayOrder: index + 1,
          classification: "normal" as const,
          surcharge: 0,
          everUsed: false,
        };
      });
      const prepared = prepareOptionGroupSave({
        next: {
          id: groupId,
          displayName: "ทดสอบ UAT 2",
          active: true,
          displayOrder: 100,
          required: false,
          minSelections: 0,
          maxSelections: 1,
          allowDuplicates: false,
          pricingMode: "choice-surcharge",
          choices,
        },
        catalogue,
        products: defaultProducts,
      });
      const currentProjection = buildPublicProjection(
        defaultProducts,
        {},
        catalogue,
      );
      const projection = buildPublicProjection(
        defaultProducts,
        {},
        prepared.catalogue,
      );
      const writePlan = publicProjectionWritePlan(
        currentProjection,
        projection,
      );

      await runTransaction(staff, async (transaction) => {
        const controlRef = doc(
          staff,
          "publicProjectionControl",
          publicProjectionControlId,
        );
        const availabilityRef = doc(staff, "settings", "toppingAvailability");
        const groupRef = doc(staff, "optionGroups", prepared.group.id);
        await Promise.all([
          transaction.get(controlRef),
          transaction.get(availabilityRef),
          transaction.get(groupRef),
        ]);
        writePrivateOptionGroup(transaction, asFirestore(staff), prepared.group, undefined);
        writePlan.menuIds.forEach((id) =>
          transaction.set(
            doc(staff, "publicMenu", id),
            toFirestoreData(projection.menu[id]),
          ),
        );
        writePlan.optionGroupIds.forEach((id) =>
          transaction.set(
            doc(staff, "publicOptionGroups", id),
            toFirestoreData(projection.optionGroups[id]),
          ),
        );
        if (writePlan.updatePolicyAndControl) {
          transaction.set(
            doc(staff, "publicSettings", "customerRequestPolicy"),
            toFirestoreData(projection.requestPolicy),
          );
          transaction.set(controlRef, toFirestoreData(projection.control));
        }
      });

      expect(groupId).toBe("group-uat-2");
      expect(choices.map((choice) => choice.id)).toEqual(expectedChoiceIds);
      expect(writePlan).toEqual({
        menuIds: [],
        optionGroupIds: [groupId],
        updatePolicyAndControl: true,
        updatePromotions: false,
        updatePackagingPricing: false,
      });
      expect(
        (await getDoc(doc(staff, `optionGroups/${groupId}`))).exists(),
      ).toBe(true);
      for (const choiceId of expectedChoiceIds)
        expect(
          (
            await getDoc(
              doc(staff, `optionGroups/${groupId}/choices/${choiceId}`),
            )
          ).exists(),
        ).toBe(true);
    },
  );

  it("leaves no partial Catalogue documents when projection publication fails", async () => {
    await seed({
      "users/staff": { role: "staff", active: true },
    });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    const groupId = "group-atomic-failure";
    const choiceId = "choice-atomic-failure";
    const batch = writeBatch(staff);
    batch.set(doc(staff, `optionGroups/${groupId}`), {
      ...privateOptionGroup(groupId),
      displayName: "ทดสอบธุรกรรม",
    });
    batch.set(
      doc(staff, `optionGroups/${groupId}/choices/${choiceId}`),
      privateOptionChoice(choiceId, { name: "ทดสอบ" }),
    );
    batch.set(doc(staff, `publicOptionGroups/${groupId}`), {
      ...optionGroup("wrong-public-id", { public: true }),
      displayName: "ทดสอบธุรกรรม",
    });
    await assertFails(batch.commit());

    await environment.withSecurityRulesDisabled(async (context) => {
      const database = context.firestore();
      expect(
        (await getDoc(doc(database, `optionGroups/${groupId}`))).exists(),
      ).toBe(false);
      expect(
        (
          await getDoc(
            doc(database, `optionGroups/${groupId}/choices/${choiceId}`),
          )
        ).exists(),
      ).toBe(false);
      expect(
        (await getDoc(doc(database, `publicOptionGroups/${groupId}`))).exists(),
      ).toBe(false);
    });
  });

  it("detects a direct Staff-created 51st Choice instead of reconstructing a partial catalogue", async () => {
    await seed({
      "users/staff": { role: "staff", active: true },
    });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    const groupPath = "optionGroups/direct-overflow";
    const choiceIds = Array.from(
      { length: 51 },
      (_, index) => `choice-${String(index).padStart(2, "0")}`,
    );
    const batch = writeBatch(staff);
    batch.set(doc(staff, groupPath), privateOptionGroup("direct-overflow"));
    choiceIds.forEach((choiceId, index) =>
      batch.set(
        doc(staff, groupPath, "choices", choiceId),
        privateOptionChoice(choiceId, { displayOrder: index }),
      ),
    );

    await assertSucceeds(batch.commit());
    const directRead = await getDocs(
      query(collection(staff, groupPath, "choices"), limit(51)),
    );
    expect(directRead.size).toBe(51);
    await expect(readPrivateOptionGroups(asFirestore(staff))).rejects.toThrow(
      "Option group direct-overflow exceeds the maximum of 50 choices.",
    );
  });

  it("fails closed when runtime control is missing, malformed, or disabled", async () => {
    const customer = environment
      .authenticatedContext("customer-a", anonymousToken)
      .firestore();
    await seedRuntime();
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "settings/customerOrdering"), {
        schemaVersion: 1,
        enabled: true,
      });
    });
    await assertFails(writeCustomerRequest(asFirestore(customer), request("a")));
    await environment.clearFirestore();
    await seedRuntime(false);
    await assertFails(writeCustomerRequest(asFirestore(customer), request("b")));
    await environment.clearFirestore();
    await seed({
      "publicSettings/customerRequestPolicy": {
        schemaVersion: 2,
        fingerprint: "wp4-test",
        productLimits: {
          "plain-greek": {
            minimum: 0,
            maximum: 0,
            allowedIds: [],
            allowedLabels: [],
          },
        },
      },
      "publicProjectionControl/current": {
        schemaVersion: 2,
        fingerprint: "wp4-test",
      },
    });
    await assertFails(writeCustomerRequest(asFirestore(customer), request("c")));
  });

  it("makes normalized creation atomic and rejects missing item or summary writes", async () => {
    await seedRuntime();
    const customer = environment
      .authenticatedContext("customer-a", anonymousToken)
      .firestore();
    const value = request("partial");
    const { parent, itemDocuments, groups } = normalizedRequestParts(value);
    const missingItem = writeBatch(customer);
    missingItem.set(doc(customer, "customerOrderRequests/partial"), {
      ...parent,
      submittedAt: serverTimestamp(),
    });
    groups.forEach((entry) =>
      missingItem.set(
        doc(customer, `customerOrderRequests/partial/itemGroups/${entry.id}`),
        entry.value,
      ),
    );
    await assertFails(missingItem.commit());

    const missingSummary = writeBatch(customer);
    missingSummary.set(doc(customer, "customerOrderRequests/partial"), {
      ...parent,
      submittedAt: serverTimestamp(),
    });
    itemDocuments.forEach((entry) =>
      missingSummary.set(
        doc(customer, `customerOrderRequests/partial/items/${entry.id}`),
        entry.value,
      ),
    );
    await assertFails(missingSummary.commit());
    await environment.withSecurityRulesDisabled(async (context) => {
      const snapshot = await getDoc(
        doc(context.firestore(), "customerOrderRequests/partial"),
      );
      expect(snapshot.exists()).toBe(false);
    });
  });

  it("allows exact owned child gets but denies enumeration, cross-owner access, and mutation", async () => {
    await seedRuntime();
    await seed({ "users/staff": { role: "staff", active: true } });
    const customer = environment
      .authenticatedContext("customer-a", anonymousToken)
      .firestore();
    const other = environment
      .authenticatedContext("customer-b", anonymousToken)
      .firestore();
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    await assertFails(
      getDoc(doc(customer, "customerOrderRequests/not-created-yet")),
    );
    await assertSucceeds(writeCustomerRequest(asFirestore(customer), request("owned")));
    const itemRef = doc(customer, "customerOrderRequests/owned/items/00");
    await assertSucceeds(getDoc(itemRef));
    await assertFails(
      getDocs(
        query(
          collection(customer, "customerOrderRequests/owned/items"),
          limit(12),
        ),
      ),
    );
    await assertFails(
      getDoc(doc(other, "customerOrderRequests/owned/items/00")),
    );
    await assertFails(setDoc(itemRef, { changed: true }));
    await assertFails(deleteDoc(itemRef));
    await assertFails(
      setDoc(doc(customer, "customerOrderRequests/owned"), { changed: true }),
    );
    await assertFails(deleteDoc(doc(customer, "customerOrderRequests/owned")));
    await assertSucceeds(
      getDocs(
        query(
          collection(staff, "customerOrderRequests/owned/items"),
          limit(12),
        ),
      ),
    );
  });

  it("keeps owned status reads and Staff processing available while disabled", async () => {
    await seedRuntime(false);
    await seed({
      "users/staff": { role: "staff", active: true },
      "customerOrderRequests/request-a": storedRequest(),
    });
    const customer = environment
      .authenticatedContext("customer-a", anonymousToken)
      .firestore();
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    await assertSucceeds(
      getDoc(doc(customer, "customerOrderRequests/request-a")),
    );
    await assertSucceeds(
      setDoc(doc(staff, "customerOrderRequests/request-a"), {
        ...storedRequest(),
        status: rejectedByShop,
        rejectionReason: "ทดสอบ",
        rejectedAt: "2026-07-14T00:01:00.000Z",
        updatedAt: "2026-07-14T00:01:00.000Z",
      }),
    );
    await assertSucceeds(setDoc(doc(staff, "orders/20260714-001"), order()));
  });

  it.each([
    ["unknown top-level field", { unsupported: true }],
    ["wrong schema", { schemaVersion: 1 }],
    ["retry mismatch", { retryId: "other" }],
    ["fractional count", { itemCount: 1.5 }],
    ["negative total", { total: -1 }],
    ["over total", { total: 5001, subtotal: 5001 }],
  ])("rejects %s", async (_label, overrides) => {
    await seedRuntime();
    const customer = environment
      .authenticatedContext("customer-a", anonymousToken)
      .firestore();
    await assertFails(
      writeCustomerRequest(
        asFirestore(customer),
        request("request-a", "customer-a", overrides),
      ),
    );
  });

  it("enforces 12 lines, 10 per line, and 30 total units", async () => {
    await seedRuntime();
    const customer = environment
      .authenticatedContext("customer-a", anonymousToken)
      .firestore();
    const twelve = Array.from({ length: 12 }, (_, index) =>
      item(`line-${index}`),
    );
    await assertSucceeds(
      writeCustomerRequest(
        asFirestore(customer),
        request("twelve", "customer-a", {
          items: twelve,
          itemCount: 12,
          subtotal: 708,
          total: 708,
        }),
      ),
    );
    const thirteen = [...twelve, item("line-13")];
    await assertFails(
      writeCustomerRequest(
        asFirestore(customer),
        request("thirteen", "customer-a", {
          items: thirteen,
          itemCount: 13,
          subtotal: 767,
          total: 767,
        }),
      ),
    );
    await assertSucceeds(
      writeCustomerRequest(
        asFirestore(customer),
        request("ten", "customer-a", {
          items: [item("line", { quantity: 10, lineTotal: 590 })],
          itemCount: 10,
          subtotal: 590,
          total: 590,
        }),
      ),
    );
    await assertFails(
      writeCustomerRequest(
        asFirestore(customer),
        request("eleven", "customer-a", {
          items: [item("line", { quantity: 11, lineTotal: 649 })],
          itemCount: 11,
          subtotal: 649,
          total: 649,
        }),
      ),
    );
    await assertFails(
      writeCustomerRequest(
        asFirestore(customer),
        request("thirty-one", "customer-a", {
          items: [
            item("a", { quantity: 10, lineTotal: 590 }),
            item("b", { quantity: 10, lineTotal: 590 }),
            item("c", { quantity: 10, lineTotal: 590 }),
            item("d", { quantity: 1 }),
          ],
          itemCount: 31,
          subtotal: 1829,
          total: 1829,
        }),
      ),
    );
  });

  it("accepts the granola selection emitted by the Customer UI", async () => {
    await seedRuntime();
    const product = defaultProducts.find(
      (entry) => entry.id === "apple-ohlala",
    )!;
    const selected = product.granolaOptions[2];
    const selectedOptions = customerOptionLabels(product, [selected]);
    await seed({
      "publicSettings/customerRequestPolicy": {
        schemaVersion: 2,
        fingerprint: "wp4-granola-ui",
        productLimits: {
          [product.id]: {
            minimum: 1,
            maximum: 1,
            allowedIds: product.granolaOptions,
            allowedLabels: customerOptionLabels(
              product,
              product.granolaOptions,
            ),
          },
        },
      },
      "publicProjectionControl/current": {
        schemaVersion: 2,
        fingerprint: "wp4-granola-ui",
        menuIds: [product.id],
      },
    });
    const customer = environment
      .authenticatedContext("customer-a", anonymousToken)
      .firestore();
    await assertSucceeds(
      writeCustomerRequest(
        asFirestore(customer),
        request("granola-ui", "customer-a", {
          items: [
            item("granola-line", {
              productId: product.id,
              productName: product.name,
              basePrice: 69,
              selectedOptions,
              selectedOptionIds: [selected],
              unitPrice: 69,
              priceBreakdown: {
                basePrice: 69,
                premiumIncludedSurcharge: 0,
                extraToppingCharges: 0,
                unitPrice: 69,
              },
              lineTotal: 69,
            }),
          ],
          subtotal: 69,
          total: 69,
        }),
      ),
    );
  });

  it("rejects nested unknown fields, fractional money, oversized options, and forged product limits", async () => {
    await seedRuntime();
    const customer = environment
      .authenticatedContext("customer-a", anonymousToken)
      .firestore();
    const probes = [
      item("a", { unknown: true }),
      item("a", { unitPrice: 59.5, lineTotal: 59.5 }),
      item("a", {
        selectedOptionIds: Array(11).fill("x"),
        selectedOptions: Array(11).fill("x"),
      }),
      item("a", { selectedOptionIds: ["x"], selectedOptions: ["x"] }),
    ];
    for (const [index, probe] of probes.entries())
      await assertFails(
        writeCustomerRequest(
          asFirestore(customer),
          request(`probe-${index}`, "customer-a", { items: [probe] }),
        ),
      );
  });

  it("rejects forged ownership and all customer-controlled Staff writes", async () => {
    await seedRuntime();
    const customer = environment
      .authenticatedContext("customer-a", anonymousToken)
      .firestore();
    await assertFails(
      writeCustomerRequest(asFirestore(customer), request("forged", "customer-b")),
    );
    await assertFails(setDoc(doc(customer, "orders/x"), order({ id: "x" })));
    await assertFails(
      setDoc(doc(customer, "users/customer-a"), {
        role: "staff",
        active: true,
      }),
    );
    await assertFails(
      setDoc(doc(customer, "publicSettings/customerOrdering"), {
        enabled: true,
      }),
    );
  });

  it("requires exact Staff authorization and bounded list queries", async () => {
    await seed({
      "users/staff": { role: "staff", active: true },
      "users/inactive": { role: "staff", active: false },
    });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    const inactive = environment
      .authenticatedContext("inactive", passwordToken)
      .firestore();
    await assertSucceeds(
      getDocs(query(collection(staff, "orders"), limit(250))),
    );
    await assertFails(getDocs(collection(staff, "orders")));
    await assertFails(getDocs(query(collection(staff, "orders"), limit(251))));
    await assertFails(getDocs(query(collection(inactive, "orders"), limit(1))));
    await assertFails(
      setDoc(doc(staff, "users/staff"), { role: "staff", active: false }),
    );
  });

  it("allows exact public product writes but rejects private projection fields", async () => {
    await seed({ "users/staff": { role: "staff", active: true } });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    await assertSucceeds(
      setDoc(doc(staff, "publicMenu/plain-greek"), publicProduct()),
    );
    await assertFails(
      setDoc(doc(staff, "publicMenu/plain-greek"), {
        ...publicProduct(),
        channelPrices: { Lineman: 99 },
      }),
    );
  });

  it("requires request-policy and projection-control fingerprints to change atomically", async () => {
    await seedRuntime();
    await seed({ "users/staff": { role: "staff", active: true } });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    const batch = writeBatch(staff);
    batch.set(doc(staff, "publicSettings/customerRequestPolicy"), {
      schemaVersion: 2,
      fingerprint: "wp4-next",
      productLimits: {
        "plain-greek": {
          minimum: 0,
          maximum: 0,
          allowedIds: [],
          allowedLabels: [],
        },
      },
    });
    batch.set(doc(staff, "publicProjectionControl/current"), {
      schemaVersion: 2,
      fingerprint: "wp4-next",
      menuIds: ["plain-greek"],
    });
    await assertSucceeds(batch.commit());
    await assertFails(
      setDoc(doc(staff, "publicSettings/customerRequestPolicy"), {
        schemaVersion: 2,
        fingerprint: "wp4-standalone",
        productLimits: {},
      }),
    );
  });

  it("accepts matching V3 policy/control reads and rejects an atomic downgrade to V2", async () => {
    await seedRuntime();
    await seed({ "users/staff": { role: "staff", active: true } });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    const customer = environment
      .authenticatedContext("customer-a", anonymousToken)
      .firestore();
    const upgrade = writeBatch(staff);
    upgrade.set(doc(staff, "publicSettings/customerRequestPolicy"), {
      schemaVersion: 3,
      fingerprint: "cc3-test",
      productLimits: {
        "plain-greek": {
          minimum: 0,
          maximum: 0,
          allowedIds: [],
          allowedLabels: [],
          groups: [],
        },
      },
    });
    upgrade.set(doc(staff, "publicProjectionControl/current"), {
      schemaVersion: 3,
      fingerprint: "cc3-test",
      menuIds: ["plain-greek"],
      optionGroupIds: ["granola-flavour", "toppings"],
    });
    await assertSucceeds(upgrade.commit());
    await assertSucceeds(writeCustomerRequest(asFirestore(customer), request("request-v3")));

    const downgrade = writeBatch(staff);
    downgrade.set(doc(staff, "publicSettings/customerRequestPolicy"), {
      schemaVersion: 2,
      fingerprint: "wp4-downgrade",
      productLimits: {
        "plain-greek": {
          minimum: 0,
          maximum: 0,
          allowedIds: [],
          allowedLabels: [],
        },
      },
    });
    downgrade.set(doc(staff, "publicProjectionControl/current"), {
      schemaVersion: 2,
      fingerprint: "wp4-downgrade",
      menuIds: ["plain-greek"],
    });
    await assertFails(downgrade.commit());
  });

  it("preserves Staff order validation and immutable request snapshots", async () => {
    await seed({
      "users/staff": { role: "staff", active: true },
      "customerOrderRequests/request-a": storedRequest(),
    });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    await assertSucceeds(setDoc(doc(staff, "orders/20260714-001"), order()));
    await assertFails(
      setDoc(
        doc(staff, "orders/invalid"),
        order({ id: "invalid", items: [], total: -1 }),
      ),
    );
    await assertSucceeds(
      setDoc(doc(staff, "customerOrderRequests/request-a"), {
        ...storedRequest(),
        status: acceptedByShop,
        confirmedOrderId: "20260714-001",
        queueNumber: "Q001",
        paymentMethod: "สด",
        paymentMethods: ["สด"],
        linePaymentMethods: { "line-1": "สด" },
        confirmedAt: "2026-07-14T00:01:00.000Z",
        updatedAt: "2026-07-14T00:01:00.000Z",
      }),
    );
    await seed({ "customerOrderRequests/request-a": storedRequest() });
    await assertFails(
      setDoc(doc(staff, "customerOrderRequests/request-a"), {
        ...storedRequest(),
        customerName: "เปลี่ยน",
        status: rejectedByShop,
        rejectedAt: "2026-07-14T00:01:00.000Z",
        updatedAt: "2026-07-14T00:01:00.000Z",
      }),
    );
  });

  it("allows any active Staff to atomically disable and denies public-only changes", async () => {
    await seedRuntime(true);
    await seed({ "users/staff": { role: "staff", active: true } });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    const changeId = "disable-change";
    const batch = writeBatch(staff);
    batch.set(doc(staff, "settings/customerOrdering"), {
      schemaVersion: 1,
      enabled: false,
      message: "ปิดชั่วคราว",
      reason: "เหตุฉุกเฉิน",
      updatedAt: serverTimestamp(),
      updatedBy: "staff",
      changeId,
      disabledAt: serverTimestamp(),
    });
    batch.set(doc(staff, "publicSettings/customerOrdering"), {
      schemaVersion: 1,
      enabled: false,
      message: "ปิดชั่วคราว",
      updatedAt: serverTimestamp(),
      changeId,
    });
    batch.set(doc(staff, `customerOrderingAuditEvents/${changeId}`), {
      eventType: "control_change",
      controlSchemaVersion: 1,
      previousState: "enabled",
      newState: "disabled",
      actorUid: "staff",
      reason: "เหตุฉุกเฉิน",
      occurredAt: serverTimestamp(),
      changeId,
    });
    await assertSucceeds(batch.commit());
    await assertFails(
      setDoc(doc(staff, "publicSettings/customerOrdering"), {
        schemaVersion: 1,
        enabled: true,
        message: "",
        updatedAt: serverTimestamp(),
        changeId: "public-only",
      }),
    );
  });

  it("requires the server-controlled capability to re-enable", async () => {
    await seedRuntime(false);
    await seed({
      "users/staff": { role: "staff", active: true },
      "users/capable": {
        role: "staff",
        active: true,
        canManageCustomerOrdering: true,
      },
    });
    const applyEnable = (uid: string) => {
      const database = environment
        .authenticatedContext(uid, passwordToken)
        .firestore();
      const changeId = `enable-${uid}`;
      const batch = writeBatch(database);
      batch.set(doc(database, "settings/customerOrdering"), {
        schemaVersion: 1,
        enabled: true,
        message: "",
        reason: "ตรวจสอบแล้ว",
        updatedAt: serverTimestamp(),
        updatedBy: uid,
        changeId,
        disabledAt: null,
      });
      batch.set(doc(database, "publicSettings/customerOrdering"), {
        schemaVersion: 1,
        enabled: true,
        message: "",
        updatedAt: serverTimestamp(),
        changeId,
      });
      batch.set(doc(database, `customerOrderingAuditEvents/${changeId}`), {
        eventType: "control_change",
        controlSchemaVersion: 1,
        previousState: "disabled",
        newState: "enabled",
        actorUid: uid,
        reason: "ตรวจสอบแล้ว",
        occurredAt: serverTimestamp(),
        changeId,
      });
      return batch.commit();
    };
    await assertFails(applyEnable("staff"));
    await assertSucceeds(applyEnable("capable"));
  });
});

describe("product_images Staff-only image storage", () => {
  const validImage = (uid = "staff") => ({
    dataUrl: `data:image/webp;base64,${"A".repeat(100)}`,
    mimeType: "image/webp",
    width: 400,
    height: 400,
    updatedAt: "2026-12-26T12:00:00.000Z",
    updatedBy: uid,
  });

  it("allows authorized Staff to create, read, list, update, and delete valid images", async () => {
    await seed({ "users/staff": { role: "staff", active: true } });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    const ref = doc(staff, "product_images/apple-ohlala");

    await assertSucceeds(setDoc(ref, validImage("staff")));
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(
      getDocs(query(collection(staff, "product_images"), limit(100))),
    );
    await assertSucceeds(
      setDoc(ref, {
        ...validImage("staff"),
        dataUrl: `data:image/jpeg;base64,${"B".repeat(120)}`,
        mimeType: "image/jpeg",
      }),
    );
    await assertSucceeds(deleteDoc(ref));
  });

  it("rejects oversized data URLs, mismatched mime prefixes, bad dimensions, and forged updatedBy", async () => {
    await seed({ "users/staff": { role: "staff", active: true } });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    const ref = doc(staff, "product_images/apple-ohlala");

    await assertFails(
      setDoc(ref, {
        ...validImage("staff"),
        dataUrl: `data:image/webp;base64,${"A".repeat(140_000)}`,
      }),
    );
    await assertFails(
      setDoc(ref, {
        ...validImage("staff"),
        mimeType: "image/jpeg",
      }),
    );
    await assertFails(
      setDoc(ref, {
        ...validImage("staff"),
        width: 401,
      }),
    );
    await assertFails(setDoc(ref, validImage("someone-else")));
  });

  it("denies Anonymous Customers and unauthorized users from reading or writing product_images", async () => {
    await seed({
      "users/staff": { role: "staff", active: true },
      "product_images/apple-ohlala": validImage("staff"),
    });
    const anon = environment
      .authenticatedContext("anon-1", anonymousToken)
      .firestore();
    const outsider = environment
      .authenticatedContext("outsider", passwordToken)
      .firestore();

    await assertFails(getDoc(doc(anon, "product_images/apple-ohlala")));
    await assertFails(
      setDoc(doc(anon, "product_images/apple-ohlala"), validImage("anon-1")),
    );
    await assertFails(deleteDoc(doc(anon, "product_images/apple-ohlala")));

    await assertFails(getDoc(doc(outsider, "product_images/apple-ohlala")));
    await assertFails(
      setDoc(
        doc(outsider, "product_images/apple-ohlala"),
        validImage("outsider"),
      ),
    );
  });
});

describe("Promotional discounts & packagingPricing publicSettings + item promo snapshots", () => {
  const validPromotions = () => ({
    schemaVersion: 1,
    storePromotion: {
      enabled: true,
      type: "percent",
      value: 10,
      applyToToppings: false,
      scheduleMode: "manual",
    },
    productOverrides: {},
    choiceOverrides: {},
  });

  const validPackagingPricing = (walkInQr = 5) => ({
    schemaVersion: 1,
    walkInQr,
  });

  it("enforces schema and permissions on publicSettings/promotions", async () => {
    await seed({ "users/staff": { role: "staff", active: true } });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    const anon = environment
      .authenticatedContext("anon-1", anonymousToken)
      .firestore();
    const outsider = environment
      .authenticatedContext("outsider", passwordToken)
      .firestore();
    const ref = doc(staff, "publicSettings/promotions");

    await assertSucceeds(setDoc(ref, validPromotions()));
    await assertSucceeds(
      setDoc(ref, {
        schemaVersion: 1,
        storePromotion: null,
        productOverrides: {},
        choiceOverrides: {},
      }),
    );
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(getDoc(doc(anon, "publicSettings/promotions")));

    await assertFails(
      setDoc(doc(anon, "publicSettings/promotions"), validPromotions()),
    );
    await assertFails(
      setDoc(doc(outsider, "publicSettings/promotions"), validPromotions()),
    );
    await assertFails(deleteDoc(ref));

    await assertFails(
      setDoc(ref, {
        ...validPromotions(),
        schemaVersion: 2,
      }),
    );
    await assertFails(
      setDoc(ref, {
        schemaVersion: 1,
        storePromotion: null,
        productOverrides: {},
      }),
    );
    await assertFails(
      setDoc(ref, {
        ...validPromotions(),
        lineman: { type: "percent", value: 15 },
      }),
    );
  });

  it("enforces schema and permissions on publicSettings/packagingPricing", async () => {
    await seed({ "users/staff": { role: "staff", active: true } });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    const anon = environment
      .authenticatedContext("anon-1", anonymousToken)
      .firestore();
    const outsider = environment
      .authenticatedContext("outsider", passwordToken)
      .firestore();
    const ref = doc(staff, "publicSettings/packagingPricing");

    await assertSucceeds(setDoc(ref, validPackagingPricing(5)));
    await assertSucceeds(setDoc(ref, validPackagingPricing(0)));
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(getDoc(doc(anon, "publicSettings/packagingPricing")));

    await assertFails(
      setDoc(
        doc(anon, "publicSettings/packagingPricing"),
        validPackagingPricing(5),
      ),
    );
    await assertFails(
      setDoc(
        doc(outsider, "publicSettings/packagingPricing"),
        validPackagingPricing(5),
      ),
    );
    await assertFails(deleteDoc(ref));

    await assertFails(setDoc(ref, validPackagingPricing(-1)));
    await assertFails(
      setDoc(ref, {
        schemaVersion: 1,
        walkInQr: 5.5,
      }),
    );
    await assertFails(
      setDoc(ref, {
        schemaVersion: 1,
        walkInQr: 5,
        lineman: 10,
      }),
    );
    await assertFails(
      setDoc(ref, {
        schemaVersion: 2,
        walkInQr: 5,
      }),
    );
  });

  it("accepts legacy and valid discounted customerOrderRequest items while rejecting forged promo math", async () => {
    await seedRuntime(true);
    const anon = environment
      .authenticatedContext("customer-a", anonymousToken)
      .firestore();

    await assertSucceeds(
      writeCustomerRequest(asFirestore(anon), request("req-legacy", "customer-a")),
    );

    const discountedItem = item("line-1", {
      basePrice: 53,
      unitPrice: 53,
      priceBreakdown: {
        basePrice: 53,
        premiumIncludedSurcharge: 0,
        extraToppingCharges: 0,
        unitPrice: 53,
      },
      lineTotal: 53,
      originalUnitPrice: 59,
      discountAmount: 6,
      finalUnitPrice: 53,
      appliedPromotion: {
        source: "store_default",
        type: "percent",
        value: 10,
        channel: "walkInQr",
      },
    });

    await assertSucceeds(
      writeCustomerRequest(
        asFirestore(anon),
        request("req-discounted", "customer-a", {
          items: [discountedItem],
          subtotal: 53,
          total: 53,
        }),
      ),
    );

    await assertFails(
      writeCustomerRequest(
        asFirestore(anon),
        request("req-bad-math", "customer-a", {
          items: [{ ...discountedItem, discountAmount: 5 }],
          subtotal: 53,
          total: 53,
        }),
      ),
    );

    await assertFails(
      writeCustomerRequest(
        asFirestore(anon),
        request("req-bad-unit-price", "customer-a", {
          items: [{ ...discountedItem, finalUnitPrice: 54 }],
          subtotal: 53,
          total: 53,
        }),
      ),
    );

    const { appliedPromotion: _omitted, ...partialPromoItem } = discountedItem;
    void _omitted;
    await assertFails(
      writeCustomerRequest(
        asFirestore(anon),
        request("req-partial-promo", "customer-a", {
          items: [partialPromoItem],
          subtotal: 53,
          total: 53,
        }),
      ),
    );

    await assertFails(
      writeCustomerRequest(
        asFirestore(anon),
        request("req-bad-channel", "customer-a", {
          items: [
            {
              ...discountedItem,
              appliedPromotion: {
                source: "store_default",
                type: "percent",
                value: 10,
                channel: "lineman",
              },
            },
          ],
          subtotal: 53,
          total: 53,
        }),
      ),
    );

    await assertFails(
      writeCustomerRequest(
        asFirestore(anon),
        request("req-bad-source", "customer-a", {
          items: [
            {
              ...discountedItem,
              appliedPromotion: {
                source: "hack",
                type: "percent",
                value: 10,
                channel: "walkInQr",
              },
            },
          ],
          subtotal: 53,
          total: 53,
        }),
      ),
    );
  });

  it("allows Staff to store optional disabledSource on products while denying Anonymous Customers", async () => {
    await seed({ "users/staff": { role: "staff", active: true } });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    const anon = environment
      .authenticatedContext("anon-1", anonymousToken)
      .firestore();

    await assertSucceeds(
      setDoc(doc(staff, "products/plain-greek"), {
        id: "plain-greek",
        name: "Plain Greek",
        active: false,
        disabledSource: "menu",
      }),
    );
    await assertSucceeds(
      setDoc(doc(staff, "products/plain-greek"), {
        id: "plain-greek",
        name: "Plain Greek",
        active: false,
        disabledSource: "availability",
      }),
    );
    await assertFails(
      setDoc(doc(anon, "products/plain-greek"), {
        id: "plain-greek",
        name: "Plain Greek",
        active: true,
        disabledSource: null,
      }),
    );
  });
});

describe("Expenses & Purchase Tracking collections (staff-only, soft-delete, bounded lists)", () => {
  const validCategory = (uid = "staff", overrides: Record<string, unknown> = {}) => ({
    id: "cat-ing",
    name: "วัตถุดิบ",
    codePrefix: "ING",
    active: true,
    createdAt: "2026-12-28T01:00:00.000Z",
    updatedAt: "2026-12-28T01:00:00.000Z",
    createdBy: uid,
    updatedBy: uid,
    ...overrides,
  });

  const validItem = (uid = "staff", overrides: Record<string, unknown> = {}) => ({
    id: "item-ing-001",
    code: "ING-001",
    name: "นมสดพาสเจอร์ไรส์",
    categoryId: "cat-ing",
    defaultUnit: "แกลลอน",
    active: true,
    createdAt: "2026-12-28T01:00:00.000Z",
    updatedAt: "2026-12-28T01:00:00.000Z",
    createdBy: uid,
    updatedBy: uid,
    ...overrides,
  });

  const validEntry = (uid = "staff", overrides: Record<string, unknown> = {}) => ({
    id: "exp-001",
    date: "2026-12-28",
    itemId: "item-ing-001",
    itemCodeSnapshot: "ING-001",
    itemNameSnapshot: "นมสดพาสเจอร์ไรส์",
    categoryId: "cat-ing",
    quantity: 2,
    unit: "แกลลอน",
    unitPrice: 215,
    totalPrice: 430,
    inputMode: "total",
    note: "รอบเช้า",
    active: true,
    createdAt: "2026-12-28T01:00:00.000Z",
    updatedAt: "2026-12-28T01:00:00.000Z",
    createdBy: uid,
    updatedBy: uid,
    ...overrides,
  });

  it("allows authorized Staff CRUD, exact repo queries, and soft delete/restore while denying hard deletes", async () => {
    await seed({
      "users/staff": { role: "staff", active: true },
      "users/staff-2": { role: "staff", active: true },
    });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    const staff2 = environment
      .authenticatedContext("staff-2", passwordToken)
      .firestore();

    const catRef = doc(staff, "expense_categories/cat-ing");
    const itemRef = doc(staff, "expense_items/item-ing-001");
    const entryRef = doc(staff, "expense_entries/exp-001");

    // Create + get
    await assertSucceeds(setDoc(catRef, validCategory("staff")));
    await assertSucceeds(setDoc(itemRef, validItem("staff")));
    await assertSucceeds(setDoc(entryRef, validEntry("staff")));
    await assertSucceeds(getDoc(catRef));
    await assertSucceeds(getDoc(itemRef));
    await assertSucceeds(getDoc(entryRef));

    // Exact bounded single-field queries used by expenseRepository.ts
    await assertSucceeds(
      getDocs(query(collection(staff, "expense_categories"), limit(100))),
    );
    await assertSucceeds(
      getDocs(query(collection(staff, "expense_items"), limit(500))),
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(staff, "expense_entries"),
          orderBy("date", "desc"),
          limit(30),
        ),
      ),
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(staff, "expense_entries"),
          where("date", ">=", "2026-12-01"),
          where("date", "<=", "2026-12-31"),
          orderBy("date", "desc"),
          limit(1000),
        ),
      ),
    );

    // Optional note omitted is allowed on create
    await assertSucceeds(
      setDoc(
        doc(staff, "expense_entries/exp-no-note"),
        (() => {
          const data = validEntry("staff", { id: "exp-no-note" }) as Record<string, unknown>;
          delete data.note;
          return data;
        })(),
      ),
    );

    // Update & soft delete by second authorized staff preserving immutable audit fields
    await assertSucceeds(
      setDoc(
        doc(staff2, "expense_entries/exp-001"),
        validEntry("staff", {
          active: false,
          updatedAt: "2026-12-28T02:00:00.000Z",
          updatedBy: "staff-2",
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(staff2, "expense_entries/exp-001"),
        validEntry("staff", {
          active: true,
          updatedAt: "2026-12-28T02:01:00.000Z",
          updatedBy: "staff-2",
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(staff2, "expense_categories/cat-ing"),
        validCategory("staff", {
          active: false,
          updatedAt: "2026-12-28T02:00:00.000Z",
          updatedBy: "staff-2",
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(staff2, "expense_items/item-ing-001"),
        validItem("staff", {
          active: false,
          updatedAt: "2026-12-28T02:00:00.000Z",
          updatedBy: "staff-2",
        }),
      ),
    );

    // Hard delete denied on all 3 collections
    await assertFails(deleteDoc(catRef));
    await assertFails(deleteDoc(itemRef));
    await assertFails(deleteDoc(entryRef));
  });

  it("denies unauthenticated, anonymous, non-staff, and inactive staff callers across all 3 expense collections", async () => {
    await seed({
      "users/staff": { role: "staff", active: true },
      "users/inactive": { role: "staff", active: false },
      "expense_categories/cat-ing": validCategory("staff"),
      "expense_items/item-ing-001": validItem("staff"),
      "expense_entries/exp-001": validEntry("staff"),
    });
    const unauth = environment.unauthenticatedContext().firestore();
    const anon = environment
      .authenticatedContext("anon-1", anonymousToken)
      .firestore();
    const outsider = environment
      .authenticatedContext("outsider", passwordToken)
      .firestore();
    const inactive = environment
      .authenticatedContext("inactive", passwordToken)
      .firestore();

    for (const [ctx, uid] of [
      [unauth, "unauth"],
      [anon, "anon-1"],
      [outsider, "outsider"],
      [inactive, "inactive"],
    ] as const) {
      await assertFails(getDoc(doc(ctx, "expense_categories/cat-ing")));
      await assertFails(getDoc(doc(ctx, "expense_items/item-ing-001")));
      await assertFails(getDoc(doc(ctx, "expense_entries/exp-001")));
      await assertFails(
        getDocs(query(collection(ctx, "expense_categories"), limit(10))),
      );
      await assertFails(
        getDocs(query(collection(ctx, "expense_items"), limit(10))),
      );
      await assertFails(
        getDocs(query(collection(ctx, "expense_entries"), limit(10))),
      );
      await assertFails(
        setDoc(doc(ctx, "expense_categories/cat-bad"), validCategory(uid, { id: "cat-bad" })),
      );
      await assertFails(
        setDoc(doc(ctx, "expense_items/item-bad"), validItem(uid, { id: "item-bad" })),
      );
      await assertFails(
        setDoc(doc(ctx, "expense_entries/exp-bad"), validEntry(uid, { id: "exp-bad" })),
      );
    }
  });

  it("denies oversized/unbounded list queries and invalid schemas/fields/audit mutations", async () => {
    await seed({
      "users/staff": { role: "staff", active: true },
      "expense_categories/cat-ing": validCategory("staff"),
      "expense_items/item-ing-001": validItem("staff"),
      "expense_entries/exp-001": validEntry("staff"),
    });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();

    // Oversized & unbounded lists denied
    await assertFails(getDocs(collection(staff, "expense_categories")));
    await assertFails(
      getDocs(query(collection(staff, "expense_categories"), limit(101))),
    );
    await assertFails(getDocs(collection(staff, "expense_items")));
    await assertFails(
      getDocs(query(collection(staff, "expense_items"), limit(501))),
    );
    await assertFails(getDocs(collection(staff, "expense_entries")));
    await assertFails(
      getDocs(query(collection(staff, "expense_entries"), limit(1001))),
    );

    // Category validations
    await assertFails(
      setDoc(
        doc(staff, "expense_categories/cat-bad-prefix"),
        validCategory("staff", { id: "cat-bad-prefix", codePrefix: "ing" }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "expense_categories/cat-extra"),
        validCategory("staff", { id: "cat-extra", extra: true }),
      ),
    );

    // Item validations (lowercase SKU, whitespace-wrapped SKU, forged createdBy)
    await assertFails(
      setDoc(
        doc(staff, "expense_items/item-lower"),
        validItem("staff", { id: "item-lower", code: "ing-002" }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "expense_items/item-space"),
        validItem("staff", { id: "item-space", code: " ING-002 " }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "expense_items/item-spoof"),
        validItem("other-uid", { id: "item-spoof", updatedBy: "staff" }),
      ),
    );

    // Entry validations (zero quantity, negative price, bad date, bad inputMode, extra key, long note)
    await assertFails(
      setDoc(
        doc(staff, "expense_entries/exp-zero-qty"),
        validEntry("staff", { id: "exp-zero-qty", quantity: 0 }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "expense_entries/exp-neg-unit"),
        validEntry("staff", { id: "exp-neg-unit", unitPrice: -1 }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "expense_entries/exp-neg-total"),
        validEntry("staff", { id: "exp-neg-total", totalPrice: -0.01 }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "expense_entries/exp-bad-date"),
        validEntry("staff", { id: "exp-bad-date", date: "28-12-2026" }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "expense_entries/exp-bad-mode"),
        validEntry("staff", { id: "exp-bad-mode", inputMode: "guess" }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "expense_entries/exp-extra"),
        validEntry("staff", { id: "exp-extra", hack: 1 }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "expense_entries/exp-long-note"),
        validEntry("staff", { id: "exp-long-note", note: "ก".repeat(301) }),
      ),
    );

    // Immutable createdBy / createdAt mutation on update denied
    await assertFails(
      setDoc(
        doc(staff, "expense_entries/exp-001"),
        validEntry("staff", { createdAt: "2026-12-29T00:00:00.000Z" }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "expense_entries/exp-001"),
        validEntry("staff", { createdBy: "someone-else" }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "expense_entries/exp-001"),
        validEntry("staff", { updatedBy: "someone-else" }),
      ),
    );
  });
});

describe("PR-R1 expression headroom, schema parity, and hardened validation", () => {
  const fullAssignment = (index: number) => ({
    groupId: `grp-${index}`,
    choiceIds: Array.from({ length: 10 }, (_, j) => `c${j}`),
    required: true,
    minSelections: 1,
    maxSelections: 5,
  });

  const basePublicProduct = (overrides: Record<string, unknown> = {}) => ({
    ...publicProduct(),
    premiumToppingIds: [],
    ...overrides,
  });

  it("evaluates 10/10 full optionGroupAssignments within Firestore expression limits and enforces assignment constraints", async () => {
    await seed({ "users/staff": { role: "staff", active: true } });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();

    await assertSucceeds(
      setDoc(
        doc(staff, "publicMenu/full-5"),
        basePublicProduct({
          id: "full-5",
          optionMode: "toppings",
          includedToppings: 3,
          maxSelectedOptions: 10,
          optionGroupAssignments: Array.from({ length: 5 }, (_, i) =>
            fullAssignment(i),
          ),
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(staff, "publicMenu/full-6"),
        basePublicProduct({
          id: "full-6",
          optionMode: "toppings",
          includedToppings: 3,
          maxSelectedOptions: 10,
          optionGroupAssignments: Array.from({ length: 6 }, (_, i) =>
            fullAssignment(i),
          ),
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(staff, "publicMenu/full-10"),
        basePublicProduct({
          id: "full-10",
          active: false,
          disabledSource: "menu",
          optionMode: "toppings",
          includedToppings: 3,
          maxSelectedOptions: 10,
          optionGroupAssignments: Array.from({ length: 10 }, (_, i) =>
            fullAssignment(i),
          ),
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "publicMenu/full-11"),
        basePublicProduct({
          id: "full-11",
          optionGroupAssignments: Array.from({ length: 11 }, (_, i) =>
            fullAssignment(i),
          ),
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "publicMenu/bad-key"),
        basePublicProduct({
          id: "bad-key",
          optionGroupAssignments: [{ ...fullAssignment(0), extra: true }],
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "publicMenu/bad-range"),
        basePublicProduct({
          id: "bad-range",
          optionGroupAssignments: [
            { ...fullAssignment(0), minSelections: 6, maxSelections: 5 },
          ],
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "publicMenu/tier2-bad-key"),
        basePublicProduct({
          id: "tier2-bad-key",
          optionMode: "toppings",
          includedToppings: 3,
          maxSelectedOptions: 10,
          optionGroupAssignments: Array.from({ length: 10 }, (_, i) =>
            i === 9 ? { ...fullAssignment(i), extra: true } : fullAssignment(i),
          ),
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "publicMenu/tier2-bad-range"),
        basePublicProduct({
          id: "tier2-bad-range",
          optionMode: "toppings",
          includedToppings: 3,
          maxSelectedOptions: 10,
          optionGroupAssignments: Array.from({ length: 10 }, (_, i) =>
            i === 9
              ? { ...fullAssignment(i), minSelections: 6, maxSelections: 5 }
              : fullAssignment(i),
          ),
        }),
      ),
    );
  });

  it("enforces publicMenu disabledSource, money, name length, and legacy topping count parity", async () => {
    await seed({ "users/staff": { role: "staff", active: true } });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();

    await assertSucceeds(
      setDoc(
        doc(staff, "publicMenu/discontinued"),
        basePublicProduct({
          id: "discontinued",
          active: false,
          disabledSource: "menu",
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(staff, "publicMenu/soldout"),
        basePublicProduct({
          id: "soldout",
          active: false,
          disabledSource: "availability",
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "publicMenu/active-with-source"),
        basePublicProduct({
          id: "active-with-source",
          active: true,
          disabledSource: "menu",
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "publicMenu/invalid-source"),
        basePublicProduct({
          id: "invalid-source",
          active: false,
          disabledSource: "other",
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "publicMenu/float-price"),
        basePublicProduct({ id: "float-price", storefrontPrice: 59.5 }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "publicMenu/over-price"),
        basePublicProduct({ id: "over-price", storefrontPrice: 5001 }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "publicMenu/neg-extra"),
        basePublicProduct({ id: "neg-extra", extraNormalPrice: -5 }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "publicMenu/empty-name"),
        basePublicProduct({ id: "empty-name", name: "" }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "publicMenu/long-name"),
        basePublicProduct({ id: "long-name", name: "ก".repeat(121) }),
      ),
    );

    // Legacy optionMode: "toppings" with includedToppings: 3
    await assertSucceeds(
      setDoc(
        doc(staff, "publicMenu/legacy-assigned"),
        basePublicProduct({
          id: "legacy-assigned",
          optionMode: "toppings",
          includedToppings: 3,
          maxSelectedOptions: 2,
          optionGroupAssignments: [{ groupId: "sauce" }],
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(staff, "publicMenu/legacy-archived-group"),
        basePublicProduct({
          id: "legacy-archived-group",
          optionMode: "toppings",
          includedToppings: 3,
          maxSelectedOptions: 0,
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "publicMenu/legacy-invalid-range"),
        basePublicProduct({
          id: "legacy-invalid-range",
          optionMode: "toppings",
          includedToppings: 3,
          maxSelectedOptions: 2,
        }),
      ),
    );
  });

  it("rejects forged priceBreakdown math and basePrice mismatch while allowing max 12-line batch", async () => {
    await seedRuntime(true);
    const allowedIds = Array.from({ length: 10 }, (_, i) => `o${i}`);
    const allowedLabels = Array.from({ length: 10 }, (_, i) => `L${i}`);
    await seed({
      "publicSettings/customerRequestPolicy": {
        schemaVersion: 3,
        fingerprint: "fp-max",
        productLimits: {
          "plain-greek": {
            minimum: 0,
            maximum: 10,
            allowedIds,
            allowedLabels,
          },
        },
      },
      "publicProjectionControl/current": {
        schemaVersion: 3,
        fingerprint: "fp-max",
        menuIds: ["plain-greek"],
        optionGroupIds: ["toppings"],
      },
    });
    const anon = environment
      .authenticatedContext("customer-a", anonymousToken)
      .firestore();

    await assertFails(
      writeCustomerRequest(
        asFirestore(anon),
        request("req-bad-breakdown", "customer-a", {
          items: [
            item("line-1", {
              basePrice: 123,
              unitPrice: 0,
              lineTotal: 0,
              priceBreakdown: {
                basePrice: 123,
                premiumIncludedSurcharge: 456,
                extraToppingCharges: 789,
                unitPrice: 0,
              },
            }),
          ],
          subtotal: 0,
          total: 0,
        }),
      ),
    );
    await assertFails(
      writeCustomerRequest(
        asFirestore(anon),
        request("req-base-mismatch", "customer-a", {
          items: [
            item("line-1", {
              basePrice: 59,
              unitPrice: 53,
              lineTotal: 53,
              priceBreakdown: {
                basePrice: 53,
                premiumIncludedSurcharge: 0,
                extraToppingCharges: 0,
                unitPrice: 53,
              },
            }),
          ],
          subtotal: 53,
          total: 53,
        }),
      ),
    );

    const maxItems = Array.from({ length: 12 }, (_, i) =>
      item(`line-${i}`, {
        basePrice: 90,
        selectedOptions: allowedLabels,
        selectedOptionIds: allowedIds,
        quantity: 2,
        unitPrice: 100,
        priceBreakdown: {
          basePrice: 90,
          premiumIncludedSurcharge: 5,
          extraToppingCharges: 0,
          unitPrice: 95,
        },
        lineTotal: 200,
        toppingPackaging: "separated",
        toppingPackagingLabel: "แยกท็อปปิ้ง",
        packagingSurchargePerUnit: 5,
        packagingSurchargeTotal: 10,
        originalUnitPrice: 110,
        discountAmount: 10,
        finalUnitPrice: 100,
        appliedPromotion: {
          source: "store_default",
          type: "fixed_baht",
          value: 10,
          channel: "walkInQr",
        },
      }),
    );
    await assertSucceeds(
      writeCustomerRequest(
        asFirestore(anon),
        request("req-max-12", "customer-a", {
          items: maxItems,
          subtotal: 2400,
          total: 2400,
          itemCount: 24,
        }),
      ),
    );
  });

  it("validates publicSettings/promotions storePromotion schema against private leaks and bad bounds", async () => {
    await seed({ "users/staff": { role: "staff", active: true } });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();
    const ref = doc(staff, "publicSettings/promotions");
    const baseStore = {
      enabled: true,
      type: "percent",
      value: 10,
      scheduleMode: "manual",
      applyToToppings: false,
    };

    await assertSucceeds(
      setDoc(ref, {
        schemaVersion: 1,
        storePromotion: baseStore,
        productOverrides: {},
        choiceOverrides: {},
      }),
    );
    await assertSucceeds(
      setDoc(ref, {
        schemaVersion: 1,
        storePromotion: {
          ...baseStore,
          type: "fixed_baht",
          value: 20,
          scheduleMode: "date_range",
          startDate: "2026-12-01",
          endDate: "2026-12-31",
        },
        productOverrides: {},
        choiceOverrides: {},
      }),
    );

    const badStores = [
      { ...baseStore, lineman: { type: "percent", value: 15 } },
      { ...baseStore, grab: { type: "percent", value: 15 } },
      { ...baseStore, updatedAt: "2026-12-30T00:00:00.000Z" },
      { ...baseStore, channels: {} },
      { ...baseStore, scheduleMode: "date_range" },
      {
        ...baseStore,
        scheduleMode: "date_range",
        startDate: "2026-12-31",
        endDate: "2026-12-01",
      },
      { ...baseStore, type: "fixed_baht", value: 5001 },
      { ...baseStore, type: "percent", value: 100 },
      { ...baseStore, type: "percent", value: 0 },
    ];
    for (const storePromotion of badStores) {
      await assertFails(
        setDoc(ref, {
          schemaVersion: 1,
          storePromotion,
          productOverrides: {},
          choiceOverrides: {},
        }),
      );
    }
  });

  it("hardens staff confirmation payment validation, order queueNumber immutability, counters, and settings list bounds", async () => {
    await seed({
      "users/staff": { role: "staff", active: true },
      "customerOrderRequests/req-confirm": storedRequest("req-confirm"),
      "orders/20260714-001": order(),
      "counters/2026-07-14": { lastSequence: 1 },
      "settings/promotions": { storePromotion: { enabled: false } },
    });
    const staff = environment
      .authenticatedContext("staff", passwordToken)
      .firestore();

    const confirmPayload = (overrides: Record<string, unknown>) => ({
      ...storedRequest("req-confirm"),
      status: acceptedByShop,
      confirmedOrderId: "20260714-001",
      queueNumber: "Q001",
      paymentMethod: "สด",
      paymentMethods: ["สด"],
      linePaymentMethods: { "line-1": "สด" },
      confirmedAt: "2026-07-14T00:01:00.000Z",
      updatedAt: "2026-07-14T00:01:00.000Z",
      ...overrides,
    });
    await assertFails(
      setDoc(
        doc(staff, "customerOrderRequests/req-confirm"),
        confirmPayload({ paymentMethods: [] }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "customerOrderRequests/req-confirm"),
        confirmPayload({ paymentMethods: ["Platform"] }),
      ),
    );
    await assertFails(
      setDoc(
        doc(staff, "customerOrderRequests/req-confirm"),
        confirmPayload({ linePaymentMethods: {} }),
      ),
    );

    await assertFails(
      setDoc(
        doc(staff, "orders/20260714-001"),
        order({ queueNumber: "Q002" }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(staff, "orders/20260714-001"),
        order({ status: "completed", customerName: "ลูกค้าแก้ไข" }),
      ),
    );

    await assertSucceeds(
      getDocs(query(collection(staff, "counters"), limit(100))),
    );
    await assertFails(getDocs(collection(staff, "counters")));
    await assertFails(
      getDocs(query(collection(staff, "counters"), limit(101))),
    );
    await assertSucceeds(
      setDoc(doc(staff, "counters/2026-07-15"), { lastSequence: 0 }),
    );
    await assertFails(
      setDoc(doc(staff, "counters/2026-07-15"), { lastSequence: -1 }),
    );
    await assertFails(
      setDoc(doc(staff, "counters/2026-07-15"), { lastSequence: 1.5 }),
    );

    await assertSucceeds(getDoc(doc(staff, "settings/promotions")));
    await assertFails(getDocs(query(collection(staff, "settings"), limit(1))));
  });
});
