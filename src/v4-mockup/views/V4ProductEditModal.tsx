import { Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import type { OptionGroup, OptionMode, Product } from "../../types";
import type { V4CategoryItem } from "../mockData";
import { resolveV4ProductOptionGroups } from "../v4OptionHelpers";
import V4Thumb from "./V4Thumb";

interface Props {
  product: Product | null;
  categories: V4CategoryItem[];
  initialCategoryId: string;
  optionGroups: OptionGroup[];
  uploadedUrl?: string;
  showLegacyFields: boolean;
  onClose: () => void;
  onSave: (
    product: Product,
    uploadedImageDataUrl?: string | null,
    categoryId?: string,
  ) => void;
  onDiscontinue?: () => void;
  onRestore?: () => void;
}

export default function V4ProductEditModal({
  product,
  categories,
  initialCategoryId,
  optionGroups,
  uploadedUrl,
  showLegacyFields,
  onClose,
  onSave,
  onDiscontinue,
  onRestore,
}: Props) {
  const isDiscontinued = Boolean(
    product && !product.active && product.disabledSource === "menu",
  );
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(product?.name ?? "");
  const [emoji, setEmoji] = useState(product?.emoji ?? "🥣");
  const [categoryId, setCategoryId] = useState(
    initialCategoryId || categories[0]?.id || "recommended",
  );
  const [walkIn, setWalkIn] = useState(
    product?.channelPrices?.["หน้าร้าน"] ?? product?.price ?? 69,
  );
  const [openchat, setOpenchat] = useState(
    product?.channelPrices?.Openchat ?? product?.price ?? 69,
  );
  const [lineman, setLineman] = useState(
    product?.channelPrices?.Lineman ?? (product?.price ?? 69) + 20,
  );
  const [grab, setGrab] = useState(
    product?.channelPrices?.Grab ?? (product?.price ?? 69) + 20,
  );
  const [optionMode, setOptionMode] = useState<OptionMode>(
    product?.optionMode ?? "none",
  );
  const [includedToppings, setIncludedToppings] = useState(
    product?.includedToppings ?? 0,
  );
  const [supportsSep, setSupportsSep] = useState(
    product?.supportsSeparatedToppingPackaging !== false,
  );
  const [assignedGroupIds, setAssignedGroupIds] = useState<string[]>(() =>
    product ? resolveV4ProductOptionGroups(product, optionGroups).map((g) => g.id) : [],
  );
  const [descText, setDescText] = useState(
    product?.description.join("\n") ?? "",
  );
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(uploadedUrl);
  const [imageDirty, setImageDirty] = useState(false);

  const activeGroups = optionGroups.filter((g) => g.active);

  const toggleGroup = (groupId: string) => {
    setAssignedGroupIds((prev) =>
      prev.includes(groupId)
        ? prev.filter((id) => id !== groupId)
        : [...prev, groupId],
    );
  };

  const handleFile = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPreviewUrl(reader.result);
        setImageDirty(true);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = () => {
    if (!name.trim()) return;
    const id = product?.id ?? `product-v4-${Date.now()}`;
    const next: Product = {
      id,
      name: name.trim(),
      emoji: emoji.trim() || "🥣",
      price: walkIn,
      description: descText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
      optionMode,
      includedToppings: optionMode === "toppings" ? includedToppings : 0,
      maxSelectedOptions:
        optionMode === "granola" ? 1 : optionMode === "toppings" ? 10 : 0,
      granolaOptions:
        product?.granolaOptions ?? ["กล้วย", "เบอร์รี่รวม", "ช็อกโกแลต", "น้ำผึ้ง"],
      availableToppingIds: product?.availableToppingIds ?? [],
      premiumToppingIds: product?.premiumToppingIds ?? [
        "strawberry",
        "blueberry",
        "kiwi",
      ],
      premiumIncludedSurcharge: product?.premiumIncludedSurcharge ?? 5,
      extraNormalPrice: product?.extraNormalPrice ?? 10,
      extraPremiumPrice: product?.extraPremiumPrice ?? 15,
      active: product?.active ?? true,
      disabledSource: product?.disabledSource ?? null,
      supportsSeparatedToppingPackaging: supportsSep,
      optionGroupAssignments: assignedGroupIds.map((groupId) => ({
        groupId,
        ...(groupId === "toppings" && optionMode === "toppings"
          ? {
              required: includedToppings > 0,
              minSelections: includedToppings,
              maxSelections: 10,
            }
          : {}),
      })),
      channelPrices: {
        หน้าร้าน: walkIn,
        Openchat: openchat,
        Lineman: lineman,
        Grab: grab,
      },
      channelRules: product?.channelRules,
      promotion: product?.promotion,
    };
    onSave(next, imageDirty ? (previewUrl ?? null) : undefined, categoryId);
    onClose();
  };

  return (
    <div
      className="v4-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="แก้ไขเมนู"
    >
      <div className="v4-modal">
        <div className="v4-modal-head">
          <h2 style={{ fontSize: "1.1rem", fontWeight: 900 }}>
            {product ? `แก้ไขเมนู: ${product.name}` : "เพิ่มเมนูใหม่"}
          </h2>
          <button
            type="button"
            className="v4-btn v4-btn-ghost v4-btn-icon"
            aria-label="ปิดหน้าต่าง"
            onClick={onClose}
          >
            <X />
          </button>
        </div>
        <div className="v4-modal-body">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.85rem",
              flexWrap: "wrap",
            }}
          >
            <V4Thumb
              product={{
                id: product?.id ?? "new",
                name: name || "เมนูใหม่",
                emoji,
              }}
              uploadedUrl={previewUrl}
            />
            <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
              <input
                ref={fileRef}
                hidden
                type="file"
                accept="image/*"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
              <button
                type="button"
                className="v4-btn v4-btn-secondary"
                onClick={() => fileRef.current?.click()}
              >
                <Upload /> อัปโหลดรูป (จำลองในเครื่อง)
              </button>
              {previewUrl && (
                <button
                  type="button"
                  className="v4-btn v4-btn-danger"
                  onClick={() => {
                    setPreviewUrl(undefined);
                    setImageDirty(true);
                  }}
                >
                  ลบรูป
                </button>
              )}
            </div>
          </div>

          <div className="v4-form-grid">
            <label className="v4-field">
              <span>ชื่อเมนู</span>
              <input value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="v4-field">
              <span>หมวดหมู่เมนู</span>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                aria-label="หมวดหมู่เมนู"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="v4-field">
              <span>อีโมจิสำรอง</span>
              <input value={emoji} onChange={(e) => setEmoji(e.target.value)} />
            </label>
            <label className="v4-field">
              <span>โหมดตัวเลือกหลัก</span>
              <select
                value={optionMode}
                onChange={(e) => {
                  const nextMode = e.target.value as OptionMode;
                  setOptionMode(nextMode);
                  setAssignedGroupIds((prev) => {
                    if (
                      nextMode === "granola" &&
                      !prev.includes("granola-flavour")
                    ) {
                      return [...prev, "granola-flavour"];
                    }
                    if (nextMode === "toppings" && !prev.includes("toppings")) {
                      return [...prev, "toppings"];
                    }
                    return prev;
                  });
                }}
              >
                <option value="none">ไม่มีตัวเลือก</option>
                <option value="granola">เลือกรสกราโนล่า 1 รส</option>
                <option value="toppings">เลือกท็อปปิ้ง D.I.Y.</option>
              </select>
            </label>
            <label className="v4-field">
              <span>ราคา หน้าร้าน / QR (฿)</span>
              <input
                type="number"
                min={0}
                value={walkIn}
                onChange={(e) => setWalkIn(Number(e.target.value) || 0)}
              />
            </label>
            <label className="v4-field">
              <span>ราคา Openchat (฿)</span>
              <input
                type="number"
                min={0}
                value={openchat}
                onChange={(e) => setOpenchat(Number(e.target.value) || 0)}
              />
            </label>
            <label className="v4-field">
              <span>ราคา LINE MAN (฿)</span>
              <input
                type="number"
                min={0}
                value={lineman}
                onChange={(e) => setLineman(Number(e.target.value) || 0)}
              />
            </label>
            <label className="v4-field">
              <span>ราคา Grab (฿)</span>
              <input
                type="number"
                min={0}
                value={grab}
                onChange={(e) => setGrab(Number(e.target.value) || 0)}
              />
            </label>
            {optionMode === "toppings" && (
              <label className="v4-field wide">
                <span>จำนวนท็อปปิ้งรวมในชุด</span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={includedToppings}
                  onChange={(e) =>
                    setIncludedToppings(Math.max(0, Number(e.target.value) || 0))
                  }
                />
              </label>
            )}
            <label className="v4-field wide">
              <span>รายละเอียด (บรรทัดละข้อ)</span>
              <textarea
                rows={2}
                value={descText}
                onChange={(e) => setDescText(e.target.value)}
              />
            </label>
          </div>

          <section className="v4-card">
            <strong style={{ display: "block", marginBottom: "0.45rem" }}>
              กลุ่มตัวเลือกที่ผูกกับเมนู (Option Groups)
            </strong>
            <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
              {activeGroups.map((group) => {
                const active = assignedGroupIds.includes(group.id);
                return (
                  <button
                    key={group.id}
                    type="button"
                    aria-pressed={active}
                    className={`v4-pill-btn ${active ? "active" : ""}`}
                    onClick={() => toggleGroup(group.id)}
                  >
                    {group.displayName} (
                    {group.choices.filter((c) => c.active).length})
                  </button>
                );
              })}
            </div>
          </section>

          {showLegacyFields && product && (
            <div className="v4-notice info">
              <strong>Legacy / Tech Fields:</strong> ID ={" "}
              <code>{product.id}</code> · optionMode ={" "}
              <code>{product.optionMode}</code> · disabledSource ={" "}
              <code>{product.disabledSource ?? "null"}</code>
            </div>
          )}

          <div
            className="v4-card"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div>
              <strong>รองรับ &quot;แยกท็อปปิ้ง&quot;</strong>
              <small style={{ display: "block", color: "#68627a" }}>
                แสดงปุ่มเลือกแยกท็อปปิ้งใน POS และ Customer QR
              </small>
            </div>
            <label className="v4-switch">
              <input
                type="checkbox"
                checked={supportsSep}
                onChange={(e) => setSupportsSep(e.target.checked)}
                aria-label="รองรับแยกท็อปปิ้ง"
              />
              <span />
            </label>
          </div>

          {product && (
            <section
              className={
                isDiscontinued ? "v4-modal-restore-card" : "v4-modal-danger-card"
              }
              aria-label={
                isDiscontinued ? "เปิดขายเมนูนี้อีกครั้ง" : "ยกเลิกขายเมนูนี้"
              }
            >
              <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                <strong
                  style={{
                    color: isDiscontinued ? "#1f6b3d" : "#a8223d",
                    display: "block",
                  }}
                >
                  {isDiscontinued ? "เปิดขายเมนูนี้อีกครั้ง" : "ยกเลิกขายเมนูนี้"}
                </strong>
                <small style={{ color: "#5e5670" }}>
                  {isDiscontinued
                    ? "นำเมนูกลับขึ้นเหนือเส้นคั่นในเมนูหลัก และแสดงใน POS, QR และเช็คของหมด"
                    : "ซ่อนจาก POS, QR และเช็คของหมด โดยย้ายไปไว้ใต้เส้นคั่นในเมนูหลัก"}
                </small>
              </div>
              {isDiscontinued ? (
                <button
                  type="button"
                  className="v4-btn v4-btn-success"
                  onClick={() => {
                    onRestore?.();
                    onClose();
                  }}
                >
                  เปิดขายอีกครั้ง
                </button>
              ) : (
                <button
                  type="button"
                  className="v4-btn v4-btn-danger-solid"
                  onClick={() => {
                    onDiscontinue?.();
                    onClose();
                  }}
                >
                  ยกเลิก
                </button>
              )}
            </section>
          )}
        </div>
        <div className="v4-modal-foot">
          <button
            type="button"
            className="v4-btn v4-btn-secondary"
            onClick={onClose}
          >
            ปิด
          </button>
          <button
            type="button"
            className="v4-btn v4-btn-primary"
            disabled={!name.trim()}
            onClick={handleSave}
          >
            บันทึกเมนู
          </button>
        </div>
      </div>
    </div>
  );
}
