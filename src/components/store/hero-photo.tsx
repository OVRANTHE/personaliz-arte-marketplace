const heroFallback = "/catalogo/tabua-retangular-44cm.jpg";

/** Foto de fundo do hero, com substituição em caso de falha no carregamento. */
export function HeroPhoto({ src }: { src: string }) {
  return (
    <img
      className="hero-photo"
      src={src}
      alt=""
      width={1536}
      height={1024}
      fetchPriority="high"
      onError={(event) => {
        const image = event.currentTarget;
        if (image.getAttribute("src") !== heroFallback) {
          image.src = heroFallback;
        }
      }}
    />
  );
}
