import { ChevronDown, ChevronRight, Download } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import "./expenses.css";
import {
  aggregateExpensesByCategory,
  aggregateExpensesByItem,
  buildExpenseExcelSheets,
  computeNetDifference,
  formatMoneyPrecise,
  formatQuantity,
  formatThaiDate,
  roundCurrency,
} from "./expenseMath";
import { useExpensesReport } from "./useExpenses";

interface ExpensesReportTabProps {
  startDate: string;
  endDate: string;
  rangeLabel: string;
  grossSales: number;
  netSalesAfterGpVat: number;
  salesLoading: boolean;
  salesComplete: boolean;
}

export default function ExpensesReportTab({
  startDate,
  endDate,
  rangeLabel,
  grossSales,
  netSalesAfterGpVat,
  salesLoading,
  salesComplete,
}: ExpensesReportTabProps) {
  const { categories, items, entries, truncated, loading, error } =
    useExpensesReport(startDate, endDate);
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [exportError, setExportError] = useState("");
  const [exporting, setExporting] = useState(false);
  const exportLockRef = useRef(false);

  const safeGrossSales = Number.isFinite(grossSales)
    ? Math.max(0, grossSales)
    : 0;
  const safeNetSalesAfterGpVat = Number.isFinite(netSalesAfterGpVat)
    ? Math.max(0, netSalesAfterGpVat)
    : 0;

  useEffect(() => {
    setExpandedItemId(null);
  }, [startDate, endDate]);

  const activeEntries = useMemo(
    () => entries.filter((entry) => entry.active !== false),
    [entries],
  );

  const itemSummary = useMemo(
    () => aggregateExpensesByItem(activeEntries, items, categories),
    [activeEntries, items, categories],
  );

  const categorySummary = useMemo(
    () => aggregateExpensesByCategory(activeEntries, categories),
    [activeEntries, categories],
  );

  const totalExpenses = useMemo(
    () =>
      roundCurrency(
        activeEntries.reduce(
          (sum, entry) =>
            sum +
            (Number.isFinite(entry.totalPrice) && entry.totalPrice > 0
              ? entry.totalPrice
              : 0),
          0,
        ),
      ),
    [activeEntries],
  );

  const netDifference = useMemo(
    () => computeNetDifference(safeNetSalesAfterGpVat, totalExpenses),
    [safeNetSalesAfterGpVat, totalExpenses],
  );

  const handleExportExcel = async () => {
    if (exporting || exportLockRef.current) return;
    setExportError("");
    if (truncated) {
      setExportError("ไม่สามารถส่งออกข้อมูลรายจ่ายที่โหลดไม่ครบ 1,000 รายการได้");
      return;
    }
    exportLockRef.current = true;
    setExporting(true);
    try {
      const XLSX = await import("xlsx");
      const sheets = buildExpenseExcelSheets(
        itemSummary,
        categorySummary,
        activeEntries,
        categories,
      );
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        book,
        XLSX.utils.json_to_sheet(sheets.สรุปตามรหัสสินค้า),
        "สรุปตามรหัสสินค้า",
      );
      XLSX.utils.book_append_sheet(
        book,
        XLSX.utils.json_to_sheet(sheets.สรุปตามหมวดหมู่),
        "สรุปตามหมวดหมู่",
      );
      XLSX.utils.book_append_sheet(
        book,
        XLSX.utils.json_to_sheet(sheets.รายการซื้อทั้งหมด),
        "รายการซื้อทั้งหมด",
      );
      XLSX.writeFile(book, `GreekMore-Expenses-${startDate}-${endDate}.xlsx`);
    } catch (cause) {
      setExportError(
        cause instanceof Error
          ? cause.message
          : "ส่งออกไฟล์รายจ่าย (.xlsx) ไม่สำเร็จ",
      );
    } finally {
      exportLockRef.current = false;
      setExporting(false);
    }
  };

  return (
    <div className="v4-exp-report-wrap" aria-label="รายงานรายจ่ายและเทียบยอดขาย">
      <div className="v4-exp-report-head">
        <div>
          <p className="v4-exp-eyebrow">
            ช่วงข้อมูล: {rangeLabel} ({formatThaiDate(startDate)} –{" "}
            {formatThaiDate(endDate)})
          </p>
        </div>
        <button
          type="button"
          className="v4-btn v4-btn-secondary"
          disabled={
            loading ||
            exporting ||
            truncated ||
            activeEntries.length === 0
          }
          onClick={() => void handleExportExcel()}
        >
          <Download size={16} />{" "}
          {exporting ? "กำลังสร้างไฟล์…" : "ส่งออกรายจ่าย (.xlsx)"}
        </button>
      </div>

      {error && (
        <div className="v4-exp-banner v4-exp-banner-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      {exportError && (
        <div className="v4-exp-banner v4-exp-banner-error" role="alert">
          <span>{exportError}</span>
        </div>
      )}

      {truncated && (
        <div className="v4-exp-banner v4-exp-banner-warning" role="alert">
          <span>
            รายการรายจ่ายในช่วงนี้เกินขีดจำกัด 1,000 รายการ ระบบปิดปุ่มส่งออก Excel
            เพื่อป้องกันไฟล์ไม่ครบ กรุณาเลือกช่วงวันที่ที่แคบลง
          </span>
        </div>
      )}

      {!salesComplete && (
        <div className="v4-exp-banner v4-exp-banner-warning" role="alert">
          <span>
            ข้อมูลยอดขายเกินขีดจำกัด 5,000 ออเดอร์ ตัวเลขเทียบยอดอาจไม่ครบถ้วน
          </span>
        </div>
      )}

      <section
        className="v4-exp-kpi-grid"
        aria-label="สรุปรายจ่ายเทียบยอดขาย"
      >
        <article className="v4-exp-kpi">
          <span className="v4-exp-kpi-label">รายจ่ายรวมในช่วงที่เลือก</span>
          <strong className="v4-exp-kpi-value">
            {loading ? "…" : formatMoneyPrecise(totalExpenses)}
          </strong>
          <span className="v4-exp-kpi-caption">
            {loading ? "กำลังโหลด…" : `${activeEntries.length} รายการซื้อ`}
          </span>
        </article>

        <article className="v4-exp-kpi">
          <span className="v4-exp-kpi-label">
            ยอดขายเทียบ (ยอดรับจริงสุทธิหลังหัก GP + VAT 7%)
          </span>
          <strong className="v4-exp-kpi-value">
            {salesLoading ? "…" : formatMoneyPrecise(safeNetSalesAfterGpVat)}
          </strong>
          <span className="v4-exp-kpi-caption">
            ยอดขายก่อนหัก GP:{" "}
            {salesLoading ? "…" : formatMoneyPrecise(safeGrossSales)}
          </span>
        </article>

        <article
          className={`v4-exp-kpi ${netDifference >= 0 ? "v4-exp-kpi-positive" : "v4-exp-kpi-negative"}`}
        >
          <span className="v4-exp-kpi-label">ส่วนต่างคงเหลือ</span>
          <strong className="v4-exp-kpi-value">
            {loading || salesLoading
              ? "…"
              : formatMoneyPrecise(netDifference)}
          </strong>
          <span className="v4-exp-kpi-caption">
            ยอดรับจริงสุทธิ − รายจ่ายรวม
          </span>
        </article>
      </section>

      <section className="v4-exp-card" aria-label="สรุปรวมตามรหัสสินค้า">
        <div className="v4-exp-card-head">
          <div>
            <h2>สรุปรวมตามรหัสสินค้า</h2>
            <p className="v4-exp-card-sub">
              เรียงจากยอดจ่ายสูงสุด แตะที่แถวเพื่อดูรายการซื้อย่อยของแต่ละรหัส
            </p>
          </div>
        </div>

        {loading ? (
          <p className="v4-exp-card-sub">กำลังโหลดสรุปรายจ่าย…</p>
        ) : itemSummary.length === 0 ? (
          <div className="v4-exp-empty">
            <p>ยังไม่มีรายจ่ายในช่วงเวลานี้</p>
          </div>
        ) : (
          <div className="v4-exp-table-wrap">
            <table className="v4-exp-table v4-exp-table-cards">
              <thead>
                <tr>
                  <th>รหัส</th>
                  <th>ชื่อสินค้า</th>
                  <th>หมวดหมู่</th>
                  <th className="v4-exp-th-num">จำนวนรวม</th>
                  <th className="v4-exp-th-num">ราคาเฉลี่ยต่อหน่วย</th>
                  <th className="v4-exp-th-num">เงินที่จ่ายรวม</th>
                </tr>
              </thead>
              <tbody>
                {itemSummary.map((row) => {
                  const isExpanded = expandedItemId === row.itemId;
                  return (
                    <Fragment key={row.itemId}>
                      <tr>
                        <td data-label="รหัส">
                          <span className="v4-exp-sku-badge">{row.code}</span>
                        </td>
                        <td data-label="ชื่อสินค้า" className="v4-exp-td-full">
                          <button
                            type="button"
                            className="v4-exp-expand-btn"
                            aria-expanded={isExpanded}
                            onClick={() =>
                              setExpandedItemId(isExpanded ? null : row.itemId)
                            }
                          >
                            {isExpanded ? (
                              <ChevronDown size={17} aria-hidden="true" />
                            ) : (
                              <ChevronRight size={17} aria-hidden="true" />
                            )}
                            <span>
                              {row.name} ({row.entryCount} ครั้ง)
                            </span>
                          </button>
                        </td>
                        <td data-label="หมวดหมู่">{row.categoryName}</td>
                        <td data-label="จำนวนรวม" className="v4-exp-td-num">
                          {row.quantityDisplay}
                        </td>
                        <td
                          data-label="ราคาเฉลี่ยต่อหน่วย"
                          className="v4-exp-td-num"
                        >
                          {row.averageUnitPrice === null ? (
                            <span className="v4-exp-mixed-pill">คละหน่วย</span>
                          ) : (
                            formatMoneyPrecise(row.averageUnitPrice)
                          )}
                        </td>
                        <td
                          data-label="เงินที่จ่ายรวม"
                          className="v4-exp-td-num"
                        >
                          <strong>{formatMoneyPrecise(row.totalSpend)}</strong>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="v4-exp-sub-row">
                          <td colSpan={6} className="v4-exp-td-full">
                            <div className="v4-exp-sub-list">
                              {row.entries.map((entry) => (
                                <div key={entry.id} className="v4-exp-sub-item">
                                  <span>{formatThaiDate(entry.date)}</span>
                                  <span>
                                    {formatQuantity(entry.quantity)}{" "}
                                    {entry.unit}
                                    {entry.note ? ` · ${entry.note}` : ""}
                                  </span>
                                  <span>
                                    @{formatMoneyPrecise(entry.unitPrice)}
                                  </span>
                                  <strong>
                                    {formatMoneyPrecise(entry.totalPrice)}
                                  </strong>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="v4-exp-card" aria-label="สรุปตามหมวดหมู่">
        <div className="v4-exp-card-head">
          <h2>สรุปตามหมวดหมู่</h2>
        </div>

        {loading ? (
          <p className="v4-exp-card-sub">กำลังโหลดสรุปหมวดหมู่…</p>
        ) : categorySummary.length === 0 ? (
          <div className="v4-exp-empty">
            <p>ยังไม่มีข้อมูลหมวดหมู่ในช่วงเวลานี้</p>
          </div>
        ) : (
          <div className="v4-exp-table-wrap">
            <table className="v4-exp-table v4-exp-table-cards">
              <thead>
                <tr>
                  <th>หมวดหมู่</th>
                  <th className="v4-exp-th-num">จำนวนรายการ</th>
                  <th className="v4-exp-th-num">ยอดจ่ายรวม</th>
                  <th className="v4-exp-th-num">สัดส่วน (%)</th>
                </tr>
              </thead>
              <tbody>
                {categorySummary.map((row) => {
                  const safeShare = Number.isFinite(row.sharePercent)
                    ? Math.max(0, Math.min(100, row.sharePercent))
                    : 0;
                  return (
                    <tr key={row.categoryId}>
                      <td data-label="หมวดหมู่">
                        <strong>{row.categoryName}</strong>{" "}
                        <span className="v4-exp-sku-badge">
                          {row.codePrefix}
                        </span>
                      </td>
                      <td data-label="จำนวนรายการ" className="v4-exp-td-num">
                        {row.entryCount}
                      </td>
                      <td data-label="ยอดจ่ายรวม" className="v4-exp-td-num">
                        <strong>{formatMoneyPrecise(row.totalSpend)}</strong>
                      </td>
                      <td data-label="สัดส่วน (%)" className="v4-exp-td-num">
                        <span className="v4-exp-share-bar-wrap">
                          <span className="v4-exp-share-bar" aria-hidden="true">
                            <span
                              className="v4-exp-share-fill"
                              style={{
                                width: `${safeShare > 0 ? Math.max(4, safeShare) : 0}%`,
                                display: "block",
                              }}
                            />
                          </span>
                          <span>{safeShare.toFixed(1)}%</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
