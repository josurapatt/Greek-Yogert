import { Download, Filter, RotateCcw, Search } from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { db } from "../firebase";
import { businessDate, channelLabels, money, paymentMethodLabel } from "../lib";
import {
  aggregatePaymentMethodSales,
  aggregateSalesChannels,
  buildOrderExportRows,
  completedSalesSummary,
  computeDeliveryPayout,
  filterOrdersByDateRange,
  filterOrdersByExclusions,
  getReportDateBounds,
  reportChannels,
  roundCurrency,
  salesChannelColors,
  type ReportTimeRange,
} from "../reporting";
import { loadReportOrders } from "../staffFirestore";
import { useData } from "../store";
import type { ShopOrder } from "../types";
import {
  getProductCategoryName,
  loadManagedCategories,
  loadProductCategoryOverrides,
  loadReportExclusions,
  loadReportGpRates,
  saveReportExclusions,
  saveReportGpRates,
  type ReportGpRates,
} from "../utils/posPreferences";

const REPORT_RANGES: Array<{ key: ReportTimeRange; label: string }> = [
  { key: "today", label: "วันนี้" },
  { key: "week", label: "สัปดาห์นี้" },
  { key: "month", label: "เดือนนี้" },
  { key: "year", label: "ปีนี้" },
  { key: "all", label: "ทั้งหมด" },
];

