import { Camera, Trash2 } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { auth, db } from "../firebase";
import { getMenuImage } from "../menuImages";
import {
  deleteProductImage,
  saveProductImage,
  useProductImage,
} from "../productImages";
import type { Product } from "../types";
import {
  compressProductImage,
  estimateDataUrlBytes,
} from "../utils/imageCompressor";
import ProductImage from "./ProductImage";

interface Props {
  product: Pick<Product, "id" | "name" | "emoji">;
  disabled?: boolean;
  updatedBy?: string;
}

function formatSizeKb(dataUrl: string): string {
  const bytes = estimateDataUrlBytes(dataUrl);
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function ProductImageUploadField({
  product,
  disabled = false,
  updatedBy,
}: Props) {
  const uploaded = useProductImage(product.id);
  const staticSrc = getMenuImage(product.id, product.name);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busyAction, setBusyAction] = useState<"upload" | "remove" | null>(
    null,
  );
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const isBusy = busyAction !== null;
  const actorUid = updatedBy ?? auth?.currentUser?.uid ?? "demo-user";

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError("");
    setNotice("");
    setBusyAction("upload");
    try {
      const compressed = await compressProductImage(file);
      await saveProductImage(db, product.id, compressed, actorUid);
      const format = compressed.mimeType === "image/webp" ? "WEBP" : "JPEG";
      const kb = Math.max(1, Math.round(compressed.sizeBytes / 1024));
      setNotice(`อัปโหลดรูปภาพแล้ว (${format}, ${kb} KB)`);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "อัปโหลดรูปภาพไม่สำเร็จ",
      );
    } finally {
      setBusyAction(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemove = async () => {
    setError("");
    setNotice("");
    setBusyAction("remove");
    try {
      await deleteProductImage(db, product.id);
      setNotice("ลบรูปภาพที่อัปโหลดแล้ว");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ลบรูปภาพไม่สำเร็จ");
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="wide product-image-uploader">
      <div className="product-image-upload-preview">
        <ProductImage
          product={product}
          emojiClassName="product-image-upload-emoji"
        />
      </div>
      <div className="product-image-upload-meta">
        <strong>รูปภาพเมนู (เฉพาะฝั่งร้าน)</strong>
        {uploaded ? (
          <small>
            รูปที่อัปโหลด ·{" "}
            {uploaded.mimeType === "image/webp" ? "WEBP" : "JPEG"} ·{" "}
            {formatSizeKb(uploaded.dataUrl)} · {uploaded.width}×
            {uploaded.height} px
          </small>
        ) : staticSrc ? (
          <small>กำลังใช้รูปภาพเริ่มต้นของระบบ (อัปโหลดเพื่อเปลี่ยนได้)</small>
        ) : (
          <small>ยังไม่มีรูปภาพ (แสดงอีโมจิ {product.emoji})</small>
        )}
        <small className="hint">
          รองรับรูปจาก PC, iPad และ Android ระบบจะย่อขนาดอัตโนมัติ (สูงสุด
          400×400 px)
        </small>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          hidden
          aria-label="เลือกไฟล์รูปภาพเมนู"
          disabled={disabled || isBusy}
          onChange={(event) => void handleFileChange(event)}
        />
        <div className="product-image-upload-actions">
          <button
            type="button"
            className="secondary product-image-upload-btn"
            disabled={disabled || isBusy}
            onClick={() => fileInputRef.current?.click()}
          >
            <Camera />
            {busyAction === "upload"
              ? "กำลังอัปโหลด…"
              : uploaded
                ? "เปลี่ยนรูปภาพ"
                : "อัปโหลดรูปภาพ"}
          </button>
          {uploaded && (
            <button
              type="button"
              className="danger product-image-upload-btn"
              disabled={disabled || isBusy}
              onClick={() => void handleRemove()}
            >
              <Trash2 />
              {busyAction === "remove" ? "กำลังลบ…" : "ลบรูปภาพ"}
            </button>
          )}
        </div>
        {error && (
          <p className="validation" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <small className="saved" role="status">
            {notice}
          </small>
        )}
      </div>
    </div>
  );
}
