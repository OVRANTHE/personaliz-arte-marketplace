import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { myStoreOrder } from "@/lib/store-account.functions";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/order-status";

// Comprovante de pagamento do pedido, montado com os dados gravados no GestECH
// (nada é digitado à mão). Imprime ou salva em PDF.

export const Route = createFileRoute("/cliente/comprovante/$id")({
  head: () => ({
    meta: [
      { title: "Comprovante de pagamento | PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: ReceiptPage,
});

const methodLabel = { pix: "PIX", credit_card: "Cartão de crédito" } as const;

function ReceiptPage() {
  const { id } = Route.useParams();
  const fetchOrder = useServerFn(myStoreOrder);
  const valid = /^[0-9a-f-]{36}$/i.test(id);
  const query = useQuery({
    queryKey: ["account", "order", id],
    queryFn: () => fetchOrder({ data: { id } }),
    enabled: valid,
    retry: false,
  });

  if (!valid || query.isError) return <p className="form-error">Comprovante não encontrado.</p>;
  if (query.isPending) return <p className="text-muted-foreground">Carregando comprovante…</p>;
  const order = query.data;
  const demo = order.paymentProvider === "demo";

  return (
    <div className="account-stack">
      <div className="account-address-actions receipt-actions">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/cliente/pedidos/$id" params={{ id: order.id }}>
            <ArrowLeft />
            Voltar ao pedido
          </Link>
        </Button>
        <Button size="sm" onClick={() => window.print()}>
          <Printer />
          Imprimir ou salvar PDF
        </Button>
      </div>

      <article className="receipt">
        <header>
          <div>
            <strong className="receipt-brand">PersonalizArte</strong>
            <span>Comprovante de pagamento</span>
          </div>
          <div className="receipt-number">
            <span>Pedido</span>
            <strong>{order.number}</strong>
          </div>
        </header>

        <dl className="receipt-grid">
          <div>
            <dt>Cliente</dt>
            <dd>{order.customerName}</dd>
          </div>
          <div>
            <dt>Forma de pagamento</dt>
            <dd>
              {order.paymentMethod ? methodLabel[order.paymentMethod] : "—"}
              {demo ? " (simulado)" : ""}
            </dd>
          </div>
          <div>
            <dt>Data do pedido</dt>
            <dd>{formatDateTime(order.createdAt)}</dd>
          </div>
          <div>
            <dt>Pago em</dt>
            <dd>{order.paidAt ? formatDateTime(order.paidAt) : "—"}</dd>
          </div>
        </dl>

        <table className="receipt-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Qtd.</th>
              <th>Unitário</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item) => (
              <tr key={item.id}>
                <td>{item.name}</td>
                <td>{item.quantity}</td>
                <td>{money(item.unitPrice)}</td>
                <td>{money(item.total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3}>Subtotal</td>
              <td>{money(order.subtotal)}</td>
            </tr>
            {order.discount > 0 && (
              <tr>
                <td colSpan={3}>Desconto{order.couponCode ? ` (${order.couponCode})` : ""}</td>
                <td>-{money(order.discount)}</td>
              </tr>
            )}
            <tr>
              <td colSpan={3}>Frete</td>
              <td>{order.shipping ? money(order.shipping) : "Grátis"}</td>
            </tr>
            <tr className="is-total">
              <td colSpan={3}>Total</td>
              <td>{money(order.total)}</td>
            </tr>
          </tfoot>
        </table>

        {order.paymentReference && (
          <p className="receipt-footnote">Referência da transação: {order.paymentReference}</p>
        )}
        <p className="receipt-footnote">
          {demo
            ? "Pagamento simulado (ambiente de demonstração): nenhum valor real foi cobrado."
            : "Este comprovante não substitui documento fiscal."}
        </p>
      </article>
    </div>
  );
}
