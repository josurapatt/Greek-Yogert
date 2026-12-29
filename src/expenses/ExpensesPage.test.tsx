import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import StaffToastHost from "../components/StaffToastHost";
import { AuthProvider } from "../store";
import ExpensesPage from "./ExpensesPage";

function renderExpensesPage() {
  return render(
    <MemoryRouter initialEntries={["/expenses"]}>
      <AuthProvider>
        <ExpensesPage />
        <StaffToastHost />
      </AuthProvider>
    </MemoryRouter>,
  );
}

afterEach(cleanup);

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("gym-demo-email", "shop@example.com");
});

describe("ExpensesPage", () => {
  it("loads demo data, computes 2-way pricing, creates SKU inline and auto-selects it, edits, and soft-deletes with Undo Toast", async () => {
    renderExpensesPage();

    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "รายจ่ายและการจัดซื้อ" })).toBeTruthy(),
    );
    await waitFor(() =>
      expect(screen.getByText("ประวัติรายจ่าย")).toBeTruthy(),
    );

    // Inline "+ สร้างรหัสใหม่" opens ExpenseItemModal and auto-suggests ING-005
    fireEvent.click(screen.getByRole("button", { name: /\+ สร้างรหัสใหม่/ }));
    const dialog = screen.getByRole("dialog", { name: "เพิ่มรหัสสินค้าใหม่" });
    const skuInput = within(dialog).getByLabelText(/รหัสสินค้า/) as HTMLInputElement;
    expect(skuInput.placeholder).toBe("ING-005");

    // Duplicate SKU shows inline Thai error
    fireEvent.change(skuInput, { target: { value: "ING-001" } });
    fireEvent.change(within(dialog).getByLabelText(/ชื่อสินค้า/), {
      target: { value: "นมซ้ำ" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "เพิ่มรหัสสินค้า" }),
    );
    await waitFor(() =>
      expect(within(dialog).getByRole("alert").textContent).toContain("ING-001"),
    );

    // Leave blank to auto-use suggested ING-005
    fireEvent.change(skuInput, { target: { value: "" } });
    fireEvent.change(within(dialog).getByLabelText(/ชื่อสินค้า/), {
      target: { value: "บลูเบอร์รีสด" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "กก." }));
    fireEvent.click(
      within(dialog).getByRole("button", { name: "เพิ่มรหัสสินค้า" }),
    );

    // Modal closes and new SKU is auto-selected
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(
      (screen.getByLabelText("ค้นหารหัสหรือชื่อสินค้า") as HTMLInputElement).value,
    ).toContain("ING-005");

    // 2-way price calculation: total mode -> unit preview
    fireEvent.change(screen.getByLabelText(/จำนวน/), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText(/ราคารวมทั้งหมด/), {
      target: { value: "500" },
    });
    expect(screen.getByText(/ราคาต่อหน่วย ≈/)).toBeTruthy();
    expect(screen.getByText(/125\.00/)).toBeTruthy();

    // Switch to unit mode -> total preview
    fireEvent.click(screen.getByRole("button", { name: "กรอกราคาต่อหน่วย" }));
    fireEvent.change(screen.getByLabelText(/ราคาต่อหน่วย \(บาท\)/), {
      target: { value: "150" },
    });
    const totalPreview = screen.getByText(/ราคารวม =/).parentElement as HTMLElement;
    expect(within(totalPreview).getByText(/600\.00/)).toBeTruthy();

    // Submit entry
    fireEvent.click(screen.getByRole("button", { name: "บันทึกรายจ่าย" }));
    await waitFor(() =>
      expect(screen.getAllByText("บลูเบอร์รีสด").length).toBeGreaterThanOrEqual(1),
    );

    // Edit the new entry
    const editButtons = screen.getAllByRole("button", {
      name: /แก้ไขรายการ ING-005/,
    });
    fireEvent.click(editButtons[0]);
    expect(screen.getByRole("button", { name: "อัปเดตรายการ" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/หมายเหตุ/), {
      target: { value: "แก้ไขแล้ว" },
    });
    fireEvent.click(screen.getByRole("button", { name: "อัปเดตรายการ" }));
    await waitFor(() => expect(screen.getByText("แก้ไขแล้ว")).toBeTruthy());

    // Soft delete + Undo Toast restores
    const deleteBtn = screen.getAllByRole("button", {
      name: /ลบรายการ ING-005/,
    })[0];
    fireEvent.click(deleteBtn);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /เลิกทำ/ })).toBeTruthy(),
    );
    expect(screen.queryByText("แก้ไขแล้ว")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /เลิกทำ/ }));
    await waitFor(() => expect(screen.getByText("แก้ไขแล้ว")).toBeTruthy());
  });

  it("supports SKU tab filtering/toggling and Category tab prefix preview/creation", async () => {
    renderExpensesPage();
    await waitFor(() =>
      expect(screen.getByText("ประวัติรายจ่าย")).toBeTruthy(),
    );

    // Tab 2: Items
    fireEvent.click(screen.getByRole("tab", { name: "รหัสสินค้า" }));
    expect(screen.getByText("ทะเบียนรหัสสินค้า (SKU)")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "ปิดใช้งาน" })[0]);
    await waitFor(() =>
      expect(screen.queryByText("ING-001")).toBeNull(),
    );
    fireEvent.click(screen.getByLabelText("แสดงรหัสที่ปิดใช้งาน"));
    expect(screen.getByText("ING-001")).toBeTruthy();

    // Tab 3: Categories
    fireEvent.click(screen.getByRole("tab", { name: "หมวดหมู่" }));
    expect(screen.getByText(/ตัวอย่างรหัส:/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/ชื่อหมวดหมู่/), {
      target: { value: "อุปกรณ์ร้าน" },
    });
    fireEvent.change(screen.getByLabelText(/คำนำหน้ารหัส/), {
      target: { value: "eqp" },
    });
    expect(screen.getByText("ตัวอย่างรหัส: EQP-001")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "เพิ่มหมวดหมู่" }));
    await waitFor(() => expect(screen.getByText("อุปกรณ์ร้าน")).toBeTruthy());
  });
});