const moneyDecimalFormatter = new Intl.NumberFormat("th-TH", {
  style: "currency",
  currency: "THB",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const moneyDecimal = (value: number) =>
  moneyDecimalFormatter.format(Number.isFinite(value) ? value : 0);

const safeMoney = (value: number) =>
  money(Number.isFinite(value) ? value : 0);

function Chart({
  title,
  rows,
}: {
  title: string;
  rows: [string, number][];
}) {
  return (
    <article className="report-card">
      <h2>{title}</h2>
      {rows.slice(0, 6).map(([name, value], index) => {
        const maxVal =
          Number.isFinite(rows[0]?.[1]) && (rows[0]?.[1] ?? 0) > 0
            ? (rows[0]?.[1] ?? 0)
            : 0;
        const safeValue = Number.isFinite(value) && value > 0 ? value : 0;
        const pct = maxVal > 0 ? Math.min(100, (safeValue / maxVal) * 100) : 0;
        const widthPct = safeValue > 0 ? Math.max(8, pct) : 0;
        return (
          <div className="bar-row" key={name}>
            <span>{name}</span>
            <div>
              <i style={{ width: `${widthPct}%` }} />
            </div>
            <b>{safeValue}</b>
            {index === 0 && <small>อันดับ 1</small>}
          </div>
        );
      })}
      {!rows.length && <p className="muted">ยังไม่มีข้อมูลในช่วงนี้</p>}
    </article>
  );
}

const ExpensesReportTab = lazy(
  () => import("../expenses/ExpensesReportTab"),
);

export default function ReportsPage() {
  const { orders: localOrders, products } = useData();
  const [activeTab, setActiveTab] = useState<"sales" | "expenses">("sales");
  const [range, setRange] = useState<ReportTimeRange>("today");
  const [orders, setOrders] = useState<ShopOrder[]>(() =>
    db ? [] : localOrders,
  );
  const [complete, setComplete] = useState(true);
  const [loading, setLoading] = useState(Boolean(db));
  const [loadError, setLoadError] = useState("");
  const [gpRates, setGpRates] = useState<ReportGpRates>(() =>
    loadReportGpRates(),
  );
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterSearch, setFilterSearch] = useState("");
  const [excludedCategories, setExcludedCategories] = useState<string[]>(
    () => loadReportExclusions().categories,
  );
  const [excludedProducts, setExcludedProducts] = useState<string[]>(
    () => loadReportExclusions().products,
  );

  useEffect(() => {
    saveReportExclusions(excludedCategories, excludedProducts);
  }, [excludedCategories, excludedProducts]);

  useEffect(() => {
    saveReportGpRates(gpRates);
  }, [gpRates]);

  const todayStr = businessDate();
  const bounds = useMemo(
    () => getReportDateBounds(range, todayStr),
    [range, todayStr],
  );
  const queryStart = bounds.start ?? "2020-01-01";
  const queryEnd = bounds.end ?? todayStr;

  useEffect(() => {
    if (db) return;
    setOrders(localOrders);
  }, [localOrders]);

  useEffect(() => {
    if (!db) return;
    let active = true;
    setLoading(true);
    setLoadError("");
    void loadReportOrders(db, queryStart, queryEnd)
      .then((result) => {
        if (!active) return;
        setOrders(result.rows);
        setComplete(result.complete);
      })
      .catch(() => {
        if (!active) return;
        setOrders([]);
        setComplete(true);
        setLoadError("โหลดข้อมูลรายงานไม่สำเร็จ");
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [queryStart, queryEnd]);

  const [managedCategories] = useState(() => loadManagedCategories());
  const [categoryOverrides] = useState(() => loadProductCategoryOverrides());

  const productCategoryMap = useMemo(() => {
    const map: Record<string, string> = {};
    products.forEach((p) => {
      map[p.id] = getProductCategoryName(p, categoryOverrides, managedCategories);
    });
    return map;
  }, [products, categoryOverrides, managedCategories]);

  const dateScoped = useMemo(
    () => filterOrdersByDateRange(orders, range, todayStr),
    [orders, range, todayStr],
  );

  const { orders: inRange, excludedCount } = useMemo(
    () =>
      filterOrdersByExclusions(
        dateScoped,
        excludedCategories,
        excludedProducts,
        productCategoryMap,
        { completedOnlyCount: true },
      ),
    [dateScoped, excludedCategories, excludedProducts, productCategoryMap],
  );

  const {
    completed: valid,
    sales,
    cups,
    promoDiscountTotal,
    totalDiscount,
  } = useMemo(() => completedSalesSummary(inRange), [inRange]);
  const exportable = inRange.filter((order) => order.status !== "pending");

  const channelReport = useMemo(() => aggregateSalesChannels(valid), [valid]);
  const paymentReport = useMemo(
    () => aggregatePaymentMethodSales(valid),
    [valid],
  );

  const lmSales =
    channelReport.channels.find((c) => c.channel === "Lineman")?.sales ?? 0;
  const grabSales =
    channelReport.channels.find((c) => c.channel === "Grab")?.sales ?? 0;

  const lmPayout = computeDeliveryPayout(lmSales, gpRates.lineman);
  const grabPayout = computeDeliveryPayout(grabSales, gpRates.grab);

  const unfilteredSummary = useMemo(
    () => completedSalesSummary(dateScoped),
    [dateScoped],
  );
  const unfilteredChannelReport = useMemo(
    () => aggregateSalesChannels(unfilteredSummary.completed),
    [unfilteredSummary.completed],
  );
  const unfilteredLmSales =
    unfilteredChannelReport.channels.find((c) => c.channel === "Lineman")
      ?.sales ?? 0;
  const unfilteredGrabSales =
    unfilteredChannelReport.channels.find((c) => c.channel === "Grab")?.sales ??
    0;
  const unfilteredLmPayout = computeDeliveryPayout(
    unfilteredLmSales,
    gpRates.lineman,
  );
  const unfilteredGrabPayout = computeDeliveryPayout(
    unfilteredGrabSales,
    gpRates.grab,
  );
  const unfilteredNetSalesAfterGpVat = roundCurrency(
    Math.max(
      0,
      unfilteredSummary.sales -
        roundCurrency(
          unfilteredLmPayout.totalDeduction +
            unfilteredGrabPayout.totalDeduction,
        ),
    ),
  );

  const cashTotal =
    paymentReport.methods.find((m) => m.paymentMethod === "สด")?.sales ?? 0;
  const transferTotal =
    paymentReport.methods.find((m) => m.paymentMethod === "โอน")?.sales ?? 0;
  const projectTotal =
    paymentReport.methods.find((m) => m.paymentMethod === "โครงการ")?.sales ??
    0;
  const directPaymentTotal = roundCurrency(
    cashTotal + transferTotal + projectTotal,
  );

  const totalGpVatDeduction = roundCurrency(
    lmPayout.totalDeduction + grabPayout.totalDeduction,
  );
  const grossBeforeGpVat = sales;
  const estimatedGrandNet = roundCurrency(
    Math.max(0, grossBeforeGpVat - totalGpVatDeduction),
  );
  const averageOrderValue =
    valid.length > 0 ? roundCurrency(sales / valid.length) : 0;

  const maxHourlySales = Math.max(
    0,
    ...channelReport.hourly.map((entry) => entry.total),
  );

  const topProducts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const order of valid) {
      for (const item of order.items) {
        const qty =
          Number.isFinite(item.quantity) && item.quantity > 0
            ? Math.floor(item.quantity)
            : 0;
        const name = item.productName;
        if (qty <= 0 || !name) continue;
        counts.set(name, (counts.get(name) ?? 0) + qty);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [valid]);
  const topToppings = useMemo(() => {
    const counts = new Map<string, number>();
    for (const order of valid) {
      for (const item of order.items) {
        const qty =
          Number.isFinite(item.quantity) && item.quantity > 0
            ? Math.floor(item.quantity)
            : 0;
        if (qty <= 0) continue;
        for (const name of item.selectedOptions ?? []) {
          if (!name) continue;
          counts.set(name, (counts.get(name) ?? 0) + qty);
        }
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [valid]);

  const activeExclusionCount =
    excludedCategories.length + excludedProducts.length;

  const filterableProducts = useMemo(() => {
    const q = filterSearch.trim().toLocaleLowerCase("th");
    return [...products]
      .filter((p) => !q || p.name.toLocaleLowerCase("th").includes(q))
      .sort((a, b) => {
        const aAddon = productCategoryMap[a.id] === "ท็อปปิ้ง / อื่นๆ" ? 0 : 1;
        const bAddon = productCategoryMap[b.id] === "ท็อปปิ้ง / อื่นๆ" ? 0 : 1;
        if (aAddon !== bAddon) return aAddon - bAddon;
        return a.name.localeCompare(b.name);
      });
  }, [products, filterSearch, productCategoryMap]);

  const toggleExcludedCategory = (cat: string) => {
    setExcludedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat],
    );
  };

  const toggleExcludedProduct = (id: string) => {
    setExcludedProducts((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id],
    );
  };

  const updateGpRate = (key: keyof ReportGpRates, raw: string) => {
    const parsed = Number(raw);
    const num = Number.isFinite(parsed)
      ? Math.max(0, Math.min(100, parsed))
      : 0;
    setGpRates((prev) => ({ ...prev, [key]: num }));
  };

  const exportLockRef = useRef(false);
  const [exporting, setExporting] = useState(false);

  const exportExcel = async () => {
    if (exportLockRef.current) return;
    exportLockRef.current = true;
    setExporting(true);
    try {
      setLoadError("");
      if (!complete) throw new Error("ไม่สามารถส่งออกข้อมูลที่โหลดไม่ครบ");
      const XLSX = await import("xlsx");
      const rows = buildOrderExportRows(exportable);
      const sheet = XLSX.utils.json_to_sheet(rows);
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, "Orders");
      XLSX.writeFile(book, `GreekMore-${queryStart}-${queryEnd}.xlsx`);
    } catch (cause) {
      setLoadError(
        cause instanceof Error ? cause.message : "ส่งออกข้อมูล Excel ไม่สำเร็จ",
      );
    } finally {
      exportLockRef.current = false;
      setExporting(false);
    }
  };

  return (
    <div className="page v4-reports-page">
      <div className="page-heading v4-page-heading">
        <div>
          <p className="eyebrow">ยอดขายไม่รวมออเดอร์ยกเลิก (Asia/Bangkok)</p>
          <h1>รายงานและยอดขาย</h1>
        </div>
        {activeTab === "sales" && (
          <button
            type="button"
            className="secondary v4-btn v4-btn-secondary"
            onClick={() => void exportExcel()}
            disabled={!exportable.length || !complete || loading || exporting}
          >
            <Download size={17} /> ส่งออก Excel
          </button>
        )}
      </div>

      <div
        className="v4-report-ranges"
        role="tablist"
        aria-label="ประเภทรายงาน"
        style={{ marginBottom: "0.75rem" }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "sales"}
          className={`v4-range-pill ${activeTab === "sales" ? "is-active" : ""}`}
          onClick={() => setActiveTab("sales")}
        >
          ยอดขาย
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "expenses"}
          className={`v4-range-pill ${activeTab === "expenses" ? "is-active" : ""}`}
          onClick={() => setActiveTab("expenses")}
        >
          รายจ่าย &amp; เทียบยอด
        </button>
      </div>

      {activeTab === "sales" && loading && (
        <p className="notice">กำลังโหลดรายงานแบบแบ่งหน้า…</p>
      )}
      {loadError && (
        <p className="validation" role="alert">
          {loadError}
        </p>
      )}
      {activeTab === "sales" && !complete && (
        <p className="validation">
          ข้อมูลเกินขีดจำกัด 5,000 ออเดอร์ ระบบปิดการส่งออก Excel
          เพื่อป้องกันไฟล์ไม่ครบ กรุณาแบ่งช่วงวันที่ให้แคบลง
        </p>
      )}

      <section className="v4-report-toolbar">
        <div
          className="v4-report-ranges"
          role="group"
          aria-label="ช่วงเวลารายงาน"
        >
          {REPORT_RANGES.map((entry) => (
            <button
              key={entry.key}
              type="button"
              className={`v4-range-pill ${range === entry.key ? "is-active" : ""}`}
              aria-pressed={range === entry.key}
              onClick={() => setRange(entry.key)}
            >
              {entry.label}
            </button>
          ))}
        </div>

        {activeTab === "sales" && (
          <div className="v4-report-filter-triggers">
            {activeExclusionCount > 0 && (
              <button
                type="button"
                className="v4-active-filter-pill"
                onClick={() => {
                  setExcludedCategories([]);
                  setExcludedProducts([]);
                }}
              >
                ไม่นับรวม {activeExclusionCount} ตัวกรอง
                {excludedCount > 0 ? ` (${excludedCount} ชิ้น)` : ""} · รีเซ็ต
              </button>
            )}
            <button
              type="button"
              className={`v4-btn ${filterOpen ? "v4-btn-primary" : "v4-btn-secondary"}`}
              aria-expanded={filterOpen}
              onClick={() => setFilterOpen((open) => !open)}
            >
              <Filter size={16} /> กรองรายการ
            </button>
          </div>
        )}
      </section>

      {activeTab === "expenses" ? (
        <Suspense
          fallback={<p className="notice">กำลังโหลดรายงานรายจ่าย…</p>}
        >
          <ExpensesReportTab
            startDate={queryStart}
            endDate={queryEnd}
            rangeLabel={
              REPORT_RANGES.find((entry) => entry.key === range)?.label ?? range
            }
            grossSales={unfilteredSummary.sales}
            netSalesAfterGpVat={unfilteredNetSalesAfterGpVat}
            salesLoading={loading}
            salesComplete={complete}
          />
        </Suspense>
      ) : (
        <>
          {filterOpen && (
        <section
          className="report-card v4-exclusion-panel"
          aria-label="กรองรายการในรายงาน (ตัดรายการที่ไม่นับรวม)"
        >
          <div className="v4-exclusion-head">
            <div>
              <h2>กรองรายการในรายงาน (ตัดรายการที่ไม่นับรวม)</h2>
              <p className="muted">
                แตะหมวดหมู่หรือเมนูที่ต้องการตัดออก เพื่อนับจำนวนแก้ว/สกู๊ปและยอดขายให้แม่นยำ
              </p>
            </div>
            {activeExclusionCount > 0 && (
              <button
                type="button"
                className="v4-btn v4-btn-secondary"
                onClick={() => {
                  setExcludedCategories([]);
                  setExcludedProducts([]);
                }}
              >
                <RotateCcw size={15} /> รีเซ็ตตัวกรอง
              </button>
            )}
          </div>

          <div className="v4-exclusion-block">
            <small>ตัดตามหมวดหมู่</small>
            <div className="v4-chip-wrap">
              {managedCategories.map((cat) => {
                const isExcluded = excludedCategories.includes(cat.name);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className={`v4-filter-chip ${isExcluded ? "is-excluded" : ""}`}
                    aria-pressed={isExcluded}
                    onClick={() => toggleExcludedCategory(cat.name)}
                  >
                    {isExcluded ? `ตัดออก: ${cat.name}` : cat.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="v4-exclusion-block">
            <div className="v4-exclusion-search-row">
              <small>ตัดเฉพาะเมนู</small>
              <label className="v4-search-box is-compact">
                <Search size={15} aria-hidden="true" />
                <input
                  type="text"
                  aria-label="ค้นหาเมนูเพื่อกรองออก"
                  placeholder="ค้นหาชื่อเมนู..."
                  value={filterSearch}
                  onChange={(e) => setFilterSearch(e.target.value)}
                />
              </label>
            </div>
            <div className="v4-chip-wrap">
              {filterableProducts.map((p) => {
                const isExcluded = excludedProducts.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`v4-filter-chip ${isExcluded ? "is-excluded" : ""}`}
                    aria-pressed={isExcluded}
                    onClick={() => toggleExcludedProduct(p.id)}
                  >
                    {isExcluded ? `✕ ${p.name}` : p.name}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <section className="v4-kpi-grid" aria-label="สรุปยอดขายหลัก">
        <article className="v4-kpi">
          <span>ยอดขายสุทธิหลังโปรฯ (ก่อนหัก GP)</span>
          <strong>{safeMoney(sales)}</strong>
          <small>{valid.length} ออเดอร์เสร็จสิ้น</small>
        </article>
        <article className="v4-kpi">
          <span>จำนวนแก้ว / สกู๊ปที่ขายได้</span>
          <strong>{cups}</strong>
          <small>
            {activeExclusionCount > 0
              ? `กรองตัด ${excludedCount} รายการแล้ว`
              : "รวมทุกรายการ"}
          </small>
        </article>
        <article className="v4-kpi">
          <span>ยอดเฉลี่ย / ออเดอร์</span>
          <strong>{safeMoney(averageOrderValue)}</strong>
          <small>เฉพาะบิลเสร็จสิ้น</small>
        </article>
        <article className="v4-kpi">
          <span>ส่วนลดโปรโมชั่นรวม</span>
          <strong className="v4-kpi-promo">
            {safeMoney(promoDiscountTotal)}
          </strong>
          <small>ส่วนลดรวมทั้งหมด {safeMoney(totalDiscount)}</small>
        </article>
      </section>

      {/* End-of-Day Net Payout Card — 1:1 PR #39 GP + 7% VAT on GP Formula */}
      <section className="v4-payout-card" aria-label="สรุปยอดรับจริงปิดวัน">
        <div className="v4-payout-head">
          <div>
            <p className="v4-eyebrow">End-of-Day Net Payout · GP + VAT 7%</p>
            <h2>ประมาณการยอดรับจริงสุทธิหลังหัก GP และ VAT 7% ของ GP</h2>
            <small className="v4-payout-formula">
              สูตร: ยอดขายหลังโปรฯ − (ยอดขาย × GP%) − (ค่า GP × 7%)
            </small>
          </div>
          <div className="v4-gp-inputs-row">
            <label className="v4-field v4-gp-field">
              <span>GP LINE MAN (%)</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                max="100"
                step="0.5"
                aria-label="GP LINE MAN (%)"
                value={gpRates.lineman}
                onChange={(e) => updateGpRate("lineman", e.target.value)}
              />
            </label>
            <label className="v4-field v4-gp-field">
              <span>GP Grab (%)</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                max="100"
                step="0.5"
                aria-label="GP Grab (%)"
                value={gpRates.grab}
                onChange={(e) => updateGpRate("grab", e.target.value)}
              />
            </label>
          </div>
        </div>

        <div className="v4-payout-grid">
          <div className="v4-payout-item">
            <small className="v4-payout-item-label">เงินสด + โอน + โครงการ</small>
            <strong>{moneyDecimal(directPaymentTotal)}</strong>
            <small className="v4-payout-direct-sub">
              สด {moneyDecimal(cashTotal)} · โอน {moneyDecimal(transferTotal)} ·
              โครงการ {moneyDecimal(projectTotal)}
            </small>
          </div>

          <div className="v4-payout-item">
            <div className="v4-payout-item-head">
              <small className="v4-payout-item-label">LINE MAN สุทธิ</small>
              <span className="v4-badge v4-badge-amber">
                รวมหัก {lmPayout.effectiveRatePercent}%
              </span>
            </div>
            <strong>{moneyDecimal(lmPayout.netPayout)}</strong>
            <div className="v4-gp-breakdown">
              <span>ยอดขายหลังโปรฯ: {moneyDecimal(lmPayout.postPromoSales)}</span>
              <span>
                หัก GP ({lmPayout.gpRatePercent}%): -{moneyDecimal(lmPayout.gpFee)}
              </span>
              <span>หัก VAT 7% ของ GP: -{moneyDecimal(lmPayout.vatOnGp)}</span>
            </div>
          </div>

          <div className="v4-payout-item">
            <div className="v4-payout-item-head">
              <small className="v4-payout-item-label">Grab สุทธิ</small>
              <span className="v4-badge v4-badge-amber">
                รวมหัก {grabPayout.effectiveRatePercent}%
              </span>
            </div>
            <strong>{moneyDecimal(grabPayout.netPayout)}</strong>
            <div className="v4-gp-breakdown">
              <span>
                ยอดขายหลังโปรฯ: {moneyDecimal(grabPayout.postPromoSales)}
              </span>
              <span>
                หัก GP ({grabPayout.gpRatePercent}%): -{moneyDecimal(grabPayout.gpFee)}
              </span>
              <span>หัก VAT 7% ของ GP: -{moneyDecimal(grabPayout.vatOnGp)}</span>
            </div>
          </div>

          <div className="v4-payout-item is-grand">
            <small className="v4-payout-subline">รวมรับจริงประมาณการ</small>
            <strong>{moneyDecimal(estimatedGrandNet)}</strong>
            <small className="v4-payout-subline">
              หักค่า GP + VAT 7% รวม {moneyDecimal(totalGpVatDeduction)}
            </small>
            <small className="v4-payout-subline">
              รวมก่อนหัก GP ก่อนหัก VAT {moneyDecimal(grossBeforeGpVat)}
            </small>
          </div>
        </div>
      </section>

      <section className="sales-channel-layout">
        <article className="report-card sales-channel-summary">
          <h2>ยอดขายตามช่องทาง</h2>
          <div className="report-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>ช่องทางการขาย</th>
                  <th>ยอดขายรวม</th>
                  <th>จำนวนออเดอร์</th>
                </tr>
              </thead>
              <tbody>
                {channelReport.channels.map((entry) => (
                  <tr key={entry.channel}>
                    <td>
                      <i
                        className="channel-color"
                        style={{
                          background: salesChannelColors[entry.channel],
                        }}
                      />
                      {channelLabels[entry.channel]}
                    </td>
                    <td>{safeMoney(entry.sales)}</td>
                    <td>{entry.orderCount}</td>
                  </tr>
                ))}
                {channelReport.unknown.orderCount > 0 && (
                  <tr className="unknown-channel-row">
                    <td>ไม่ระบุ / ไม่รู้จัก</td>
                    <td>{safeMoney(channelReport.unknown.sales)}</td>
                    <td>{channelReport.unknown.orderCount}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </article>
        <article className="report-card sales-channel-summary">
          <h2>ยอดขายตามวิธีชำระเงิน</h2>
          <div className="report-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>วิธีชำระเงิน</th>
                  <th>ยอดขายรวม</th>
                </tr>
              </thead>
              <tbody>
                {paymentReport.methods.map((entry) => (
                  <tr key={entry.paymentMethod}>
                    <td>{paymentMethodLabel(entry.paymentMethod)}</td>
                    <td>{safeMoney(entry.sales)}</td>
                  </tr>
                ))}
                {paymentReport.unknown !== 0 && (
                  <tr className="unknown-channel-row">
                    <td>ไม่ระบุ / ไม่รู้จัก</td>
                    <td>{safeMoney(paymentReport.unknown)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </article>
        <article className="report-card hourly-sales-card">
          <div className="chart-heading">
            <div>
              <h2>ยอดขายรายชั่วโมงตามช่องทาง</h2>
              <p className="muted">เวลาไทย (Asia/Bangkok)</p>
            </div>
            <div className="channel-legend" aria-label="คำอธิบายช่องทางการขาย">
              {reportChannels.map((channel) => (
                <span key={channel}>
                  <i style={{ background: salesChannelColors[channel] }} />
                  {channelLabels[channel]}
                </span>
              ))}
            </div>
          </div>
          {channelReport.hourly.length ? (
            <div className="v4-chart-bars" role="img" aria-label="กราฟแท่งซ้อนแนวนอนยอดขายรายชั่วโมง แยกตามช่องทางการขาย">
              {channelReport.hourly.map((entry) => (
                <div className="v4-chart-row" key={entry.hour}>
                  <span>{String(entry.hour).padStart(2, "0")}:00</span>
                  <div className="v4-bar-track">
                    {reportChannels.map((channel) => {
                      const value = entry.channels[channel];
                      if (value <= 0) return null;
                      return (
                        <i
                          key={channel}
                          style={{
                            width: `${maxHourlySales ? (value / maxHourlySales) * 100 : 0}%`,
                            background: salesChannelColors[channel],
                            height: "100%",
                            display: "block",
                          }}
                          title={`${entry.label} • ${channelLabels[channel]}: ${safeMoney(value)}`}
                        />
                      );
                    })}
                  </div>
                  <strong style={{ textAlign: "right" }}>
                    {safeMoney(entry.total)}
                  </strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted chart-empty">ยังไม่มียอดขายในช่วงนี้</p>
          )}
        </article>
      </section>

      <section className="report-grid">
        <Chart title="สินค้าขายดี" rows={topProducts} />
        <Chart title="ท็อปปิ้งยอดนิยม" rows={topToppings} />
      </section>
        </>
      )}
    </div>
  );
}
