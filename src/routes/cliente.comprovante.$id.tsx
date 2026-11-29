import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { accountOrder } from "@/lib/account.functions";
import { money } from "@/lib/catalog";
import { formatDateTime, paymentMethodLabel, paymentStatusLabel } from "@/lib/order-status";

// Comprovante de pagamento do pedido, montado só com as transações registradas
// a partir do Mercado Pago (nada é digitado à mão). Imprime ou salva em PDF.

export const Route = createFileRoute("/cliente/comprovante/$id")({
  head: () => ({
    meta: [
      { title: "Comprovante de pagamento | PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: ReceiptPage,
});

function ReceiptPage() {
  const { id } = Route.useParams();
  const fetchOrder = useServerFn(accountOrder);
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
  const payments = order.payments.filter(
    (p) => p.approvedAt || p.status === "approved" || p.refundedAmount > 0,
  );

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
            <dt>E-mail</dt>
            <dd>{order.customerEmail}</dd>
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

        <h3>Transações</h3>
        {payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum pagamento aprovado neste pedido.</p>
        ) : (
          <table className="receipt-table">
            <thead>
              <tr>
                <th>Transação Mercado Pago</th>
                <th>Forma</th>
                <th>Data</th>
                <th>Situação</th>
                <th>Valor</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <td>{p.providerPaymentId}</td>
                  <td>
                    {paymentMethodLabel[p.method]}
                    {p.cardLastFour ? ` •••• ${p.cardLastFour}` : ""}
                    {p.installments > 1 ? ` (${p.installments}x)` : ""}
                  </td>
                  <td>{formatDateTime(p.approvedAt ?? p.createdAt)}</td>
                  <td>
                    {paymentStatusLabel[p.status]}
                    {p.refundedAmount > 0 ? ` · reembolsado ${money(p.refundedAmount)}` : ""}
                  </td>
                  <td>{money(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="receipt-footnote">
          Pagamento processado pelo Mercado Pago. Este comprovante não substitui documento fiscal.
        </p>
      </article>
    </div>
  );
}
