import { useState } from "react";
import { getMenuImage } from "../menuImages";
import { useProductImage } from "../productImages";
import type { Product } from "../types";

interface Props {
  product: Pick<Product, "id" | "name" | "emoji">;
  className?: string;
  emojiClassName?: string;
  useUploadedImage?: boolean;
}

export default function ProductImage({
  product,
  className = "",
  emojiClassName = "",
  useUploadedImage = true,
}: Props) {
  const uploaded = useProductImage(product.id);
  const [failedSrcs, setFailedSrcs] = useState<string[]>([]);

  const candidates = [
    useUploadedImage ? uploaded?.dataUrl : undefined,
    getMenuImage(product.id, product.name),
  ].filter((value): value is string => Boolean(value));

  const src = candidates.find((value) => !failedSrcs.includes(value));

  if (src) {
    return (
      <img
        src={src}
        alt={product.name}
        loading="lazy"
        decoding="async"
        className={`product-image ${className}`.trim()}
        onError={() =>
          setFailedSrcs((current) =>
            current.includes(src) ? current : [...current, src],
          )
        }
      />
    );
  }

  return (
    <span className={emojiClassName || undefined} aria-hidden="true">
      {product.emoji}
    </span>
  );
}
