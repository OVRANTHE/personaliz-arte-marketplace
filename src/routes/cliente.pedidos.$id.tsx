import { useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  Copy,
  CreditCard,
  FileText,
  Paperclip,
  Radio,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SafeImage } from "@/components/store/safe-image";
import { supabase } from "@/integrations/supabase/client";
import { accountOrder } from "@/lib/account.functions";
import { money } from "@/lib/catalog";
import { formatZipcode } from "@/lib/checkout-schema";
import {
  formatDateTime,
  orderStatusLabel,
  orderStatusTone,
  orderTimelineSteps,
  paymentMethodLabel,
  paymentStatusLabel,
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

/**
 * Atualização em tempo real: o Supabase Realtime avisa quando o pedido, o
 * histórico ou os pagamentos mudam (a RLS só entrega linhas do próprio cliente).
 * A consulta periódica fica como reserva caso o canal caia.
 */
function useOrderRealtime(orderId: string, enabled: boolean) {
  const client = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const refresh = () =>
      void client.invalidateQueries({ queryKey: ["account", "order", orderId] });
    const channel = supabase
      .channel(`pedido-${orderId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders", filter: `id=eq.${orderId}` },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "order_events", filter: `order_id=eq.${orderId}` },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "payments", filter: `order_id=eq.${orderId}` },
        refresh,
      )
      .subscribe();
    return () => void supabase.removeChannel(channel);
  }, [client, orderId, enabled]);
}

function AccountOrderPage() {
  const { id } = Route.useParams();
  const fetchOrder = useServerFn(accountOrder);
  const valid = /^[0-9a-f-]{36}$/i.test(id);
  const query = useQuery({
    queryKey: ["account", "order", id],
    queryFn: () => fetchOrder({ data: { id } }),
    enabled: valid,
    refetchInterval: (q) => (q.state.data?.status === "pending_payment" ? 15_000 : 60_000),
    retry: false,
  });
  useOrderRealtime(id, valid && query.isSuccess);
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
  const approvedPayments = order.payments.filter((p) => p.approvedAt || p.status === "approved");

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
              atualiza em tempo real
            </span>
          </p>
        </div>
        <span className={`status-badge tone-${orderStatusTone[order.status]}`}>
          {orderStatusLabel[order.status]}
        </span>
      </div>

      {order.status === "pending_payment" &&
        (order.paymentStatus === "in_process" ? (
          <div className="account-alert">
            <p>Pagamento recebido. Aguardando a confirmação do Mercado Pago…</p>
          </div>
        ) : (
          <div className="account-alert">
            <p>
              Aguardando pagamento
              {order.expiresAt ? ` até ${formatDateTime(order.expiresAt)}` : ""}.
            </p>
            <Button asChild>
              <Link
                to="/pedido/$id"
                params={{ id: order.id }}
                search={{ token: order.publicToken }}
              >
                <CreditCard />
                Pagar agora
              </Link>
            </Button>
          </div>
        ))}

      {closed ? (
        <div className="account-alert account-alert-closed">
          <p>
            <XCircle size={16} aria-hidden="true" /> Pedido{" "}
            {orderStatusLabel[order.status].toLowerCase()}
            {order.status === "refunded" ? ": o valor foi devolvido pelo Mercado Pago." : "."}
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
                <SafeImage src={item.image} alt="" width={64} height={64} />
                <div>
                  <strong>{item.name}</strong>
                  <span>
                    {item.quantity} × {money(item.unitPrice)}
                  </span>
                  {item.personalizationText && (
                    <span className="account-quote">“{item.personalizationText}”</span>
                  )}
                  {item.personalizationId && (
                    <Link
                      to="/personalizacao/$id"
                      params={{ id: item.personalizationId }}
                      className="section-link"
                    >
                      <Paperclip size={13} />
                      Ver personalização e arquivos enviados
                    </Link>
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
              <Truck size={16} aria-hidden="true" />{" "}
              {order.shippingMethod === "pickup" ? "Retirada" : "Entrega"}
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
              <p className="text-sm text-muted-foreground">
                Retirada na loja: você recebe as instruções quando o pedido estiver pronto.
              </p>
            )}
            {order.trackingCode ? (
              <div className="account-tracking">
                <span>Código de rastreio</span>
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
                  <Button variant="ghost" size="sm" asChild>
                    <a
                      href="https://rastreamento.correios.com.br/app/index.php"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Rastrear nos Correios
                    </a>
                  </Button>
                </div>
              </div>
            ) : (
              order.shippingMethod === "delivery" && (
                <p className="text-sm text-muted-foreground">
                  O código de rastreio aparece aqui quando o pedido for enviado.
                </p>
              )
            )}
          </section>

          <section className="account-panel">
            <h3>
              <CreditCard size={16} aria-hidden="true" /> Pagamentos
            </h3>
            {order.payments.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum pagamento iniciado.</p>
            ) : (
              <ul className="account-payments">
                {order.payments.map((p) => (
                  <li key={p.id}>
                    <div>
                      <strong>
                        {paymentMethodLabel[p.method]}
                        {p.cardLastFour ? ` •••• ${p.cardLastFour}` : ""}
                        {p.installments > 1 ? ` · ${p.installments}x` : ""}
                      </strong>
                      <span>
                        {formatDateTime(p.approvedAt ?? p.createdAt)} ·{" "}
                        {paymentStatusLabel[p.status]}
                      </span>
                      {p.refundedAmount > 0 && <span>Reembolsado: {money(p.refundedAmount)}</span>}
                    </div>
                    <strong>{money(p.amount)}</strong>
                  </li>
                ))}
              </ul>
            )}
            {approvedPayments.length > 0 && (
              <Button variant="outline" size="sm" asChild>
                <Link to="/cliente/comprovante/$id" params={{ id: order.id }}>
                  <FileText />
                  Ver comprovante
                </Link>
              </Button>
            )}
          </section>

          <section className="account-panel">
            <h3>Histórico</h3>
            <ol className="order-timeline">
              {order.events.map((e, i) => (
                <li key={i}>
                  <strong>{e.status ? orderStatusLabel[e.status] : "Atualização"}</strong>
                  <span>{e.message}</span>
                  <time>{formatDateTime(e.createdAt)}</time>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
