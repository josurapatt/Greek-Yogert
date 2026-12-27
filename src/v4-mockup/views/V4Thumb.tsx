import { useState } from "react";
import { getMenuImage } from "../../menuImages";
import type { Product } from "../../types";

interface Props {
  product: Pick<Product, "id" | "name" | "emoji">;
  uploadedUrl?: string;
  className?: string;
}

export default function V4Thumb({ product, uploadedUrl, className }: Props) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = uploadedUrl || getMenuImage(product.id, product.name);
  if (src && failedSrc !== src) {
    return (
      <img
        src={src}
        alt={product.name}
        className={className ? `v4-thumb ${className}` : "v4-thumb"}
        onError={() => setFailedSrc(src)}
        loading="lazy"
      />
    );
  }
  return (
    <span
      className={className ? `v4-thumb-emoji ${className}` : "v4-thumb-emoji"}
      aria-hidden="true"
    >
      {product.emoji}
    </span>
  );
}
