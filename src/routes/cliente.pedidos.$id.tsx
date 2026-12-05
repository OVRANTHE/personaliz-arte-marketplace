import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, Copy, CreditCard, FileText, Radio, Truck, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { TelegramConnect } from "@/components/checkout/telegram-connect";
import { myStoreOrder } from "@/lib/store-account.functions";
import { money } from "@/lib/catalog";
import { formatZipcode } from "@/lib/checkout-schema";
import {
  formatDateTime,
  orderStatusLabel,
  orderStatusTone,
  orderTimelineSteps,
} from "@/lib/order-status";

export const Route = createFileRoute("/cliente/pedidos/$id")({
  head: () => ({
    meta: [
      { title: "Detalhes do pedido | PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AccountOrderPage,
});

const methodLabel = { pix: "PIX", credit_card: "Cartão de crédito" } as const;

function AccountOrderPage() {
  const { id } = Route.useParams();
  const fetchOrder = useServerFn(myStoreOrder);
  const valid = /^[0-9a-f-]{36}$/i.test(id);
  const query = useQuery({
    queryKey: ["account", "order", id],
    queryFn: () => fetchOrder({ data: { id } }),
    enabled: valid,
    // Acompanha a mudança de status feita no GestECH.
    refetchInterval: (q) => (q.state.data?.status === "pending_payment" ? 10_000 : 30_000),
    retry: false,
  });
  const back = (
    <Button variant="ghost" size="sm" asChild>
      <Link to="/cliente/pedidos">
        <ArrowLeft />
        Meus pedidos
      </Link>
    </Button>
  );

  if (!valid || query.isError) {
    return (
      <div className="account-stack">
        {back}
        <p className="form-error" role="alert">
          {query.error instanceof Error ? query.error.message : "Pedido não encontrado."}
        </p>
      </div>
    );
  }
  if (query.isPending)
    return (
      <p role="status" className="text-muted-foreground">
        Carregando pedido…
      </p>
    );
  const order = query.data;
  const closed = ["cancelled", "expired", "refunded"].includes(order.status);
  const currentStep = orderTimelineSteps.findIndex((s) => s.status === order.status);
  const paid = order.paidAt !== null && order.status !== "pending_payment";

  return (
    <div className="account-stack">
      <div className="account-order-head">
        {back}
        <div>
          <h2>Pedido {order.number}</h2>
          <p className="text-muted-foreground">
            Feito em {formatDateTime(order.createdAt)} ·{" "}
            <span className="account-live">
              <Radio size={12} aria-hidden="true" />
              atualiza sozinho
            </span>
          </p>
        </div>
        <span className={`status-badge tone-${orderStatusTone[order.status]}`}>
          {orderStatusLabel[order.status]}
        </span>
      </div>

      {order.status === "pending_payment" && (
        <div className="account-alert">
          <p>Aguardando pagamento. Assim que for aprovado, o status muda aqui.</p>
        </div>
      )}

      {closed ? (
        <div className="account-alert account-alert-closed">
          <p>
            <XCircle size={16} aria-hidden="true" /> Pedido{" "}
            {orderStatusLabel[order.status].toLowerCase()}.
          </p>
        </div>
      ) : (
        <ol className="account-steps account-steps-6" aria-label="Acompanhamento do pedido">
          {orderTimelineSteps.map((step, index) => {
            const done =
              index < currentStep || (index === currentStep && order.status === "delivered");
            const current = index === currentStep;
            return (
              <li
                key={step.status}
                className={`${done ? "is-done" : ""} ${current ? "is-current" : ""}`}
                aria-current={current ? "step" : undefined}
              >
                <span className="account-step-dot">{done ? <Check size={14} /> : index + 1}</span>
                <span>{step.label}</span>
              </li>
            );
          })}
        </ol>
      )}

      <div className="account-order-grid">
        <section className="account-panel">
          <h3>Itens</h3>
          <ul className="account-items">
            {order.items.map((item) => (
              <li key={item.id}>
                <div>
                  <strong>{item.name}</strong>
                  <span>
                    {item.quantity} × {money(item.unitPrice)}
                  </span>
                  {item.personalization && (
                    <span className="account-quote">“{item.personalization}”</span>
                  )}
                </div>
                <strong>{money(item.total)}</strong>
              </li>
            ))}
          </ul>
          <dl className="account-totals">
            <div>
              <dt>Subtotal</dt>
              <dd>{money(order.subtotal)}</dd>
            </div>
            {order.discount > 0 && (
              <div>
                <dt>Desconto{order.couponCode ? ` (${order.couponCode})` : ""}</dt>
                <dd>-{money(order.discount)}</dd>
              </div>
            )}
            <div>
              <dt>Frete</dt>
              <dd>{order.shipping ? money(order.shipping) : "Grátis"}</dd>
            </div>
            <div className="is-total">
              <dt>Total</dt>
              <dd>{money(order.total)}</dd>
            </div>
          </dl>
        </section>

        <div className="account-stack">
          <section className="account-panel">
            <h3>
              <Truck size={16} aria-hidden="true" /> Entrega
            </h3>
            {order.shippingAddress ? (
              <address className="order-address">
                {order.shippingAddress.street}, {order.shippingAddress.number}
                {order.shippingAddress.complement ? ` – ${order.shippingAddress.complement}` : ""}
                <br />
                {order.shippingAddress.neighborhood} · {order.shippingAddress.city}/
                {order.shippingAddress.state}
                <br />
                CEP {formatZipcode(order.shippingAddress.zipcode)}
              </address>
            ) : (
              <p className="text-sm text-muted-foreground">Endereço não informado.</p>
            )}
            {order.trackingCode ? (
              <div className="account-tracking">
                <span>Código de rastreio{order.carrier ? ` (${order.carrier})` : ""}</span>
                <strong>{order.trackingCode}</strong>
                <div className="account-address-actions">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      void navigator.clipboard
                        .writeText(order.trackingCode)
                        .then(() => toast.success("Código copiado."));
                    }}
                  >
                    <Copy />
                    Copiar
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                O código de rastreio aparece aqui quando o pedido for enviado.
              </p>
            )}
            {!closed && order.status !== "delivered" && (
              <div className="mt-3">
                <TelegramConnect orderId={order.id} token={order.publicToken} paid={paid} />
              </div>
            )}
          </section>

          <section className="account-panel">
            <h3>
              <CreditCard size={16} aria-hidden="true" /> Pagamento
            </h3>
            {paid ? (
              <>
                <ul className="account-payments">
                  <li>
                    <div>
                      <strong>
                        {order.paymentMethod ? methodLabel[order.paymentMethod] : "Pagamento"}
                        {order.paymentProvider === "demo" ? " (simulado)" : ""}
                      </strong>
                      <span>Aprovado em {formatDateTime(order.paidAt ?? order.createdAt)}</span>
                    </div>
                    <strong>{money(order.total)}</strong>
                  </li>
                </ul>
                <Button variant="outline" size="sm" asChild>
                  <Link to="/cliente/comprovante/$id" params={{ id: order.id }}>
                    <FileText />
                    Ver comprovante
                  </Link>
                </Button>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Nenhum pagamento aprovado ainda.</p>
            )}
          </section>

          {order.events.length > 0 && (
            <section className="account-panel">
              <h3>Histórico</h3>
              <ol className="order-timeline">
                {order.events.map((e, i) => (
                  <li key={i}>
                    <strong>{orderStatusLabel[e.status]}</strong>
                    <time>{formatDateTime(e.createdAt)}</time>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
