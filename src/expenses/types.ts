export type ExpenseInputMode = "total" | "unit";

export interface ExpenseCategory {
  id: string;
  name: string;
  codePrefix: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
}

export interface ExpenseItem {
  id: string;
  code: string;
  name: string;
  categoryId: string;
  defaultUnit: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
}

export interface ExpenseEntry {
  id: string;
  date: string; // YYYY-MM-DD (Asia/Bangkok)
  itemId: string;
  itemCodeSnapshot: string;
  itemNameSnapshot: string;
  categoryId: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalPrice: number;
  inputMode: ExpenseInputMode;
  note?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
}

export interface ExpenseCategoryInput {
  id?: string;
  name: string;
  codePrefix: string;
  active?: boolean;
}

export interface ExpenseItemInput {
  id?: string;
  code: string;
  name: string;
  categoryId: string;
  defaultUnit: string;
  active?: boolean;
}

export interface ExpenseEntryInput {
  id?: string;
  date: string;
  itemId: string;
  itemCodeSnapshot: string;
  itemNameSnapshot: string;
  categoryId: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalPrice: number;
  inputMode: ExpenseInputMode;
  note?: string;
  active?: boolean;
}

export interface ExpenseItemSummaryRow {
  itemId: string;
  code: string;
  name: string;
  categoryId: string;
  categoryName: string;
  entryCount: number;
  hasMixedUnits: boolean;
  units: Array<{ unit: string; quantity: number }>;
  totalQuantity: number | null;
  unitLabel: string;
  quantityDisplay: string;
  averageUnitPrice: number | null;
  totalSpend: number;
  entries: ExpenseEntry[];
}

export interface ExpenseCategorySummaryRow {
  categoryId: string;
  categoryName: string;
  codePrefix: string;
  entryCount: number;
  totalSpend: number;
  sharePercent: number;
}

export interface ExpensePageResult {
  entries: ExpenseEntry[];
  cursor: unknown | null;
  hasMore: boolean;
  scannedCount: number;
}

export interface ExpenseReportQueryResult {
  entries: ExpenseEntry[];
  truncated: boolean;
}

export interface ExpensePricingResult {
  valid: boolean;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  error?: string;
}
