import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StoreShell } from "@/components/store/store-shell";
import { CartLines, EmptyCart, useCartLines } from "@/components/store/cart-contents";
import { catalogQuery } from "@/lib/catalog-query";
import { money } from "@/lib/catalog";

export const Route = createFileRoute("/carrinho")({
  loader: ({ context }) => context.queryClient.ensureQueryData(catalogQuery),
  head: () => ({
    meta: [
      { title: "Meu carrinho | PersonalizArte" },
      {
        name: "description",
        content:
          "Revise os produtos personalizados do seu carrinho e finalize a compra com PIX ou cartão.",
      },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: CartPage,
});

function CartPage() {
  const { data: products } = useSuspenseQuery(catalogQuery);
  const cart = useCartLines(products);
  return (
    <StoreShell>
      <div className="store-container content-heading">
        <span className="eyebrow">Quase lá</span>
        <h1>Meu carrinho</h1>
      </div>
      <section className="store-container cart-page">
        {!cart.hydrated ? (
          <p role="status" className="text-muted-foreground">
            Carregando carrinho…
          </p>
        ) : cart.lines.length === 0 ? (
          <EmptyCart />
        ) : (
          <div className="cart-page-grid">
            <div>
              <CartLines lines={cart.lines} />
              <label className="text-xs font-semibold mt-6 mb-2 block" htmlFor="cart-page-note">
                Observações do pedido
              </label>
              <textarea
                id="cart-page-note"
                className="cart-note"
                placeholder="Ocasião, prazo desejado ou detalhes da entrega..."
                value={cart.note}
                maxLength={1500}
                onChange={(e) => cart.setNote(e.target.value)}
              />
            </div>
            <aside className="cart-summary">
              <h2>Resumo</h2>
              <div className="cart-total">
                <span>
                  Subtotal ({cart.count} {cart.count === 1 ? "item" : "itens"})
                </span>
                <span>{cart.unpriced ? "A confirmar" : money(cart.subtotal)}</span>
              </div>
              <p className="cart-disclaimer">
                Frete, retirada e cupons de desconto são calculados no checkout.
              </p>
              {cart.unpriced ? (
                <p className="form-error">
                  Há itens sob consulta, que ainda não estão à venda online. Remova-os para
                  finalizar a compra.
                </p>
              ) : (
                <Button asChild size="store" className="w-full">
                  <Link to="/checkout">
                    Finalizar compra
                    <ArrowRight />
                  </Link>
                </Button>
              )}
              <p className="cart-secure">
                <ShieldCheck size={15} />
                Pagamento processado pelo Mercado Pago. Não armazenamos dados do seu cartão.
              </p>
            </aside>
          </div>
        )}
      </section>
    </StoreShell>
  );
}
