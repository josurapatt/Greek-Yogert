import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultProducts } from "./data";
import { DEV_PIN } from "./devMode";
import { fallbackOptionGroups } from "./optionCatalogue";

const mocks = vi.hoisted(() => ({
  catalogueError: "",
  syncError: "",
  loading: false,
  importBackup: vi.fn(async () => undefined),
}));

vi.mock("./firebase", () => ({
  db: null,
  firebaseReady: false,
}));

vi.mock("./store", () => ({
  useAuth: () => ({ user: { email: "staff@example.com" } }),
  useData: () => ({
    products: defaultProducts,
    optionGroups: fallbackOptionGroups,
    catalogueError: mocks.catalogueError,
    syncError: mocks.syncError,
    loading: mocks.loading,
    orders: [],
    importBackup: mocks.importBackup,
  }),
}));

vi.mock("./components/CustomerOrderingOperationsPanel", () => ({
  default: () => null,
}));

import DevToolsPage from "./pages/DevToolsPage";

function openBackupTab() {
  render(
    <MemoryRouter initialEntries={["/dev"]}>
      <DevToolsPage />
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText("รหัส PIN 4 หลัก"), {
    target: { value: DEV_PIN },
  });
  fireEvent.click(screen.getByRole("button", { name: /ปลดล็อก/ }));
  fireEvent.click(
    screen.getByRole("tab", { name: "ข้อมูลถาวร (Backup/Restore)" }),
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
  mocks.catalogueError = "";
  mocks.syncError = "";
  mocks.loading = false;
  mocks.importBackup.mockClear();
  localStorage.clear();
  sessionStorage.clear();
});

describe("DevToolsPage backup and restore with optionGroups", () => {
  it("exports version 2 JSON containing optionGroups and choices", async () => {
    let exportedBlob: Blob | undefined;
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn((blob: Blob) => {
        exportedBlob = blob;
        return "blob:backup";
      }),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    openBackupTab();
    fireEvent.click(screen.getByRole("button", { name: /ดาวน์โหลด JSON/ }));

    await waitFor(() =>
      expect(screen.getByText("สำรองข้อมูลเรียบร้อย")).toBeTruthy(),
    );
    expect(exportedBlob).toBeDefined();
    const parsed = JSON.parse(await exportedBlob!.text()) as {
      version: number;
      products: unknown[];
      optionGroups: Array<{ id: string; choices: unknown[] }>;
      orders: unknown[];
    };
    expect(parsed.version).toBe(2);
    expect(parsed.products).toHaveLength(defaultProducts.length);
    expect(parsed.optionGroups.map((g) => g.id)).toEqual(
      fallbackOptionGroups.map((g) => g.id),
    );
    expect(parsed.optionGroups[0].choices.length).toBeGreaterThan(0);
  });

  it("refuses to create a partial backup when catalogueError is present", async () => {
    mocks.catalogueError =
      "Option group toppings exceeds the maximum of 50 choices.";
    openBackupTab();
    fireEvent.click(screen.getByRole("button", { name: /ดาวน์โหลด JSON/ }));

    await waitFor(() =>
      expect(
        screen.getByText(
          "ไม่สามารถสำรองข้อมูลกลุ่มตัวเลือกได้ในขณะนี้ จึงไม่สร้างไฟล์สำรองที่ไม่ครบ",
        ),
      ).toBeTruthy(),
    );
  });

  it("forwards optionGroups from an uploaded backup file to importBackup", async () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    openBackupTab();
    const fileInput = document.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    const backupFile = {
      name: "greek-more-backup.json",
      text: async () =>
        JSON.stringify({
          version: 2,
          products: defaultProducts,
          optionGroups: fallbackOptionGroups,
          orders: [],
        }),
    } as unknown as File;

    fireEvent.change(fileInput, { target: { files: [backupFile] } });
    fireEvent.click(
      await screen.findByRole("button", { name: "ยืนยันนำเข้า" }),
    );
    expect(confirmSpy).not.toHaveBeenCalled();

    await waitFor(() => expect(mocks.importBackup).toHaveBeenCalledOnce());
    const [payload] = mocks.importBackup.mock.calls[0] as unknown as [
      { optionGroups: typeof fallbackOptionGroups },
    ];
    expect(payload.optionGroups).toEqual(fallbackOptionGroups);
  });

  it("refuses to create a backup while data is still loading", async () => {
    const createObjectURL = vi.fn(() => "blob:backup");
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL,
      revokeObjectURL: vi.fn(),
    });
    mocks.loading = true;
    openBackupTab();
    fireEvent.click(screen.getByRole("button", { name: /ดาวน์โหลด JSON/ }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("กำลังโหลดข้อมูลร้าน"),
    );
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it("refuses to create a backup when syncError is present", async () => {
    const createObjectURL = vi.fn(() => "blob:backup");
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL,
      revokeObjectURL: vi.fn(),
    });
    mocks.syncError = "การเชื่อมต่อรายการสินค้าขาดหาย กรุณารีเฟรชหน้าเว็บ";
    openBackupTab();
    fireEvent.click(screen.getByRole("button", { name: /ดาวน์โหลด JSON/ }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(
        "การเชื่อมต่อรายการสินค้าขาดหาย",
      ),
    );
    expect(createObjectURL).not.toHaveBeenCalled();
  });
});
