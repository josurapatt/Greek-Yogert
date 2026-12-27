import { Download } from "lucide-react";
import { useState } from "react";
import { businessDate, channelLabels, money, paymentMethodLabel } from "../../lib";
import {
  aggregatePaymentMethodSales,
  aggregateSalesChannels,
  buildOrderExportRows,
  completedSalesSummary,
  reportChannels,
  salesChannelColors,
} from "../../reporting";
import { useV4Mockup } from "../mockContext";

export default function V4ReportsView() {
  const {
    orders,
    linemanGpPercent,
    setLinemanGpPercent,
    grabGpPercent,
    setGrabGpPercent,
    showNotice,
  } = useV4Mockup();
  const [range, setRange] = useState<"today" | "all">("all");

  const todayStr = businessDate();
  const scoped =
    range === "today"
      ? orders.filter((o) => o.businessDate === todayStr)
      : orders;
  const { completed, sales, cups, promoDiscountTotal, totalDiscount } =
    completedSalesSummary(scoped);
  const channelReport = aggregateSalesChannels(completed);
  const paymentReport = aggregatePaymentMethodSales(completed);

  const lmSales =
    channelReport.channels.find((c) => c.channel === "Lineman")?.sales ?? 0;
  const grabSales =
    channelReport.channels.find((c) => c.channel === "Grab")?.sales ?? 0;
  const lmNet = Math.round(lmSales * (1 - linemanGpPercent / 100));
  const grabNet = Math.round(grabSales * (1 - grabGpPercent / 100));
  const cashTotal =
    paymentReport.methods.find((m) => m.paymentMethod === "สด")?.sales ?? 0;
  const transferTotal =
    paymentReport.methods.find((m) => m.paymentMethod === "โอน")?.sales ?? 0;
  const projectTotal =
    paymentReport.methods.find((m) => m.paymentMethod === "โครงการ")?.sales ?? 0;
  const estimatedGrandNet = cashTotal + transferTotal + projectTotal + lmNet + grabNet;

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
          <p>สรุปยอดสุทธิหลังหัก GP แพลตฟอร์ม · กราฟรายชั่วโมงแยกช่องทาง · ส่งออก Excel</p>
        </div>
        <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
          <button
            type="button"
            className={`v4-pill-btn ${range === "today" ? "active" : ""}`}
            onClick={() => setRange("today")}
          >
            วันนี้
          </button>
          <button
            type="button"
            className={`v4-pill-btn ${range === "all" ? "active" : ""}`}
            onClick={() => setRange("all")}
          >
            ทั้งหมด ({completed.length} บิล)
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

      {/* KPI Cards */}
      <section className="v4-kpi-grid">
        <article className="v4-kpi">
          <span>ยอดขายรวม (ก่อนหัก GP)</span>
          <strong>{money(sales)}</strong>
          <small>{completed.length} ออเดอร์เสร็จสิ้น</small>
        </article>
        <article className="v4-kpi">
          <span>จำนวนแก้ว</span>
          <strong>{cups}</strong>
          <small>แก้วทั้งหมด</small>
        </article>
        <article className="v4-kpi">
          <span>ยอดเฉลี่ย / ออเดอร์</span>
          <strong>{money(completed.length ? sales / completed.length : 0)}</strong>
          <small>เฉพาะบิลเสร็จสิ้น</small>
        </article>
        <article className="v4-kpi">
          <span>ส่วนลดโปรโมชั่นรวม</span>
          <strong style={{ color: "#b02655" }}>{money(promoDiscountTotal)}</strong>
          <small>ส่วนลดรวมทั้งหมด {money(totalDiscount)}</small>
        </article>
      </section>

      {/* End-of-Day Net Payout Card (V4 Upgrade) */}
      <section className="v4-payout-card" aria-label="สรุปยอดรับจริงปิดวัน">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "0.75rem" }}>
          <div>
            <p className="v4-eyebrow">End-of-Day Net Payout (V4 Upgrade)</p>
            <h2 style={{ fontSize: "1.2rem", fontWeight: 950 }}>
              ประมาณการยอดรับจริงสุทธิหลังหัก GP
            </h2>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.4rem" }}>
            <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
              <label className="v4-field" style={{ width: 120 }}>
                <span>GP LINE MAN (%)</span>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={linemanGpPercent}
                  onChange={(e) =>
                    setLinemanGpPercent(Math.max(0, Math.min(60, Number(e.target.value) || 0)))
                  }
                />
              </label>
              <label className="v4-field" style={{ width: 110 }}>
                <span>GP Grab (%)</span>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={grabGpPercent}
                  onChange={(e) =>
                    setGrabGpPercent(Math.max(0, Math.min(60, Number(e.target.value) || 0)))
                  }
                />
              </label>
            </div>
            <div style={{ display: "flex", gap: "0.3rem", flexWrap: "wrap" }}>
              {[25, 30, 32].map((gp) => (
                <button
                  key={gp}
                  type="button"
                  className={`v4-pill-btn ${linemanGpPercent === gp && grabGpPercent === gp ? "active" : ""}`}
                  style={{ minHeight: 44, padding: "0 0.7rem", fontSize: "0.78rem" }}
                  onClick={() => {
                    setLinemanGpPercent(gp);
                    setGrabGpPercent(gp);
                  }}
                >
                  ตั้งคู่ {gp}%
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="v4-payout-grid">
          <div className="v4-payout-item">
            <small>เงินสด + โอน + โครงการ</small>
            <strong>{money(cashTotal + transferTotal + projectTotal)}</strong>
            <small style={{ color: "#68627a" }}>
              สด {money(cashTotal)} · โอน {money(transferTotal)} · โครงการ {money(projectTotal)}
            </small>
          </div>
          <div className="v4-payout-item">
            <small>LINE MAN สุทธิ (หัก GP {linemanGpPercent}%)</small>
            <strong>{money(lmNet)}</strong>
            <small style={{ color: "#68627a" }}>ยอดขายหน้าแอป {money(lmSales)}</small>
          </div>
          <div className="v4-payout-item">
            <small>Grab สุทธิ (หัก GP {grabGpPercent}%)</small>
            <strong>{money(grabNet)}</strong>
            <small style={{ color: "#68627a" }}>ยอดขายหน้าแอป {money(grabSales)}</small>
          </div>
          <div className="v4-payout-item" style={{ background: "#1f7a44", color: "#fff" }}>
            <small style={{ color: "#d5f5e2" }}>รวมรับจริงประมาณการ</small>
            <strong style={{ color: "#fff", fontSize: "1.55rem" }}>
              {money(estimatedGrandNet)}
            </strong>
            <small style={{ color: "#d5f5e2" }}>
              หักค่า GP รวม {money(lmSales - lmNet + (grabSales - grabNet))}
            </small>
          </div>
        </div>
      </section>

      {/* Channel & Payment Breakdown */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", gap: "0.85rem" }}>
        <article className="v4-card">
          <h2 style={{ fontSize: "1.02rem", marginBottom: "0.6rem" }}>ยอดขายตามช่องทาง</h2>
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
                    <td><strong>{money(row.sales)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        <article className="v4-card">
          <h2 style={{ fontSize: "1.02rem", marginBottom: "0.6rem" }}>ยอดขายตามวิธีชำระเงิน</h2>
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
                    <td><strong>{money(row.sales)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      </div>

      {/* Hourly Channel Stacked Bar Chart */}
      <article className="v4-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem", marginBottom: "0.75rem" }}>
          <h2 style={{ fontSize: "1.02rem" }}>กราฟยอดขายรายชั่วโมง (แยกช่องทาง)</h2>
          <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap", fontSize: "0.78rem" }}>
            {reportChannels.map((ch) => (
              <span key={ch} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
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
              <span style={{ fontWeight: 700, color: "#68627a" }}>{bucket.label}</span>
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
              <strong style={{ textAlign: "right" }}>{money(bucket.total)}</strong>
            </div>
          ))}
        </div>
      </article>

      {/* Top Products & Toppings */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: "0.85rem" }}>
        <article className="v4-card">
          <h2 style={{ fontSize: "1.02rem", marginBottom: "0.6rem" }}>เมนูขายดี</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
            {topProducts.slice(0, 6).map(([name, count], idx) => (
              <div key={name} className="v4-chart-row" style={{ gridTemplateColumns: "1fr 120px 36px" }}>
                <span style={{ fontWeight: idx === 0 ? 850 : 650 }}>{name}</span>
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
          <h2 style={{ fontSize: "1.02rem", marginBottom: "0.6rem" }}>ท็อปปิ้ง / ตัวเลือกยอดนิยม</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
            {topToppings.slice(0, 6).map(([name, count], idx) => (
              <div key={name} className="v4-chart-row" style={{ gridTemplateColumns: "1fr 120px 36px" }}>
                <span style={{ fontWeight: idx === 0 ? 850 : 650 }}>{name}</span>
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
