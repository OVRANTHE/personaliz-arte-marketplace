import { useEffect, useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SafeImage } from "./safe-image";
import { useCart } from "@/lib/cart-store";
import {
  cartCount,
  cartTotal,
  hasUnpricedItems,
  maxPurchasable,
  money,
  productPrice,
  productSlug,
  type CartItem,
  type Product,
} from "@/lib/catalog";

export type CartLine = { item: CartItem; product: Product; index: number };

/** Resolve as linhas do carrinho contra o catálogo e ajusta itens indisponíveis. */
export function useCartLines(products: Product[]) {
  const cart = useCart();
  const lines = useMemo<CartLine[]>(
    () =>
      cart.items.flatMap((item, index) => {
        const product = products.find((p) => p.id === item.productId);
        return product ? [{ item, product, index }] : [];
      }),
    [cart.items, products],
  );
  useEffect(() => {
    if (!cart.hydrated || !products.length) return;
    cart.reconcile(new Map(products.map((p) => [p.id, maxPurchasable(p)])));
    // reconcile é estável; roda quando o catálogo ou o carrinho mudam.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart.hydrated, cart.items, products]);
  return {
    ...cart,
    lines,
    count: cartCount(cart.items),
    subtotal: cartTotal(cart.items, products),
    unpriced: hasUnpricedItems(cart.items, products),
  };
}

export function CartLines({ lines, compact = false }: { lines: CartLine[]; compact?: boolean }) {
  const cart = useCart();
  return (
    <div className={compact ? "cart-items" : "cart-items cart-items-page"}>
      {lines.map(({ item, product, index }) => {
        const limit = maxPurchasable(product);
        return (
          <div
            className="cart-row"
            key={`${item.productId}-${item.customizationId ?? "sem"}-${index}`}
          >
            <Link
              to="/produto/$slug"
              params={{ slug: productSlug(product) }}
              className="cart-row-photo"
            >
              <SafeImage src={product.image} alt={product.name} />
            </Link>
            <div className="cart-row-content">
              <h3>{product.name}</h3>
              {item.size && <p>Tamanho: {item.size}</p>}
              {item.personalization && (
                <p className="cart-row-personalization">{item.personalization}</p>
              )}
              {item.customizationId && (
                <a
                  className="section-link"
                  href={`/personalizacao/${item.customizationId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Ver personalização
                  {item.hasAudio ? " · áudio" : ""}
                  {item.hasReferences ? " · referências" : ""}
                </a>
              )}
              <div className="cart-row-bottom">
                <div className="quantity-control">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Diminuir ${product.name}`}
                    onClick={() => cart.setQuantity(index, item.quantity - 1)}
                  >
                    <Minus />
                  </Button>
                  <span aria-live="polite">{item.quantity}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Aumentar ${product.name}`}
                    disabled={item.quantity >= limit}
                    onClick={() => cart.setQuantity(index, Math.min(limit, item.quantity + 1))}
                  >
                    <Plus />
                  </Button>
                </div>
                <strong className="text-xs">
                  {productPrice(product.price === null ? null : product.price * item.quantity)}
                </strong>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remover ${product.name}`}
                  onClick={() => cart.remove(index)}
                >
                  <Trash2 />
                </Button>
              </div>
              {product.trackStock && item.quantity >= limit && (
                <p className="cart-row-limit">Máximo disponível: {limit}</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function EmptyCart({ onExplore }: { onExplore?: () => void }) {
  return (
    <div className="cart-empty">
      <ShoppingBag />
      <h3>Seu carrinho está vazio</h3>
      <p>Que tal encontrar um presente com a sua cara?</p>
      <Button asChild>
        <Link to="/catalogo" search={{ categoria: "Todos" }} onClick={onExplore}>
          Explorar produtos
          <ArrowRight />
        </Link>
      </Button>
    </div>
  );
}

/** Conteúdo da gaveta lateral do carrinho. */
export function CartDrawerBody({
  products,
  onNavigate,
}: {
  products: Product[];
  onNavigate: () => void;
}) {
  const cart = useCartLines(products);
  if (!cart.lines.length) return <EmptyCart onExplore={onNavigate} />;
  const origin = typeof window === "undefined" ? undefined : window.location.origin;
  return (
    <>
      <CartLines lines={cart.lines} compact />
      <label className="text-xs font-semibold mb-2" htmlFor="order-note">
        Observações do pedido
      </label>
      <textarea
        id="order-note"
        className="cart-note"
        placeholder="Ocasião, prazo desejado ou detalhes da entrega..."
        value={cart.note}
        onChange={(e) => cart.setNote(e.target.value)}
        maxLength={1500}
      />
      <div className="cart-total">
        <span>Subtotal</span>
        <span>{cart.unpriced ? "A confirmar" : money(cart.subtotal)}</span>
      </div>
      <Button asChild size="store">
        <Link to="/checkout" onClick={onNavigate}>
          Finalizar compra
          <ArrowRight />
        </Link>
      </Button>
      <Button asChild variant="ghost" className="mt-2">
        <Link to="/carrinho" onClick={onNavigate}>
          Ver carrinho completo
        </Link>
      </Button>
      <p className="cart-disclaimer">
        Frete e cupons são calculados no checkout. Pagamento por PIX ou cartão de crédito ou débito.
      </p>
    </>
  );
}
