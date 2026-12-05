import { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Flame, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

const heroFallback = "/sobre/canecas-personalizadas.jpg";

export type HeroSlide = {
  src: string;
  alt: string;
  position?: string;
  /** Produto da foto: o card flutuante mostra nome e preço e leva à página dele. */
  product?: { slug: string; name: string; price: string; bestSeller: boolean };
};

/** Usada quando nenhum produto tem foto cadastrada. */
const DEFAULT_SLIDES: HeroSlide[] = [
  {
    src: heroFallback,
    alt: "Canecas de chope personalizadas com nomes e escudos de time",
  },
];

const INTERVAL_MS = 5000;

/**
 * Carrossel de fotos do hero: troca sozinho a cada 5 s, pausa ao passar o
 * mouse ou focar os controles e não anima para quem prefere menos movimento.
 */
export function HeroCarousel({ slides = DEFAULT_SLIDES }: { slides?: HeroSlide[] }) {
  const list = slides.length > 0 ? slides : DEFAULT_SLIDES;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = list.length;
  const go = useCallback((next: number) => setIndex(((next % count) + count) % count), [count]);
  const current = list[Math.min(index, count - 1)]!;

  useEffect(() => {
    if (paused || count < 2) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % count), INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [paused, count]);

  return (
    <div
      className="hero-carousel"
      role="region"
      aria-roledescription="carrossel"
      aria-label="Produtos em destaque"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="hero-carousel-viewport">
        {list.map((slide, i) => (
          <img
            key={slide.product?.slug ?? slide.src}
            className={`hero-photo hero-slide${i === index ? " is-active" : ""}`}
            src={slide.src}
            alt={slide.alt}
            aria-hidden={i !== index}
            style={slide.position ? { objectPosition: slide.position } : undefined}
            width={1200}
            height={1080}
            loading={i === 0 ? "eager" : "lazy"}
            fetchPriority={i === 0 ? "high" : "auto"}
            onError={(event) => {
              const image = event.currentTarget;
              if (image.getAttribute("src") !== heroFallback) image.src = heroFallback;
            }}
          />
        ))}
        {count > 1 && (
          <>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="hero-arrow hero-arrow-prev"
              aria-label="Foto anterior"
              onClick={() => go(index - 1)}
            >
              <ChevronLeft />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="hero-arrow hero-arrow-next"
              aria-label="Próxima foto"
              onClick={() => go(index + 1)}
            >
              <ChevronRight />
            </Button>
            <div className="hero-dots">
              {list.map((slide, i) => (
                <Button
                  key={slide.product?.slug ?? slide.src}
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={`hero-dot${i === index ? " is-active" : ""}`}
                  aria-label={`Mostrar foto ${i + 1} de ${count}`}
                  aria-current={i === index}
                  onClick={() => go(i)}
                />
              ))}
            </div>
          </>
        )}
      </div>
      {current.product && (
        <Link
          to="/produto/$slug"
          params={{ slug: current.product.slug }}
          className="hero-float-card hero-product-card"
          aria-live="polite"
        >
          <span className="hero-float-icon" aria-hidden="true">
            {current.product.bestSeller ? <Flame /> : <Sparkles />}
          </span>
          <span className="hero-product-text">
            <small>{current.product.bestSeller ? "Mais vendido" : "Destaque"}</small>
            <strong>{current.product.name}</strong>
            <span>{current.product.price}</span>
          </span>
        </Link>
      )}
    </div>
  );
}
