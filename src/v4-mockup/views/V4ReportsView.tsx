import { Download, Filter, RotateCcw, Search } from "lucide-react";
import { useMemo, useState } from "react";
import {
  businessDate,
  channelLabels,
  money,
  paymentMethodLabel,
} from "../../lib";
import {
  aggregatePaymentMethodSales,
  aggregateSalesChannels,
  buildOrderExportRows,
  completedSalesSummary,
  reportChannels,
  salesChannelColors,
} from "../../reporting";
import { useV4Mockup } from "../mockContext";
import {
  computeDeliveryPayout,
  filterOrdersByDateRange,
  filterOrdersByExclusions,
  type V4ReportRange,
} from "../reportCalc";

const REPORT_RANGES: Array<{ key: V4ReportRange; label: string }> = [
  { key: "today", label: "วันนี้" },
  { key: "week", label: "สัปดาห์นี้" },
  { key: "month", label: "เดือนนี้" },
  { key: "year", label: "ปีนี้" },
  { key: "all", label: "ทั้งหมด" },
];

const moneyDecimal = (value: number) =>
  new Intl.NumberFormat("th-TH", {
    style: "currency",
    currency: "THB",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);

export default function V4ReportsView() {
  const {
    orders,
    products,
    categories,
    productCategoryMap,
    linemanGpPercent,
    setLinemanGpPercent,
    grabGpPercent,
    setGrabGpPercent,
    excludedCategoryIds,
    excludedProductIds,
    toggleExcludedCategory,
    toggleExcludedProduct,
    resetReportExclusions,
    showNotice,
  } = useV4Mockup();

  const [range, setRange] = useState<V4ReportRange>("today");
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterSearch, setFilterSearch] = useState("");

  const todayStr = businessDate();
  const dateScoped = useMemo(
    () => filterOrdersByDateRange(orders, range, todayStr),
    [orders, range, todayStr],
  );

  const { orders: scoped, excludedCount } = useMemo(
    () =>
      filterOrdersByExclusions(
        dateScoped,
        excludedCategoryIds,
        excludedProductIds,
        productCategoryMap,
      ),
    [dateScoped, excludedCategoryIds, excludedProductIds, productCategoryMap],
  );

  const { completed, sales, cups, promoDiscountTotal, totalDiscount } =
    completedSalesSummary(scoped);
  const allCompletedCount = useMemo(
    () =>
      filterOrdersByExclusions(
        orders,
        excludedCategoryIds,
        excludedProductIds,
        productCategoryMap,
      ).orders.filter((o) => o.status === "completed").length,
    [orders, excludedCategoryIds, excludedProductIds, productCategoryMap],
  );
  const channelReport = aggregateSalesChannels(completed);
  const paymentReport = aggregatePaymentMethodSales(completed);

  const lmSales =
    channelReport.channels.find((c) => c.channel === "Lineman")?.sales ?? 0;
  const grabSales =
    channelReport.channels.find((c) => c.channel === "Grab")?.sales ?? 0;

  // Exact Thai delivery payout formula: postPromoSales - GP - (GP * 7% VAT)
  const lmPayout = computeDeliveryPayout(lmSales, linemanGpPercent);
  const grabPayout = computeDeliveryPayout(grabSales, grabGpPercent);

  const cashTotal =
    paymentReport.methods.find((m) => m.paymentMethod === "สด")?.sales ?? 0;
  const transferTotal =
    paymentReport.methods.find((m) => m.paymentMethod === "โอน")?.sales ?? 0;
  const projectTotal =
    paymentReport.methods.find((m) => m.paymentMethod === "โครงการ")?.sales ??
    0;
  const estimatedGrandNet =
    cashTotal +
    transferTotal +
    projectTotal +
    lmPayout.netPayout +
    grabPayout.netPayout;
  const totalPlatformDeduction =
    lmPayout.totalDeduction + grabPayout.totalDeduction;

  const maxHourly = Math.max(1, ...channelReport.hourly.map((h) => h.total));

  const ranked = (values: string[]) =>
    Object.entries(
      values.reduce<Record<string, number>>(
        (acc, name) => ({ ...acc, [name]: (acc[name] ?? 0) + 1 }),
        {},
      ),
    ).sort((a, b) => b[1] - a[1]);

  const topProducts = ranked(
    completed.flatMap((o) =>
      o.items.flatMap((i) => Array(i.quantity).fill(i.productName)),
    ),
  );
  const topToppings = ranked(
    completed.flatMap((o) =>
      o.items.flatMap((i) =>
        i.selectedOptions.flatMap((opt) => Array(i.quantity).fill(opt)),
      ),
    ),
  );

  const activeExclusionTotal =
    excludedCategoryIds.length + excludedProductIds.length;

  const sortedProductsForFilter = useMemo(() => {
    const q = filterSearch.trim().toLowerCase();
    return [...products]
      .filter((p) => !q || p.name.toLowerCase().includes(q))
      .sort((a, b) => {
        const aAddon = productCategoryMap[a.id] === "toppings-other" ? 0 : 1;
        const bAddon = productCategoryMap[b.id] === "toppings-other" ? 0 : 1;
        if (aAddon !== bAddon) return aAddon - bAddon;
        return a.name.localeCompare(b.name);
      });
  }, [filterSearch, productCategoryMap, products]);

  const handleExportExcel = async () => {
    const XLSX = await import("xlsx");
    const rows = buildOrderExportRows(
      scoped.filter((o) => o.status !== "pending"),
    );
    const sheet = XLSX.utils.json_to_sheet(rows);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Orders");
    XLSX.writeFile(book, `GreekMore-V4-Mockup-Report.xlsx`);
    showNotice("ดาวน์โหลดไฟล์ Excel (จากข้อมูล Mockup) แล้ว");
  };

  return (
    <div className="v4-page">
      <div className="v4-page-head">
        <div>
          <p className="v4-eyebrow">Reports &amp; End-of-Day Payout</p>
          <h1>รายงานยอดขาย</h1>
          <p>
            คำนวณยอดรับสุทธิหลังหัก GP + VAT 7% ของ GP · กรองตัดรายการที่ไม่นับรวมได้ทันที
          </p>
        </div>
        <div className="v4-range-pills" style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", alignItems: "center" }}>
          {REPORT_RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              className={`v4-pill-btn ${range === r.key ? "active" : ""}`}
              onClick={() => setRange(r.key)}
            >
              {r.label}
              {r.key === "all" ? ` (${allCompletedCount})` : ""}
            </button>
          ))}
          <button
            type="button"
            className={`v4-btn ${filterOpen || activeExclusionTotal > 0 ? "v4-btn-primary" : "v4-btn-secondary"}`}
            onClick={() => setFilterOpen((v) => !v)}
            aria-expanded={filterOpen}
          >
            <Filter size={17} /> กรองรายการ
            {activeExclusionTotal > 0 ? ` (ตัด ${activeExclusionTotal})` : ""}
          </button>
          <button
            type="button"
            className="v4-btn v4-btn-secondary"
            onClick={() => void handleExportExcel()}
            disabled={!completed.length}
          >
            <Download /> ส่งออก Excel
          </button>
        </div>
      </div>

      {/* Active Exclusion Pill */}
      {activeExclusionTotal > 0 && (
        <div
          className="v4-notice info"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "0.75rem",
            flexWrap: "wrap",
          }}
        >
          <span>
            ไม่นับรวม {activeExclusionTotal} ตัวกรอง
            {excludedCount > 0 ? ` (ตัดออก ${excludedCount} รายการขาย)` : ""} ·
            ยอดขายและจำนวนแก้วด้านล่างคำนวณใหม่แล้ว
          </span>
          <button
            type="button"
            className="v4-btn v4-btn-secondary"
            style={{ padding: "0 0.75rem", fontSize: "0.82rem" }}
            onClick={resetReportExclusions}
          >
            <RotateCcw size={15} /> รีเซ็ต
          </button>
        </div>
      )}

      {/* Expandable Item & Category Exclusion Filter */}
      {filterOpen && (
        <section
          className="v4-card"
          aria-label="กรองรายการในรายงาน (ตัดรายการที่ไม่นับรวม)"
          style={{ display: "flex", flexDirection: "column", gap: "0.8rem" }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "0.5rem",
              flexWrap: "wrap",
            }}
          >
            <div>
              <h2 style={{ fontSize: "1.02rem", fontWeight: 900 }}>
                กรองรายการในรายงาน (ตัดรายการที่ไม่นับรวม)
              </h2>
              <small style={{ color: "#68627a" }}>
                แตะเพื่อตัดหมวดหมู่หรือรายการเสริมออกจากการนับจำนวนแก้ว/สกู๊ปและยอดขาย
              </small>
            </div>
            {activeExclusionTotal > 0 && (
              <button
                type="button"
                className="v4-btn v4-btn-danger"
                onClick={resetReportExclusions}
              >
                <RotateCcw size={15} /> ล้างตัวกรองทั้งหมด
              </button>
            )}
          </div>

          <div>
            <p
              style={{
                fontSize: "0.84rem",
                fontWeight: 800,
                marginBottom: "0.4rem",
              }}
            >
              ตัดทั้งหมวดหมู่
            </p>
            <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
              {categories.map((cat) => {
                const excluded = excludedCategoryIds.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={excluded}
                    className={`v4-pill-btn ${excluded ? "v4-exclude-active" : ""}`}
                    onClick={() => toggleExcludedCategory(cat.id)}
                  >
                    {excluded ? `✕ ตัด: ${cat.name}` : cat.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.5rem",
                flexWrap: "wrap",
                marginBottom: "0.45rem",
              }}
            >
              <p style={{ fontSize: "0.84rem", fontWeight: 800 }}>
                ตัดรายสินค้า
              </p>
              <div
                className="v4-pos-search"
                style={{ flex: "1 1 180px", maxWidth: 240 }}
              >
                <Search aria-hidden="true" />
                <input
                  type="text"
                  placeholder="ค้นหาสินค้า…"
                  value={filterSearch}
                  onChange={(e) => setFilterSearch(e.target.value)}
                  aria-label="ค้นหาสินค้าเพื่อกรองออก"
                />
              </div>
            </div>
            <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
              {sortedProductsForFilter.map((prod) => {
                const excluded = excludedProductIds.includes(prod.id);
                return (
                  <button
                    key={prod.id}
                    type="button"
                    aria-pressed={excluded}
                    className={`v4-pill-btn ${excluded ? "v4-exclude-active" : ""}`}
                    onClick={() => toggleExcludedProduct(prod.id)}
                  >
                    {excluded ? `✕ ${prod.name}` : prod.name}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* KPI Cards */}
      <section className="v4-kpi-grid">
        <article className="v4-kpi">
          <span>ยอดขายสุทธิหลังโปรฯ (ก่อนหัก GP)</span>
          <strong>{money(sales)}</strong>
          <small>{completed.length} ออเดอร์เสร็จสิ้น</small>
        </article>
        <article className="v4-kpi">
          <span>จำนวนแก้ว / สกู๊ปที่ขายได้</span>
          <strong>{cups}</strong>
          <small>
            {activeExclusionTotal > 0
              ? `กรองตัด ${excludedCount} รายการแล้ว`
              : "รวมทุกรายการ"}
          </small>
        </article>
        <article className="v4-kpi">
          <span>ยอดเฉลี่ย / ออเดอร์</span>
          <strong>
            {money(completed.length ? sales / completed.length : 0)}
          </strong>
          <small>เฉพาะบิลเสร็จสิ้น</small>
        </article>
        <article className="v4-kpi">
          <span>ส่วนลดโปรโมชั่นรวม</span>
          <strong style={{ color: "#b02655" }}>
            {money(promoDiscountTotal)}
          </strong>
          <small>ส่วนลดรวมทั้งหมด {money(totalDiscount)}</small>
        </article>
      </section>

      {/* End-of-Day Net Payout Card — Exact GP + 7% VAT on GP Formula */}
      <section className="v4-payout-card" aria-label="สรุปยอดรับจริงปิดวัน">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            flexWrap: "wrap",
            gap: "0.75rem",
          }}
        >
          <div>
            <p className="v4-eyebrow">End-of-Day Net Payout · GP + VAT 7%</p>
            <h2 style={{ fontSize: "1.2rem", fontWeight: 950 }}>
              ประมาณการยอดรับจริงสุทธิหลังหัก GP และ VAT 7% ของ GP
            </h2>
            <small style={{ color: "#4f4961" }}>
              สูตร: ยอดขายหลังโปรฯ − (ยอดขาย × GP%) − (ค่า GP × 7%)
            </small>
          </div>
          <div style={{ display: "flex", gap: "0.55rem", flexWrap: "wrap" }}>
            <label className="v4-field" style={{ width: 126 }}>
              <span>GP LINE MAN (%)</span>
              <input
                type="number"
                min={0}
                max={60}
                step="0.5"
                value={linemanGpPercent}
                onChange={(e) =>
                  setLinemanGpPercent(
                    Math.max(0, Math.min(60, Number(e.target.value) || 0)),
                  )
                }
                aria-label="GP LINE MAN เปอร์เซ็นต์"
              />
            </label>
            <label className="v4-field" style={{ width: 112 }}>
              <span>GP Grab (%)</span>
              <input
                type="number"
                min={0}
                max={60}
                step="0.5"
                value={grabGpPercent}
                onChange={(e) =>
                  setGrabGpPercent(
                    Math.max(0, Math.min(60, Number(e.target.value) || 0)),
                  )
                }
                aria-label="GP Grab เปอร์เซ็นต์"
              />
            </label>
          </div>
        </div>

        <div className="v4-payout-grid">
          <div className="v4-payout-item">
            <small>เงินสด + โอน + โครงการ</small>
            <strong>{money(cashTotal + transferTotal + projectTotal)}</strong>
            <small style={{ color: "#68627a" }}>
              สด {money(cashTotal)} · โอน {money(transferTotal)} · โครงการ{" "}
              {money(projectTotal)}
            </small>
          </div>

          {/* LINE MAN Detailed Breakdown */}
          <div className="v4-payout-item">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.35rem",
                flexWrap: "wrap",
              }}
            >
              <small style={{ fontWeight: 800 }}>LINE MAN สุทธิ</small>
              <span className="v4-badge v4-badge-amber">
                รวมหัก {lmPayout.effectiveRatePercent}%
              </span>
            </div>
            <strong>{moneyDecimal(lmPayout.netPayout)}</strong>
            <div className="v4-gp-breakdown">
              <span>ยอดขายหลังโปรฯ: {moneyDecimal(lmPayout.postPromoSales)}</span>
              <span>
                หัก GP ({lmPayout.gpRatePercent}%): -
                {moneyDecimal(lmPayout.gpFee)}
              </span>
              <span>
                หัก VAT 7% ของ GP: -{moneyDecimal(lmPayout.vatOnGp)}
              </span>
            </div>
          </div>

          {/* Grab Detailed Breakdown */}
          <div className="v4-payout-item">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.35rem",
                flexWrap: "wrap",
              }}
            >
              <small style={{ fontWeight: 800 }}>Grab สุทธิ</small>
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
                หัก GP ({grabPayout.gpRatePercent}%): -
                {moneyDecimal(grabPayout.gpFee)}
              </span>
              <span>
                หัก VAT 7% ของ GP: -{moneyDecimal(grabPayout.vatOnGp)}
              </span>
            </div>
          </div>

          <div
            className="v4-payout-item"
            style={{ background: "#1f7a44", color: "#fff" }}
          >
            <small style={{ color: "#d5f5e2" }}>รวมรับจริงประมาณการ</small>
            <strong style={{ color: "#fff", fontSize: "1.45rem" }}>
              {moneyDecimal(estimatedGrandNet)}
            </strong>
            <small style={{ color: "#d5f5e2" }}>
              หักค่า GP + VAT 7% รวม {moneyDecimal(totalPlatformDeduction)}
            </small>
            <small style={{ color: "#d5f5e2" }}>
              รวมก่อนหัก GP ก่อนหัก VAT {moneyDecimal(sales)}
            </small>
          </div>
        </div>
      </section>

      {/* Channel & Payment Breakdown */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
          gap: "0.85rem",
        }}
      >
        <article className="v4-card">
          <h2 style={{ fontSize: "1.02rem", marginBottom: "0.6rem" }}>
            ยอดขายตามช่องทาง
          </h2>
          <div className="v4-table-wrap">
            <table className="v4-table">
              <thead>
                <tr>
                  <th>ช่องทาง</th>
                  <th>บิล</th>
                  <th>ยอดขาย</th>
                </tr>
              </thead>
              <tbody>
                {channelReport.channels.map((row) => (
                  <tr key={row.channel}>
                    <td>
                      <span
                        style={{
                          display: "inline-block",
                          width: 10,
                          height: 10,
                          borderRadius: 99,
                          background: salesChannelColors[row.channel],
                          marginRight: 8,
                        }}
                      />
                      {channelLabels[row.channel]}
                    </td>
                    <td>{row.orderCount}</td>
                    <td>
                      <strong>{money(row.sales)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        <article className="v4-card">
          <h2 style={{ fontSize: "1.02rem", marginBottom: "0.6rem" }}>
            ยอดขายตามวิธีชำระเงิน
          </h2>
          <div className="v4-table-wrap">
            <table className="v4-table">
              <thead>
                <tr>
                  <th>วิธีชำระ</th>
                  <th>ยอดรวม</th>
                </tr>
              </thead>
              <tbody>
                {paymentReport.methods.map((row) => (
                  <tr key={row.paymentMethod}>
                    <td>{paymentMethodLabel(row.paymentMethod)}</td>
                    <td>
                      <strong>{money(row.sales)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      </div>

      {/* Hourly Channel Stacked Bar Chart */}
      <article className="v4-card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "0.5rem",
            marginBottom: "0.75rem",
          }}
        >
          <h2 style={{ fontSize: "1.02rem" }}>
            กราฟยอดขายรายชั่วโมง (แยกช่องทาง)
          </h2>
          <div
            style={{
              display: "flex",
              gap: "0.65rem",
              flexWrap: "wrap",
              fontSize: "0.78rem",
            }}
          >
            {reportChannels.map((ch) => (
              <span
                key={ch}
                style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
              >
                <i
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 3,
                    background: salesChannelColors[ch],
                    display: "inline-block",
                  }}
                />
                {channelLabels[ch]}
              </span>
            ))}
          </div>
        </div>
        <div className="v4-chart-bars">
          {channelReport.hourly.map((bucket) => (
            <div className="v4-chart-row" key={bucket.hour}>
              <span style={{ fontWeight: 700, color: "#68627a" }}>
                {bucket.label}
              </span>
              <div className="v4-bar-track">
                {reportChannels.map((ch) => {
                  const val = bucket.channels[ch];
                  if (val <= 0) return null;
                  return (
                    <span
                      key={ch}
                      title={`${channelLabels[ch]}: ${money(val)}`}
                      style={{
                        width: `${(val / maxHourly) * 100}%`,
                        background: salesChannelColors[ch],
                        height: "100%",
                        display: "block",
                      }}
                    />
                  );
                })}
              </div>
              <strong style={{ textAlign: "right" }}>
                {money(bucket.total)}
              </strong>
            </div>
          ))}
        </div>
      </article>

      {/* Top Products & Toppings */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit, minmax(min(100%, 300px), 1fr))",
          gap: "0.85rem",
        }}
      >
        <article className="v4-card">
          <h2 style={{ fontSize: "1.02rem", marginBottom: "0.6rem" }}>
            เมนูขายดี
          </h2>
          <div
            style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}
          >
            {topProducts.slice(0, 6).map(([name, count], idx) => (
              <div
                key={name}
                className="v4-chart-row"
                style={{ gridTemplateColumns: "1fr 120px 36px" }}
              >
                <span style={{ fontWeight: idx === 0 ? 850 : 650 }}>
                  {name}
                </span>
                <div className="v4-bar-track" style={{ height: 10 }}>
                  <span
                    style={{
                      width: `${(count / (topProducts[0]?.[1] || 1)) * 100}%`,
                      background: "linear-gradient(90deg, #7161ad, #a594d9)",
                      display: "block",
                      height: "100%",
                    }}
                  />
                </div>
                <strong style={{ textAlign: "right" }}>{count}</strong>
              </div>
            ))}
          </div>
        </article>
        <article className="v4-card">
          <h2 style={{ fontSize: "1.02rem", marginBottom: "0.6rem" }}>
            ท็อปปิ้ง / ตัวเลือกยอดนิยม
          </h2>
          <div
            style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}
          >
            {topToppings.slice(0, 6).map(([name, count], idx) => (
              <div
                key={name}
                className="v4-chart-row"
                style={{ gridTemplateColumns: "1fr 120px 36px" }}
              >
                <span style={{ fontWeight: idx === 0 ? 850 : 650 }}>
                  {name}
                </span>
                <div className="v4-bar-track" style={{ height: 10 }}>
                  <span
                    style={{
                      width: `${(count / (topToppings[0]?.[1] || 1)) * 100}%`,
                      background: "linear-gradient(90deg, #56a66f, #9cd3ad)",
                      display: "block",
                      height: "100%",
                    }}
                  />
                </div>
                <strong style={{ textAlign: "right" }}>{count}</strong>
              </div>
            ))}
          </div>
        </article>
      </div>
    </div>
  );
}
