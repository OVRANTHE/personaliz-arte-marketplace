import { Link } from "@tanstack/react-router";
import { Crosshair, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SafeImage } from "./safe-image";
import {
  isPurchasable,
  money,
  productPrice,
  productSlug,
  stockLabel,
  type Product,
} from "@/lib/catalog";

export function ProductCard({ product }: { product: Product }) {
  const slug = productSlug(product);
  const stock = stockLabel(product);
  const soldOut = stock.tone === "out";
  const onSale =
    product.compareAtPrice != null &&
    product.price != null &&
    product.compareAtPrice > product.price;
  const spec = product.dimensions || product.capacity;
  return (
    <article className="product-card">
      <div className="product-photo">
        <Link to="/produto/$slug" params={{ slug }} aria-label={`Ver ${product.name}`}>
          <SafeImage src={product.image} alt={product.name} />
        </Link>
        {soldOut ? (
          <span className="product-badge">Esgotado</span>
        ) : onSale ? (
          <span className="product-badge product-badge-sale">Oferta</span>
        ) : product.badge ? (
          <span className="product-badge">{product.badge}</span>
        ) : stock.tone === "low" ? (
          <span className="product-badge">{stock.text}</span>
        ) : null}
        <span className="product-chip">{product.category}</span>
      </div>
      <div className="product-info">
        <h3 className="product-title">
          <Link to="/produto/$slug" params={{ slug }}>
            {product.name}
          </Link>
        </h3>
        <p className="product-description">{product.description}</p>
        <div className="product-meta">
          <div className="product-price">
            {onSale && <s className="product-compare">{money(product.compareAtPrice ?? 0)}</s>}
            {productPrice(product.price)}
          </div>
          {spec && <span className="product-spec">{spec}</span>}
        </div>
        <Button asChild className="product-add" variant={soldOut ? "outline" : "default"}>
          <Link to="/produto/$slug" params={{ slug }}>
            {soldOut ? <ShoppingBag /> : <Crosshair />}
            {soldOut ? (
              "Ver produto"
            ) : isPurchasable(product) ? (
              <>
                Personalizar<span className="product-add-extra"> e comprar</span>
              </>
            ) : (
              "Personalizar"
            )}
          </Link>
        </Button>
      </div>
    </article>
  );
}
