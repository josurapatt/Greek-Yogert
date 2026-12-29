import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  startAfter,
  where,
  type Firestore,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { toFirestoreData } from "../firestoreData";
import { businessDate } from "../lib";
import {
  isDuplicateSkuCode,
  isValidIsoDate,
  MAX_EXPENSE_PRICE,
  MAX_EXPENSE_QUANTITY,
  normalizeCategoryPrefix,
  normalizeSkuCode,
  roundCurrency,
  roundQuantity,
  sortEntriesDesc,
  validateCategoryPrefix,
  validateSkuCode,
} from "./expenseMath";
import type {
  ExpenseCategory,
  ExpenseCategoryInput,
  ExpenseEntry,
  ExpenseEntryInput,
  ExpenseItem,
  ExpenseItemInput,
  ExpensePageResult,
  ExpenseReportQueryResult,
} from "./types";

export const EXPENSE_CATEGORIES_COLLECTION = "expense_categories";
export const EXPENSE_ITEMS_COLLECTION = "expense_items";
export const EXPENSE_ENTRIES_COLLECTION = "expense_entries";

export const EXPENSE_CATEGORIES_LIMIT = 100;
export const EXPENSE_ITEMS_LIMIT = 500;
export const EXPENSE_ENTRIES_PAGE_SIZE = 30;
export const EXPENSE_REPORT_ENTRIES_LIMIT = 1000;
const MAX_EMPTY_PAGE_ADVANCES = 5;

const DEMO_CATEGORIES_KEY = "gym-exp-categories-v1";
const DEMO_ITEMS_KEY = "gym-exp-items-v1";
const DEMO_ENTRIES_KEY = "gym-exp-entries-v1";

export const STARTER_EXPENSE_CATEGORIES: Array<{
  id: string;
  name: string;
  codePrefix: string;
}> = [
  { id: "cat-ing", name: "วัตถุดิบ", codePrefix: "ING" },
  { id: "cat-pkg", name: "บรรจุภัณฑ์", codePrefix: "PKG" },
  { id: "cat-utl", name: "ค่าน้ำ-ค่าไฟ", codePrefix: "UTL" },
  { id: "cat-ops", name: "ค่าแก๊ส-น้ำมัน", codePrefix: "OPS" },
  { id: "cat-mkt", name: "ค่าโฆษณา & อื่นๆ", codePrefix: "MKT" },
];

function shiftIsoDate(baseDate: string, deltaDays: number): string {
  const [y, m, d] = baseDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const ry = dt.getUTCFullYear();
  const rm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const rd = String(dt.getUTCDate()).padStart(2, "0");
  return `${ry}-${rm}-${rd}`;
}

