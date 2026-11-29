import { useEffect, useState, type MouseEvent } from "react";
import { ChevronLeft, ChevronRight, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { SafeImage } from "./safe-image";

/**
 * Galeria da página de produto: imagem principal com zoom ao passar o mouse,
 * miniaturas e visualização ampliada (com setas e teclado).
 */
export function ProductGallery({ images, name }: { images: string[]; name: string }) {
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const [open, setOpen] = useState(false);
  const count = images.length;
  const current = images[Math.min(active, Math.max(count - 1, 0))] ?? "";

  useEffect(() => setActive(0), [images]);

  const go = (delta: number) => setActive((index) => (count ? (index + delta + count) % count : 0));

  useEffect(() => {
    if (!open || count < 2) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") go(1);
      if (event.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function onMove(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    setZoom({
      x: ((event.clientX - rect.left) / rect.width) * 100,
      y: ((event.clientY - rect.top) / rect.height) * 100,
    });
  }

  return (
    <div className="product-gallery">
      <div
        className={`product-gallery-main ${zoom && current ? "is-zoomed" : ""}`}
        onMouseMove={current ? onMove : undefined}
        onMouseLeave={() => setZoom(null)}
      >
        {current ? (
          <button
            type="button"
            className="product-gallery-zoom"
            aria-label={`Ampliar foto de ${name}`}
            onClick={() => setOpen(true)}
          >
            <img
              src={current}
              alt={count > 1 ? `${name} – foto ${active + 1} de ${count}` : name}
              width={800}
              height={800}
              style={zoom ? { transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined}
            />
            <span className="product-gallery-hint" aria-hidden="true">
              <Maximize2 />
              Clique para ampliar
            </span>
          </button>
        ) : (
          <SafeImage src="" alt={name} />
        )}
        {count > 1 && (
          <>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="product-gallery-nav prev"
              aria-label="Foto anterior"
              onClick={() => go(-1)}
            >
              <ChevronLeft />
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="product-gallery-nav next"
              aria-label="Próxima foto"
              onClick={() => go(1)}
            >
              <ChevronRight />
            </Button>
          </>
        )}
      </div>
      {count > 1 && (
        <div className="product-gallery-thumbs" role="list" aria-label="Miniaturas">
          {images.map((src, index) => (
            <button
              key={`${src}-${index}`}
              type="button"
              role="listitem"
              className={index === active ? "active" : ""}
              aria-label={`Ver foto ${index + 1}`}
              aria-current={index === active}
              onClick={() => setActive(index)}
            >
              <SafeImage src={src} alt="" width={96} height={96} />
            </button>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="product-lightbox">
          <DialogTitle className="sr-only">{name}</DialogTitle>
          <DialogDescription className="sr-only">
            Foto {active + 1} de {count}. Use as setas para navegar.
          </DialogDescription>
          <div className="product-lightbox-stage">
            {current && <img src={current} alt={`${name} – foto ${active + 1}`} />}
            {count > 1 && (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  className="product-gallery-nav prev"
                  aria-label="Foto anterior"
                  onClick={() => go(-1)}
                >
                  <ChevronLeft />
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  className="product-gallery-nav next"
                  aria-label="Próxima foto"
                  onClick={() => go(1)}
                >
                  <ChevronRight />
                </Button>
              </>
            )}
          </div>
          {count > 1 && (
            <div className="product-gallery-thumbs product-lightbox-thumbs">
              {images.map((src, index) => (
                <button
                  key={`${src}-${index}`}
                  type="button"
                  className={index === active ? "active" : ""}
                  aria-label={`Ver foto ${index + 1}`}
                  onClick={() => setActive(index)}
                >
                  <SafeImage src={src} alt="" width={96} height={96} />
                </button>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
