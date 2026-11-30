import { useEffect, useRef, useState } from "react";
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
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    // Uma foto que falhou antes da hidratação não dispara onError no React:
    // confere o estado real do <img> ao montar.
    const img = ref.current;
    setFailed(!!img && img.complete && img.naturalWidth === 0);
  }, [src]);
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
      ref={ref}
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