function generateId(prefix: string): string {
  const randomPart =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${randomPart}`;
}

function createDemoSeedData(): {
  categories: ExpenseCategory[];
  items: ExpenseItem[];
  entries: ExpenseEntry[];
} {
  const today = businessDate();
  const nowIso = new Date().toISOString();
  const uid = "demo-user";

  const categories: ExpenseCategory[] = STARTER_EXPENSE_CATEGORIES.map((c) => ({
    ...c,
    active: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: uid,
    updatedBy: uid,
  }));

  const items: ExpenseItem[] = [
    {
      id: "item-ing-001",
      code: "ING-001",
      name: "นมสดพาสเจอร์ไรส์ (แกลลอน 5 ลิตร)",
      categoryId: "cat-ing",
      defaultUnit: "แกลลอน",
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: uid,
      updatedBy: uid,
    },
    {
      id: "item-ing-002",
      code: "ING-002",
      name: "น้ำผึ้งดอกลำไย",
      categoryId: "cat-ing",
      defaultUnit: "ขวด",
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: uid,
      updatedBy: uid,
    },
    {
      id: "item-ing-003",
      code: "ING-003",
      name: "สตรอว์เบอร์รีสด",
      categoryId: "cat-ing",
      defaultUnit: "กก.",
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: uid,
      updatedBy: uid,
    },
    {
      id: "item-ing-004",
      code: "ING-004",
      name: "กราโนล่าอบกรอบ",
      categoryId: "cat-ing",
      defaultUnit: "ถุง",
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: uid,
      updatedBy: uid,
    },
    {
      id: "item-pkg-001",
      code: "PKG-001",
      name: "ถ้วยกรีกโยเกิร์ต 200g พร้อมฝา",
      categoryId: "cat-pkg",
      defaultUnit: "แพ็ค",
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: uid,
      updatedBy: uid,
    },
    {
      id: "item-pkg-002",
      code: "PKG-002",
      name: "ถุงกระดาษหูหิ้ว & ช้อน",
      categoryId: "cat-pkg",
      defaultUnit: "แพ็ค",
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: uid,
      updatedBy: uid,
    },
    {
      id: "item-utl-001",
      code: "UTL-001",
      name: "ค่าไฟฟ้าร้าน",
      categoryId: "cat-utl",
      defaultUnit: "เดือน",
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: uid,
      updatedBy: uid,
    },
    {
      id: "item-mkt-001",
      code: "MKT-001",
      name: "โฆษณา LINE MAN / Grab",
      categoryId: "cat-mkt",
      defaultUnit: "แคมเปญ",
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: uid,
      updatedBy: uid,
    },
  ];

  const entries: ExpenseEntry[] = [
    {
      id: "exp-demo-01",
      date: today,
      itemId: "item-ing-001",
      itemCodeSnapshot: "ING-001",
      itemNameSnapshot: "นมสดพาสเจอร์ไรส์ (แกลลอน 5 ลิตร)",
      categoryId: "cat-ing",
      quantity: 4,
      unit: "แกลลอน",
      unitPrice: 215,
      totalPrice: 860,
      inputMode: "unit",
      note: "สั่งเพิ่มรอบเช้า",
      active: true,
      createdAt: `${today}T02:00:00.000Z`,
      updatedAt: `${today}T02:00:00.000Z`,
      createdBy: uid,
      updatedBy: uid,
    },
    {
      id: "exp-demo-02",
      date: today,
      itemId: "item-ing-003",
      itemCodeSnapshot: "ING-003",
      itemNameSnapshot: "สตรอว์เบอร์รีสด",
      categoryId: "cat-ing",
      quantity: 2,
      unit: "กก.",
      unitPrice: 240,
      totalPrice: 480,
      inputMode: "total",
      note: "ตลาดสดตอนเช้า",
      active: true,
      createdAt: `${today}T02:30:00.000Z`,
      updatedAt: `${today}T02:30:00.000Z`,
      createdBy: uid,
      updatedBy: uid,
    },
    {
      id: "exp-demo-03",
      date: shiftIsoDate(today, -1),
      itemId: "item-pkg-001",
      itemCodeSnapshot: "PKG-001",
      itemNameSnapshot: "ถ้วยกรีกโยเกิร์ต 200g พร้อมฝา",
      categoryId: "cat-pkg",
      quantity: 3,
      unit: "แพ็ค",
      unitPrice: 180,
      totalPrice: 540,
      inputMode: "unit",
      note: "แพ็ค 50 ใบ",
      active: true,
      createdAt: `${shiftIsoDate(today, -1)}T04:00:00.000Z`,
      updatedAt: `${shiftIsoDate(today, -1)}T04:00:00.000Z`,
      createdBy: uid,
      updatedBy: uid,
    },
    {
      id: "exp-demo-04",
      date: shiftIsoDate(today, -1),
      itemId: "item-ing-001",
      itemCodeSnapshot: "ING-001",
      itemNameSnapshot: "นมสดพาสเจอร์ไรส์ (แกลลอน 5 ลิตร)",
      categoryId: "cat-ing",
      quantity: 3,
      unit: "แกลลอน",
      unitPrice: 210,
      totalPrice: 630,
      inputMode: "total",
      note: "รอบทำกรีกเย็น",
      active: true,
      createdAt: `${shiftIsoDate(today, -1)}T05:00:00.000Z`,
      updatedAt: `${shiftIsoDate(today, -1)}T05:00:00.000Z`,
      createdBy: uid,
      updatedBy: uid,
    },
    {
      id: "exp-demo-05",
      date: shiftIsoDate(today, -2),
      itemId: "item-ing-004",
      itemCodeSnapshot: "ING-004",
      itemNameSnapshot: "กราโนล่าอบกรอบ",
      categoryId: "cat-ing",
      quantity: 5,
      unit: "ถุง",
      unitPrice: 120,
      totalPrice: 600,
      inputMode: "unit",
      note: "",
      active: true,
      createdAt: `${shiftIsoDate(today, -2)}T03:00:00.000Z`,
      updatedAt: `${shiftIsoDate(today, -2)}T03:00:00.000Z`,
      createdBy: uid,
      updatedBy: uid,
    },
    {
      id: "exp-demo-06",
      date: shiftIsoDate(today, -3),
      itemId: "item-ing-002",
      itemCodeSnapshot: "ING-002",
      itemNameSnapshot: "น้ำผึ้งดอกลำไย",
      categoryId: "cat-ing",
      quantity: 2,
      unit: "ขวด",
      unitPrice: 195,
      totalPrice: 390,
      inputMode: "total",
      note: "ขวด 1 กก.",
      active: true,
      createdAt: `${shiftIsoDate(today, -3)}T06:00:00.000Z`,
      updatedAt: `${shiftIsoDate(today, -3)}T06:00:00.000Z`,
      createdBy: uid,
      updatedBy: uid,
    },
    {
      id: "exp-demo-07",
      date: shiftIsoDate(today, -4),
      itemId: "item-pkg-002",
      itemCodeSnapshot: "PKG-002",
      itemNameSnapshot: "ถุงกระดาษหูหิ้ว & ช้อน",
      categoryId: "cat-pkg",
      quantity: 2,
      unit: "แพ็ค",
      unitPrice: 135,
      totalPrice: 270,
      inputMode: "total",
      note: "",
      active: true,
      createdAt: `${shiftIsoDate(today, -4)}T06:00:00.000Z`,
      updatedAt: `${shiftIsoDate(today, -4)}T06:00:00.000Z`,
      createdBy: uid,
      updatedBy: uid,
    },
    {
      id: "exp-demo-08",
      date: shiftIsoDate(today, -5),
      itemId: "item-ing-003",
      itemCodeSnapshot: "ING-003",
      itemNameSnapshot: "สตรอว์เบอร์รีสด",
      categoryId: "cat-ing",
      quantity: 1.5,
      unit: "กก.",
      unitPrice: 260,
      totalPrice: 390,
      inputMode: "total",
      note: "เกรดพรีเมียม",
      active: true,
      createdAt: `${shiftIsoDate(today, -5)}T03:00:00.000Z`,
      updatedAt: `${shiftIsoDate(today, -5)}T03:00:00.000Z`,
      createdBy: uid,
      updatedBy: uid,
    },
    {
      id: "exp-demo-09",
      date: shiftIsoDate(today, -6),
      itemId: "item-mkt-001",
      itemCodeSnapshot: "MKT-001",
      itemNameSnapshot: "โฆษณา LINE MAN / Grab",
      categoryId: "cat-mkt",
      quantity: 1,
      unit: "แคมเปญ",
      unitPrice: 500,
      totalPrice: 500,
      inputMode: "total",
      note: "บูสต์โปรเดือนนี้",
      active: true,
      createdAt: `${shiftIsoDate(today, -6)}T09:00:00.000Z`,
      updatedAt: `${shiftIsoDate(today, -6)}T09:00:00.000Z`,
      createdBy: uid,
      updatedBy: uid,
    },
    {
      id: "exp-demo-10",
      date: shiftIsoDate(today, -10),
      itemId: "item-utl-001",
      itemCodeSnapshot: "UTL-001",
      itemNameSnapshot: "ค่าไฟฟ้าร้าน",
      categoryId: "cat-utl",
      quantity: 1,
      unit: "เดือน",
      unitPrice: 2850,
      totalPrice: 2850,
      inputMode: "total",
      note: "บิลค่าไฟประจำเดือน",
      active: true,
      createdAt: `${shiftIsoDate(today, -10)}T08:00:00.000Z`,
      updatedAt: `${shiftIsoDate(today, -10)}T08:00:00.000Z`,
      createdBy: uid,
      updatedBy: uid,
    },
  ];

  return { categories, items, entries };
}

function readDemoStore<T>(key: string, fallback: () => T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as T[];
    }
  } catch {
    // Fall back to fresh seed data if storage is unavailable or corrupted.
  }
  const seeded = fallback();
  try {
    localStorage.setItem(key, JSON.stringify(seeded));
  } catch {
    // Ignore storage quota errors in restricted browsers.
  }
  return seeded;
}

function ensureDemoSeed(): {
  categories: ExpenseCategory[];
  items: ExpenseItem[];
  entries: ExpenseEntry[];
} {
  let cachedSeed: ReturnType<typeof createDemoSeedData> | null = null;
  const getSeed = () => {
    if (!cachedSeed) cachedSeed = createDemoSeedData();
    return cachedSeed;
  };
  return {
    categories: readDemoStore(DEMO_CATEGORIES_KEY, () => getSeed().categories),
    items: readDemoStore(DEMO_ITEMS_KEY, () => getSeed().items),
    entries: readDemoStore(DEMO_ENTRIES_KEY, () => getSeed().entries),
  };
}

function writeDemoStore<T>(key: string, rows: T[]) {
  try {
    localStorage.setItem(key, JSON.stringify(rows));
  } catch {
    // Ignore storage quota errors.
  }
}

export function formatExpenseError(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  if (code === "permission-denied") {
    return "ไม่มีสิทธิ์เข้าถึงข้อมูลรายจ่าย (permission-denied) กรุณาตรวจสอบสิทธิ์บัญชีพนักงานหรือติดต่อผู้ดูแลระบบ";
  }
  if (code === "unavailable" || (typeof navigator !== "undefined" && !navigator.onLine)) {
    return "ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่";
  }
  if (code === "deadline-exceeded") {
    return "การเชื่อมต่อใช้เวลานานเกินไป กรุณาลองใหม่อีกครั้ง";
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return "เกิดข้อผิดพลาดในการจัดการข้อมูลรายจ่าย";
}

function sortCategories(rows: ExpenseCategory[]): ExpenseCategory[] {
  return [...rows].sort((a, b) => {
    if (a.codePrefix !== b.codePrefix) return a.codePrefix.localeCompare(b.codePrefix);
    return a.name.localeCompare(b.name, "th");
  });
}

function sortItems(rows: ExpenseItem[]): ExpenseItem[] {
  return [...rows].sort((a, b) => a.code.localeCompare(b.code));
}

export async function loadExpenseCategories(
  firestore: Firestore | null,
): Promise<ExpenseCategory[]> {
  if (!firestore) {
    return sortCategories(ensureDemoSeed().categories);
  }
  const snapshot = await getDocs(
    query(
      collection(firestore, EXPENSE_CATEGORIES_COLLECTION),
      limit(EXPENSE_CATEGORIES_LIMIT),
    ),
  );
  return sortCategories(snapshot.docs.map((entry) => entry.data() as ExpenseCategory));
}

export async function loadExpenseItems(
  firestore: Firestore | null,
): Promise<ExpenseItem[]> {
  if (!firestore) {
    return sortItems(ensureDemoSeed().items);
  }
  const snapshot = await getDocs(
    query(
      collection(firestore, EXPENSE_ITEMS_COLLECTION),
      limit(EXPENSE_ITEMS_LIMIT),
    ),
  );
  return sortItems(snapshot.docs.map((entry) => entry.data() as ExpenseItem));
}

export async function loadExpenseEntriesPage(
  firestore: Firestore | null,
  options: { cursor?: unknown | null; pageSize?: number } = {},
): Promise<ExpensePageResult> {
  const pageSize = Math.min(
    EXPENSE_ENTRIES_PAGE_SIZE,
    Math.max(1, options.pageSize ?? EXPENSE_ENTRIES_PAGE_SIZE),
  );

  if (!firestore) {
    const activeEntries = sortEntriesDesc(
      ensureDemoSeed().entries.filter((entry) => entry.active !== false),
    );
    const offset =
      typeof options.cursor === "number" && options.cursor >= 0
        ? options.cursor
        : 0;
    const slice = activeEntries.slice(offset, offset + pageSize);
    const nextOffset = offset + slice.length;
    const hasMore = nextOffset < activeEntries.length;
    return {
      entries: slice,
      cursor: hasMore ? nextOffset : null,
      hasMore,
      scannedCount: slice.length,
    };
  }

  let currentCursor = (options.cursor as QueryDocumentSnapshot | null | undefined) ?? null;
  const collected: ExpenseEntry[] = [];
  let hasMore = false;
  let scannedCount = 0;

  for (let attempt = 0; attempt < MAX_EMPTY_PAGE_ADVANCES; attempt += 1) {
    const constraints: QueryConstraint[] = [orderBy("date", "desc")];
    if (currentCursor) constraints.push(startAfter(currentCursor));
    constraints.push(limit(pageSize));

    const snapshot = await getDocs(
      query(collection(firestore, EXPENSE_ENTRIES_COLLECTION), ...constraints),
    );
    scannedCount += snapshot.size;

    const docs = snapshot.docs;
    for (const d of docs) {
      const data = d.data() as ExpenseEntry;
      if (data.active !== false) {
        collected.push(data);
      }
    }

    currentCursor = docs.length ? docs[docs.length - 1] : currentCursor;
    hasMore = snapshot.size === pageSize;

    if (collected.length > 0 || !hasMore) break;
  }

  return {
    entries: sortEntriesDesc(collected),
    cursor: hasMore ? currentCursor : null,
    hasMore,
    scannedCount,
  };
}

export async function loadExpenseEntriesInRange(
  firestore: Firestore | null,
  startDate: string,
  endDate: string,
): Promise<ExpenseReportQueryResult> {
  if (!firestore) {
    const active = sortEntriesDesc(
      ensureDemoSeed().entries.filter(
        (entry) =>
          entry.active !== false &&
          entry.date >= startDate &&
          entry.date <= endDate,
      ),
    );
    return {
      entries: active.slice(0, EXPENSE_REPORT_ENTRIES_LIMIT),
      truncated: active.length > EXPENSE_REPORT_ENTRIES_LIMIT,
    };
  }

  const snapshot = await getDocs(
    query(
      collection(firestore, EXPENSE_ENTRIES_COLLECTION),
      where("date", ">=", startDate),
      where("date", "<=", endDate),
      orderBy("date", "desc"),
      limit(EXPENSE_REPORT_ENTRIES_LIMIT),
    ),
  );

  const active = sortEntriesDesc(
    snapshot.docs
      .map((entry) => entry.data() as ExpenseEntry)
      .filter((entry) => entry.active !== false),
  );

  return {
    entries: active,
    truncated: snapshot.size === EXPENSE_REPORT_ENTRIES_LIMIT,
  };
}

export async function saveExpenseCategory(
  firestore: Firestore | null,
  uid: string,
  input: ExpenseCategoryInput,
  existing?: ExpenseCategory,
): Promise<ExpenseCategory> {
  const name = input.name.trim();
  if (!name || name.length > 80) {
    throw new Error("ชื่อหมวดหมู่ต้องมี 1–80 ตัวอักษร");
  }
  const codePrefix = normalizeCategoryPrefix(input.codePrefix);
  const prefixError = validateCategoryPrefix(codePrefix);
  if (prefixError) throw new Error(prefixError);

  const nowIso = new Date().toISOString();
  const id = existing?.id ?? input.id ?? generateId("cat");
  const record: ExpenseCategory = {
    id,
    name,
    codePrefix,
    active: input.active ?? existing?.active ?? true,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
    createdBy: existing?.createdBy ?? uid,
    updatedBy: uid,
  };

  if (!firestore) {
    const current = ensureDemoSeed().categories;
    const next = existing
      ? current.map((cat) => (cat.id === id ? record : cat))
      : [...current, record];
    writeDemoStore(DEMO_CATEGORIES_KEY, next);
    return record;
  }

  await setDoc(
    doc(firestore, EXPENSE_CATEGORIES_COLLECTION, id),
    toFirestoreData(record),
  );
  return record;
}

export async function seedStarterExpenseCategories(
  firestore: Firestore | null,
  uid: string,
): Promise<ExpenseCategory[]> {
  const existing = await loadExpenseCategories(firestore);
  if (existing.length > 0) return existing;

  const created: ExpenseCategory[] = [];
  for (const starter of STARTER_EXPENSE_CATEGORIES) {
    const cat = await saveExpenseCategory(firestore, uid, {
      id: starter.id,
      name: starter.name,
      codePrefix: starter.codePrefix,
      active: true,
    });
    created.push(cat);
  }
  return sortCategories(created);
}

export async function toggleExpenseCategoryActive(
  firestore: Firestore | null,
  uid: string,
  category: ExpenseCategory,
  active: boolean,
): Promise<ExpenseCategory> {
  return saveExpenseCategory(
    firestore,
    uid,
    {
      name: category.name,
      codePrefix: category.codePrefix,
      active,
    },
    category,
  );
}

export async function saveExpenseItem(
  firestore: Firestore | null,
  uid: string,
  input: ExpenseItemInput,
  allItems: ExpenseItem[],
  existing?: ExpenseItem,
): Promise<ExpenseItem> {
  const code = normalizeSkuCode(input.code);
  const codeError = validateSkuCode(code);
  if (codeError) throw new Error(codeError);

  if (isDuplicateSkuCode(code, allItems, existing?.id)) {
    throw new Error(`รหัสสินค้า "${code}" ถูกใช้งานแล้ว กรุณาใช้รหัสอื่น`);
  }

  const name = input.name.trim();
  if (!name || name.length > 120) {
    throw new Error("ชื่อสินค้าต้องมี 1–120 ตัวอักษร");
  }
  const categoryId = input.categoryId.trim();
  if (!categoryId || categoryId.length > 128) {
    throw new Error("กรุณาเลือกหมวดหมู่");
  }
  const defaultUnit = input.defaultUnit.trim();
  if (!defaultUnit || defaultUnit.length > 30) {
    throw new Error("หน่วยเริ่มต้นต้องมี 1–30 ตัวอักษร");
  }

  const nowIso = new Date().toISOString();
  const id = existing?.id ?? input.id ?? generateId("item");
  const record: ExpenseItem = {
    id,
    code,
    name,
    categoryId,
    defaultUnit,
    active: input.active ?? existing?.active ?? true,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
    createdBy: existing?.createdBy ?? uid,
    updatedBy: uid,
  };

  if (!firestore) {
    const current = ensureDemoSeed().items;
    const next = existing
      ? current.map((item) => (item.id === id ? record : item))
      : [...current, record];
    writeDemoStore(DEMO_ITEMS_KEY, next);
    return record;
  }

  await setDoc(
    doc(firestore, EXPENSE_ITEMS_COLLECTION, id),
    toFirestoreData(record),
  );
  return record;
}

export async function toggleExpenseItemActive(
  firestore: Firestore | null,
  uid: string,
  item: ExpenseItem,
  active: boolean,
  allItems: ExpenseItem[],
): Promise<ExpenseItem> {
  return saveExpenseItem(
    firestore,
    uid,
    {
      code: item.code,
      name: item.name,
      categoryId: item.categoryId,
      defaultUnit: item.defaultUnit,
      active,
    },
    allItems,
    item,
  );
}

export async function saveExpenseEntry(
  firestore: Firestore | null,
  uid: string,
  input: ExpenseEntryInput,
  existing?: ExpenseEntry,
): Promise<ExpenseEntry> {
  if (!isValidIsoDate(input.date)) {
    throw new Error("รูปแบบวันที่ไม่ถูกต้อง (YYYY-MM-DD)");
  }
  const itemId = input.itemId.trim();
  const itemCodeSnapshot = normalizeSkuCode(input.itemCodeSnapshot);
  const itemNameSnapshot = input.itemNameSnapshot.trim();
  const categoryId = input.categoryId.trim();
  const unit = input.unit.trim();
  const note = (input.note ?? "").trim();

  if (!itemId || !itemCodeSnapshot || !itemNameSnapshot || !categoryId) {
    throw new Error("กรุณาเลือกรหัสสินค้า");
  }
  if (!unit || unit.length > 30) {
    throw new Error("หน่วยต้องมี 1–30 ตัวอักษร");
  }
  const roundedQty = roundQuantity(input.quantity);
  const roundedUnitPrice = roundCurrency(input.unitPrice);
  const roundedTotalPrice = roundCurrency(input.totalPrice);
  if (
    !Number.isFinite(input.quantity) ||
    roundedQty <= 0 ||
    roundedQty > MAX_EXPENSE_QUANTITY
  ) {
    throw new Error("จำนวนต้องมากกว่า 0 และไม่เกิน 1,000,000");
  }
  if (
    !Number.isFinite(input.unitPrice) ||
    roundedUnitPrice < 0 ||
    roundedUnitPrice > MAX_EXPENSE_PRICE
  ) {
    throw new Error("ราคาต่อหน่วยต้องอยู่ระหว่าง 0 ถึง 100,000,000");
  }
  if (
    !Number.isFinite(input.totalPrice) ||
    roundedTotalPrice < 0 ||
    roundedTotalPrice > MAX_EXPENSE_PRICE
  ) {
    throw new Error("ราคารวมต้องอยู่ระหว่าง 0 ถึง 100,000,000");
  }
  if (note.length > 300) {
    throw new Error("หมายเหตุต้องไม่เกิน 300 ตัวอักษร");
  }

  const nowIso = new Date().toISOString();
  const id = existing?.id ?? input.id ?? generateId("exp");
  const record: ExpenseEntry = {
    id,
    date: input.date,
    itemId,
    itemCodeSnapshot,
    itemNameSnapshot,
    categoryId,
    quantity: roundedQty,
    unit,
    unitPrice: roundedUnitPrice,
    totalPrice: roundedTotalPrice,
    inputMode: input.inputMode === "unit" ? "unit" : "total",
    note,
    active: input.active ?? existing?.active ?? true,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
    createdBy: existing?.createdBy ?? uid,
    updatedBy: uid,
  };

  if (!firestore) {
    const current = ensureDemoSeed().entries;
    const next = existing
      ? current.map((entry) => (entry.id === id ? record : entry))
      : [record, ...current];
    writeDemoStore(DEMO_ENTRIES_KEY, next);
    return record;
  }

  await setDoc(
    doc(firestore, EXPENSE_ENTRIES_COLLECTION, id),
    toFirestoreData(record),
  );
  return record;
}

export async function softDeleteExpenseEntry(
  firestore: Firestore | null,
  uid: string,
  entry: ExpenseEntry,
): Promise<ExpenseEntry> {
  return saveExpenseEntry(
    firestore,
    uid,
    {
      date: entry.date,
      itemId: entry.itemId,
      itemCodeSnapshot: entry.itemCodeSnapshot,
      itemNameSnapshot: entry.itemNameSnapshot,
      categoryId: entry.categoryId,
      quantity: entry.quantity,
      unit: entry.unit,
      unitPrice: entry.unitPrice,
      totalPrice: entry.totalPrice,
      inputMode: entry.inputMode,
      note: entry.note ?? "",
      active: false,
    },
    entry,
  );
}

export async function restoreExpenseEntry(
  firestore: Firestore | null,
  uid: string,
  entry: ExpenseEntry,
): Promise<ExpenseEntry> {
  return saveExpenseEntry(
    firestore,
    uid,
    {
      date: entry.date,
      itemId: entry.itemId,
      itemCodeSnapshot: entry.itemCodeSnapshot,
      itemNameSnapshot: entry.itemNameSnapshot,
      categoryId: entry.categoryId,
      quantity: entry.quantity,
      unit: entry.unit,
      unitPrice: entry.unitPrice,
      totalPrice: entry.totalPrice,
      inputMode: entry.inputMode,
      note: entry.note ?? "",
      active: true,
    },
    entry,
  );
}
