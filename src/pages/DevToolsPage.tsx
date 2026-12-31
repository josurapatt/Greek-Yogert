import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  FileJson,
  Lock,
  ShieldCheck,
  Upload,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { Link } from "react-router-dom";
import {
  getAppCheckDiagnostics,
  subscribeToAppCheckDiagnostics,
} from "../appCheckDiagnostics";
import CustomerOrderingOperationsPanel from "../components/CustomerOrderingOperationsPanel";
import ProductImage from "../components/ProductImage";
import {
  DEV_PIN,
  isDevUnlocked,
  setDevUnlocked,
  setShowLegacyFields,
  useShowLegacyFields,
} from "../devMode";
import { db, firebaseReady } from "../firebase";
import { formatThaiDateTime } from "../lib";
import { getMenuImage } from "../menuImages";
import { readPrivateOptionGroups } from "../optionCatalogueRepository";
import { useProductImages } from "../productImages";
import { loadAllOrdersForBackup } from "../staffFirestore";
import { useAuth, useData } from "../store";

type DevTab = "images" | "backup" | "health";

export default function DevToolsPage() {
  const {
    products,
    optionGroups,
    promotions,
    packagingPricing,
    catalogueError,
    syncError,
    loading,
    orders,
    importBackup,
  } = useData();
  const { user } = useAuth();
  const uploadedImages = useProductImages();
  const showLegacyFields = useShowLegacyFields();
  const input = useRef<HTMLInputElement>(null);
  const copiedTimerRef = useRef<number | null>(null);

  const [unlocked, setUnlocked] = useState(() => isDevUnlocked());
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState("");
  const [activeTab, setActiveTab] = useState<DevTab>("images");
  const [copiedId, setCopiedId] = useState("");
  const [lastBackup, setLastBackup] = useState(
    localStorage.getItem("gym-last-backup") || "",
  );
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"success" | "error">(
    "success",
  );
  const [backingUp, setBackingUp] = useState(false);
  const [pendingRestoreFile, setPendingRestoreFile] = useState<File | null>(
    null,
  );
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const appCheckDiagnostics = useSyncExternalStore(
    subscribeToAppCheckDiagnostics,
    getAppCheckDiagnostics,
    getAppCheckDiagnostics,
  );

  const unlock = (event: FormEvent) => {
    event.preventDefault();
    if (pin.trim() !== DEV_PIN) {
      setPinError("รหัส PIN ไม่ถูกต้อง");
      return;
    }
    setDevUnlocked(true);
    setUnlocked(true);
    setPin("");
    setPinError("");
  };

  const lock = () => {
    setDevUnlocked(false);
    setUnlocked(false);
    setPin("");
  };

  const copyId = async (id: string) => {
    if (!navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(id);
    } catch {
      return;
    }
    setCopiedId(id);
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      setCopiedId((current) => (current === id ? "" : current));
      copiedTimerRef.current = null;
    }, 1500);
  };

  const backup = async () => {
    try {
      setBackingUp(true);
      if (loading) {
        setMessageTone("error");
        setMessage(
          "กำลังโหลดข้อมูลร้านจากฐานข้อมูล กรุณารอให้โหลดเสร็จก่อนสร้างไฟล์สำรอง",
        );
        return;
      }
      if (syncError) {
        setMessageTone("error");
        setMessage(
          `ไม่สามารถสำรองข้อมูลได้เนื่องจากข้อมูลซิงก์ไม่สมบูรณ์ (${syncError}) จึงไม่สร้างไฟล์สำรองที่ไม่ครบ`,
        );
        return;
      }
      if (catalogueError) {
        setMessageTone("error");
        setMessage(
          "ไม่สามารถสำรองข้อมูลกลุ่มตัวเลือกได้ในขณะนี้ จึงไม่สร้างไฟล์สำรองที่ไม่ครบ",
        );
        return;
      }
      const [backupOrders, backupOptionGroups] = await Promise.all([
        db
          ? loadAllOrdersForBackup(db)
          : Promise.resolve({ rows: orders, complete: true }),
        db ? readPrivateOptionGroups(db) : Promise.resolve(optionGroups),
      ]);
      if (!backupOrders.complete) {
        setMessageTone("error");
        setMessage(
          "ข้อมูลออเดอร์เกินขีดจำกัด 5,000 รายการ จึงไม่สร้างไฟล์สำรองที่ไม่ครบ",
        );
        return;
      }
      const createdAt = new Date().toISOString();
      const payload = JSON.stringify(
        {
          version: 2,
          createdAt,
          products,
          optionGroups: backupOptionGroups,
          promotions,
          packagingPricing,
          orders: backupOrders.rows,
        },
        null,
        2,
      );
      const objectUrl = URL.createObjectURL(
        new Blob([payload], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `greek-more-backup-${createdAt.slice(0, 10)}.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      localStorage.setItem("gym-last-backup", createdAt);
      setLastBackup(createdAt);
      setMessageTone("success");
      setMessage("สำรองข้อมูลเรียบร้อย");
    } catch (cause) {
      setMessageTone("error");
      setMessage(
        cause instanceof Error ? cause.message : "สำรองข้อมูลไม่สำเร็จ",
      );
    } finally {
      setBackingUp(false);
    }
  };

  const requestRestore = (file?: File) => {
    if (!file) return;
    setPendingRestoreFile(file);
    if (input.current) input.current.value = "";
  };

  const confirmRestore = async () => {
    if (!pendingRestoreFile || restoring) return;
    try {
      setRestoring(true);
      const data = JSON.parse(await pendingRestoreFile.text());
      await importBackup(data);
      setMessageTone("success");
      setMessage("นำเข้าข้อมูลเรียบร้อย");
      setPendingRestoreFile(null);
    } catch (reason) {
      setMessageTone("error");
      setMessage(reason instanceof Error ? reason.message : "นำเข้าไม่สำเร็จ");
      setPendingRestoreFile(null);
    } finally {
      setRestoring(false);
    }
  };

  if (!unlocked) {
    return (
      <div className="page narrow dev-gate-page">
        <Link className="back-link" to="/settings">
          <ArrowLeft /> กลับหน้าตั้งค่าร้าน
        </Link>
        <form className="dev-pin-card" onSubmit={unlock}>
          <div className="settings-icon">
            <Lock />
          </div>
          <p className="eyebrow">Developer Tools</p>
          <h1>โหมดผู้ดูแลระบบ (Dev)</h1>
          <p>กรอกรหัส PIN 4 หลักเพื่อเข้าถึงเครื่องมือจัดการข้อมูลและสุขภาพระบบ</p>
          <label>
            รหัส PIN
            <input
              aria-label="รหัส PIN 4 หลัก"
              type="password"
              inputMode="numeric"
              maxLength={4}
              placeholder="••••"
              value={pin}
              onChange={(event) => {
                setPin(event.target.value);
                setPinError("");
              }}
              autoComplete="off"
            />
          </label>
          {pinError && (
            <p className="validation" role="alert">
              {pinError}
            </p>
          )}
          <button className="primary large" type="submit">
            <ShieldCheck /> ปลดล็อก
          </button>
        </form>
      </div>
    );
  }

  const sortedProducts = [...products].sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  return (
    <div className="page narrow">
      <Link className="back-link" to="/settings">
        <ArrowLeft /> กลับหน้าตั้งค่าร้าน
      </Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">Developer Tools</p>
          <h1>โหมดผู้ดูแลระบบ (Dev)</h1>
          <p>เครื่องมือเฉพาะผู้ดูแลระบบ แยกออกจากหน้างานประจำวันของพนักงาน</p>
        </div>
        <button className="secondary" type="button" onClick={lock}>
          <Lock /> ล็อกโหมด Dev
        </button>
      </div>

      <div className="page-tabs" role="tablist" aria-label="หมวดเครื่องมือ Dev">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "images"}
          className={activeTab === "images" ? "tab active" : "tab"}
          onClick={() => setActiveTab("images")}
        >
          รูปภาพ &amp; ID
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "backup"}
          className={activeTab === "backup" ? "tab active" : "tab"}
          onClick={() => setActiveTab("backup")}
        >
          ข้อมูลถาวร (Backup/Restore)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "health"}
          className={activeTab === "health" ? "tab active" : "tab"}
          onClick={() => setActiveTab("health")}
        >
          สุขภาพระบบ &amp; Legacy
        </button>
      </div>

      {activeTab === "images" && (
        <section className="dev-panel" role="tabpanel">
          <div className="section-heading">
            <h2>รหัสสินค้าและสถานะรูปภาพ</h2>
            <p>
              วางไฟล์ต้นฉบับใน <code>raw-images/</code> แล้วรัน{" "}
              <code>pnpm images:menu</code> จากนั้นลงทะเบียนพาธใน{" "}
              <code>src/menuImages.ts</code>
            </p>
          </div>
          <div className="dev-image-list">
            {sortedProducts.map((product) => {
              const mappedSrc = getMenuImage(product.id, product.name);
              const uploaded = uploadedImages[product.id];
              const hasImage = Boolean(mappedSrc || uploaded);
              const isCopied = copiedId === product.id;
              return (
                <article className="dev-image-row" key={product.id}>
                  <ProductImage
                    product={product}
                    emojiClassName="availability-emoji"
                  />
                  <div className="dev-image-info">
                    <strong>{product.name}</strong>
                    <div className="dev-id-line">
                      <code>{product.id}</code>
                      <button
                        type="button"
                        className="inline-helper-btn"
                        onClick={() => void copyId(product.id)}
                      >
                        {isCopied ? <Check /> : <Copy />}
                        {isCopied ? "คัดลอกแล้ว" : "คัดลอก ID"}
                      </button>
                    </div>
                    <small>
                      {mappedSrc
                        ? mappedSrc
                        : uploaded
                          ? "อัปโหลดแล้ว (product_images)"
                          : `ยังไม่ผูก · พาธที่แนะนำ: /images/menu/${product.id}.webp`}
                    </small>
                  </div>
                  <span
                    className={`status ${hasImage ? "completed" : "pending"}`}
                  >
                    {hasImage ? "มีรูปภาพ" : "ยังไม่ผูก (ใช้อีโมจิ)"}
                  </span>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {activeTab === "backup" && (
        <section role="tabpanel">
          {message && (
            <div
              className={
                messageTone === "error" ? "notice error" : "notice success"
              }
              role={messageTone === "error" ? "alert" : "status"}
            >
              {message}
            </div>
          )}
          <div className="notice">
            <strong>คำเตือน:</strong> การกู้คืนไฟล์ JSON จะเขียนทับข้อมูลสินค้า
            กลุ่มตัวเลือก ออเดอร์ และ Public Projection ที่มี ID ตรงกันทันที
          </div>
          <section className="settings-card">
            <div className="settings-icon">
              <FileJson />
            </div>
            <div>
              <h2>สำรองข้อมูลด้วยตนเอง</h2>
              <p>
                ดาวน์โหลดสินค้า กลุ่มตัวเลือก และออเดอร์ทั้งหมดเป็นไฟล์ JSON
                เก็บไว้นอกระบบ
              </p>
              <small>
                สำรองล่าสุด:{" "}
                {lastBackup ? formatThaiDateTime(lastBackup) : "ยังไม่เคยสำรอง"}
              </small>
            </div>
            <button
              className="primary"
              type="button"
              disabled={backingUp}
              onClick={() => void backup()}
            >
              <Download /> ดาวน์โหลด JSON
            </button>
          </section>
          <section className="settings-card">
            <div className="settings-icon pink">
              <Upload />
            </div>
            <div>
              <h2>กู้คืนจากไฟล์สำรอง</h2>
              <p>
                ตรวจสอบว่าเป็นไฟล์จากระบบนี้ก่อนนำเข้า ข้อมูล ID เดิมจะถูกอัปเดต
              </p>
            </div>
            <input
              ref={input}
              hidden
              type="file"
              accept="application/json"
              onChange={(event) => requestRestore(event.target.files?.[0])}
            />
            <button
              className="secondary v4-btn v4-btn-secondary"
              type="button"
              onClick={() => input.current?.click()}
            >
              <Upload /> เลือกไฟล์
            </button>
          </section>
          {pendingRestoreFile && (
            <div
              className="v4-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label="ยืนยันการนำเข้าข้อมูลสำรอง"
            >
              <section className="v4-modal v4-modal-sm">
                <div className="v4-modal-head">
                  <div>
                    <p className="v4-eyebrow">Backup / Restore</p>
                    <h2>ยืนยันการนำเข้าข้อมูล</h2>
                  </div>
                </div>
                <div className="v4-modal-body">
                  <p>
                    นำเข้าข้อมูลจากไฟล์ <strong>{pendingRestoreFile.name}</strong>{" "}
                    หรือไม่? รายการที่มี ID ตรงกันจะถูกแทนที่
                  </p>
                </div>
                <div className="v4-modal-foot">
                  <button
                    type="button"
                    className="v4-btn v4-btn-secondary"
                    disabled={restoring}
                    onClick={() => setPendingRestoreFile(null)}
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    className="v4-btn v4-btn-danger"
                    disabled={restoring}
                    onClick={() => void confirmRestore()}
                  >
                    {restoring ? "กำลังนำเข้า…" : "ยืนยันนำเข้า"}
                  </button>
                </div>
              </section>
            </div>
          )}
        </section>
      )}

      {activeTab === "health" && (
        <section role="tabpanel">
          <section className="settings-card account-card">
            <div className="global-packaging-control">
              <div>
                <h2>แสดงฟิลด์ Legacy และเทคนิคในหน้าจัดการสินค้า</h2>
                <p>
                  เปิดชั่วคราวในเซสชันนี้เพื่อดู ID ถาวร, pricingMode, กฎท็อปปิ้งแบบเดิม
                  และปุ่มย้อนกลับรูปแบบเดิม
                </p>
                <small>
                  <Link className="dev-inline-link" to="/products">
                    ไปยังหน้าจัดการสินค้า →
                  </Link>
                </small>
              </div>
              <label className="switch">
                <input
                  aria-label="แสดงฟิลด์ Legacy และเทคนิค"
                  type="checkbox"
                  checked={showLegacyFields}
                  onChange={(event) =>
                    setShowLegacyFields(event.target.checked)
                  }
                />
                <span />
              </label>
            </div>
          </section>

          <section className="settings-card account-card">
            <div>
              <h2>สถานะระบบ</h2>
              <p>
                <b>บัญชี:</b> {user?.email}
              </p>
              <p>
                <b>ฐานข้อมูล:</b>{" "}
                {firebaseReady
                  ? "Firebase / Firestore (ซิงก์หลายอุปกรณ์)"
                  : "โหมดทดลองในเครื่อง (ข้อมูลอยู่ในเบราว์เซอร์นี้)"}
              </p>
              <p>
                <b>เขตเวลา:</b> Asia/Bangkok
              </p>
            </div>
          </section>

          <section
            className="settings-card account-card"
            data-testid="app-check-diagnostics"
          >
            <div>
              <h2>Firebase App Check</h2>
              <p>
                <b>Status:</b> {appCheckDiagnostics.state}
              </p>
              <p>
                <b>Provider:</b> {appCheckDiagnostics.provider}
              </p>
              <p>
                <b>Mode:</b> {appCheckDiagnostics.mode}
              </p>
              <p>
                <b>Environment / project:</b> {appCheckDiagnostics.environment}{" "}
                / {appCheckDiagnostics.projectId}
              </p>
            </div>
          </section>

          {!firebaseReady && (
            <div className="notice">
              <strong>ก่อนใช้งานจริง:</strong> คัดลอก <code>.env.example</code>{" "}
              เป็น <code>.env.local</code> และใส่ค่า Firebase จากหน้า Project
              settings จากนั้น deploy rules เพื่อป้องกันบุคคลภายนอก
            </div>
          )}

          <CustomerOrderingOperationsPanel mode="indicators-only" />
        </section>
      )}
    </div>
  );
}
