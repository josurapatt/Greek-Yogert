import { useState } from "react";
import { getMenuImage } from "../menuImages";
import type { Product } from "../types";

interface Props {
  product: Pick<Product, "id" | "name" | "emoji">;
  className?: string;
  emojiClassName?: string;
}

export default function ProductImage({
  product,
  className = "",
  emojiClassName = "",
}: Props) {
  const src = getMenuImage(product.id);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (src && failedSrc !== src) {
    return (
      <img
        src={src}
        alt={product.name}
        loading="lazy"
        decoding="async"
        className={`product-image ${className}`.trim()}
        onError={() => setFailedSrc(src)}
      />
    );
  }

  return (
    <span className={emojiClassName || undefined} aria-hidden="true">
      {product.emoji}
    </span>
  );
}
