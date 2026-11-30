import { useEffect, useState } from "react";
import { ShoppingBag } from "lucide-react";

/** Imagem com estado de "foto indisponível" quando a URL falta ou falha. */
export function SafeImage({
  src,
  alt,
  className,
  eager = false,
  width = 512,
  height = 512,
}: {
  src: string;
  alt: string;
  className?: string | undefined;
  eager?: boolean;
  width?: number;
  height?: number;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed) {
    return (
      <div className={`photo-unavailable ${className ?? ""}`}>
        <ShoppingBag />
        <span>{src ? "Foto indisponível" : "Foto aguardando envio"}</span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      width={width}
      height={height}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
