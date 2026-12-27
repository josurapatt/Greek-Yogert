import {
  Check,
  Copy,
  Download,
  Lock,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { DEV_PIN } from "../../devMode";
import { formatThaiDateTime } from "../../lib";
import { getMenuImage } from "../../menuImages";
import { useV4Mockup } from "../mockContext";
import V4Thumb from "./V4Thumb";

type DevTab = "images" | "backup" | "health";

export default function V4DevView() {
  const {
    products,
    productImages,
    optionGroups,
    orders,
    devUnlocked,
    setDevUnlocked,
    showLegacyFields,
    setShowLegacyFields,
    lastBackupAt,
    exportBackupJson,
    importBackupJson,
    showNotice,
  } = useV4Mockup();

  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState("");
  const [tab, setTab] = useState<DevTab>("images");
  const [copiedId, setCopiedId] = useState("");
  const [backupMsg, setBackupMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const handleUnlock = (e: FormEvent) => {
    e.preventDefault();
    if (pin.trim() !== DEV_PIN) {
      setPinError("รหัส PIN ไม่ถูกต้อง (Mockup ใช้ 1234)");
      return;
    }
    setDevUnlocked(true);
    setPin("");
    setPinError("");
  };

  const handleCopy = async (id: string) => {
    try {
      await navigator.clipboard?.writeText(id);
    } catch {
      // Clipboard may be blocked in restricted browser contexts.
    }
    setCopiedId(id);
    window.setTimeout(
      () => setCopiedId((curr) => (curr === id ? "" : curr)),
      1500,
    );
  };

  const handleDownloadBackup = () => {
    const payload = exportBackupJson();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([payload], { type: "application/json" }),
    );
    link.download = `greek-more-v4-mockup-backup.json`;
    link.click();
    URL.revokeObjectURL(link.href);
    setBackupMsg("ดาวน์โหลดไฟล์สำรอง JSON v2 (Mockup) เรียบร้อย");
  };

  const handleRestore = async (file?: File) => {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const res = importBackupJson(parsed);
      setBackupMsg(res.message);
    } catch {
      setBackupMsg("ไฟล์ JSON ไม่ถูกต้อง");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  if (!devUnlocked) {
    return (
      <div className="v4-page narrow">
        <form
          className="v4-card"
          onSubmit={handleUnlock}
          style={{
            maxWidth: 440,
            margin: "2rem auto",
            padding: "1.6rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.9rem",
            textAlign: "center",
          }}
        >
          <div
            style={{
              width: 56,
              height: 56,
              margin: "0 auto",
              borderRadius: 16,
              background: "#ebe6f6",
              color: "#57468f",
              display: "grid",
              placeItems: "center",
            }}
          >
            <Lock />
          </div>
          <div>
            <p className="v4-eyebrow">Developer Tools</p>
            <h1 style={{ fontSize: "1.45rem" }}>โหมดผู้ดูแลระบบ (Dev)</h1>
            <p style={{ fontSize: "0.86rem", color: "#68627a", marginTop: "0.25rem" }}>
              กรอกรหัส PIN 4 หลัก (<code>1234</code>) เพื่อเข้าใช้งาน
            </p>
          </div>
          <label className="v4-field" style={{ textAlign: "left" }}>
            <span>รหัส PIN 4 หลัก</span>
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              placeholder="••••"
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                setPinError("");
              }}
              aria-label="รหัส PIN 4 หลัก"
            />
          </label>
          {pinError && <div className="v4-notice error">{pinError}</div>}
          <button type="submit" className="v4-btn v4-btn-primary v4-btn-block">
            <ShieldCheck /> ปลดล็อกโหมด Dev
          </button>
          <Link to="/v4-mockup/settings" className="v4-btn v4-btn-secondary">
            กลับหน้าตั้งค่าร้าน
          </Link>
        </form>
      </div>
    );
  }

  return (
    <div className="v4-page narrow">
      <div className="v4-page-head">
        <div>
          <p className="v4-eyebrow">Developer Tools · Unlocked</p>
          <h1>โหมดผู้ดูแลระบบ (Dev)</h1>
          <p>จัดการ Mapping รูปภาพ, Backup/Restore JSON v2, สุขภาพระบบ และ Legacy Fields</p>
        </div>
        <button
          type="button"
          className="v4-btn v4-btn-secondary"
          onClick={() => {
            setDevUnlocked(false);
            showNotice("ล็อกโหมด Dev แล้ว");
          }}
        >
          <Lock /> ล็อกโหมด Dev
        </button>
      </div>

      <div className="v4-tabs" role="tablist" aria-label="หมวดเครื่องมือ Dev">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "images"}
          className={`v4-tab ${tab === "images" ? "active" : ""}`}
          onClick={() => setTab("images")}
        >
          รูปภาพ &amp; ID ({products.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "backup"}
          className={`v4-tab ${tab === "backup" ? "active" : ""}`}
          onClick={() => setTab("backup")}
        >
          Backup / Restore v2
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "health"}
          className={`v4-tab ${tab === "health" ? "active" : ""}`}
          onClick={() => setTab("health")}
        >
          สุขภาพระบบ &amp; Legacy
        </button>
      </div>

      {tab === "images" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          {[...products]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((product) => {
              const staticSrc = getMenuImage(product.id, product.name);
              const hasImg = Boolean(productImages[product.id] || staticSrc);
              return (
                <div
                  key={product.id}
                  className="v4-card"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.75rem",
                    flexWrap: "wrap",
                  }}
                >
                  <V4Thumb product={product} uploadedUrl={productImages[product.id]} />
                  <div style={{ flex: "1 1 180px", minWidth: 0 }}>
                    <strong>{product.name}</strong>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap", marginTop: "0.15rem" }}>
                      <code style={{ fontSize: "0.78rem", color: "#57468f" }}>
                        {product.id}
                      </code>
                      <button
                        type="button"
                        className="v4-btn v4-btn-secondary"
                        style={{ padding: "0 0.65rem", fontSize: "0.78rem" }}
                        onClick={() => void handleCopy(product.id)}
                      >
                        {copiedId === product.id ? <Check size={14} /> : <Copy size={14} />}
                        {copiedId === product.id ? "คัดลอกแล้ว" : "คัดลอก"}
                      </button>
                    </div>
                  </div>
                  <span className={`v4-badge ${hasImg ? "v4-badge-green" : "v4-badge-amber"}`}>
                    {productImages[product.id]
                      ? "อัปโหลดเอง"
                      : staticSrc
                        ? "รูปจากโปสเตอร์"
                        : "ใช้อีโมจิ"}
                  </span>
                </div>
              );
            })}
        </div>
      )}

      {tab === "backup" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
          {backupMsg && <div className="v4-notice success">{backupMsg}</div>}
          <section className="v4-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
            <div>
              <h2 style={{ fontSize: "1.05rem" }}>สำรองข้อมูล JSON v2</h2>
              <small style={{ color: "#68627a" }}>
                รวม {products.length} เมนู, {optionGroups.length} กลุ่มตัวเลือก, โปรโมชั่น, ค่าแยกท็อปปิ้ง, {orders.length} ออเดอร์
                <br />
                สำรองล่าสุด: {lastBackupAt ? formatThaiDateTime(lastBackupAt) : "ยังไม่เคยสำรองในเซสชันนี้"}
              </small>
            </div>
            <button type="button" className="v4-btn v4-btn-primary" onClick={handleDownloadBackup}>
              <Download /> ดาวน์โหลด JSON v2
            </button>
          </section>
          <section className="v4-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
            <div>
              <h2 style={{ fontSize: "1.05rem" }}>กู้คืนข้อมูลสำรอง (In-Memory)</h2>
              <small style={{ color: "#68627a" }}>
                ทดลองอัปโหลด JSON ได้อย่างปลอดภัย ไม่กระทบฐานข้อมูล Production
              </small>
            </div>
            <input
              ref={fileRef}
              hidden
              type="file"
              accept="application/json"
              onChange={(e) => void handleRestore(e.target.files?.[0])}
            />
            <button
              type="button"
              className="v4-btn v4-btn-secondary"
              onClick={() => fileRef.current?.click()}
            >
              <Upload /> เลือกไฟล์ JSON
            </button>
          </section>
        </div>
      )}

      {tab === "health" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
          <section className="v4-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem" }}>
            <div>
              <h2 style={{ fontSize: "1.02rem" }}>แสดงฟิลด์ Legacy และเทคนิคในหน้าจัดการเมนู</h2>
              <small style={{ color: "#68627a" }}>
                แสดง ID ถาวร, optionMode และ disabledSource
              </small>
            </div>
            <label className="v4-switch">
              <input
                type="checkbox"
                checked={showLegacyFields}
                onChange={(e) => setShowLegacyFields(e.target.checked)}
                aria-label="แสดงฟิลด์ Legacy"
              />
              <span />
            </label>
          </section>

          <section className="v4-card" style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
            <h2 style={{ fontSize: "1.02rem", marginBottom: "0.25rem" }}>สุขภาพระบบ (Mockup Environment)</h2>
            <p><strong>โหมดฐานข้อมูล:</strong> In-Memory Prototype (Zero Firestore Calls)</p>
            <p><strong>เขตเวลา:</strong> Asia/Bangkok (UTC+7)</p>
            <p><strong>เมนูทั้งหมด:</strong> {products.length} รายการ</p>
            <p><strong>กลุ่มตัวเลือก V3:</strong> {optionGroups.length} กลุ่ม</p>
            <p><strong>Production App Check:</strong> Disabled (Isolated)</p>
          </section>
        </div>
      )}
    </div>
  );
}
