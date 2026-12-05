import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CheckCircle2,
  Clock,
  CreditCard,
  MessageCircle,
  Package,
  QrCode,
  Truck,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { StoreShell } from "@/components/store/store-shell";
import { SafeImage } from "@/components/store/safe-image";
import { PixPanel } from "@/components/checkout/pix-panel";
import { CardPanel } from "@/components/checkout/card-panel";
import { cancelOrder, getOrder, getPaymentConfig } from "@/lib/orders.functions";
import { money, whatsappUrl } from "@/lib/catalog";
import {
  formatDateTime,
  orderStatusLabel,
  orderStatusTone,
  paymentMethodLabel,
  soldStatuses,
  type OrderView,
  type PaymentMethod,
} from "@/lib/order-status";
import { rememberOrder } from "@/lib/order-history";
import { friendlyError } from "@/lib/error-message";

type OrderSearch = { token?: string | undefined };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/pedido/$id")({
  validateSearch: (search: Record<string, unknown>): OrderSearch => ({
    token:
      typeof search["token"] === "string" && UUID.test(search["token"])
        ? search["token"]
        : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Meu pedido | PersonalizArte" },
      {
        name: "description",
        content: "Acompanhe o pagamento e a produção do seu pedido PersonalizArte.",
      },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: OrderPage,
});

const orderQueryKey = (id: string) => ["order", id] as const;

function OrderPage() {
  const { id } = Route.useParams();
  const { token } = Route.useSearch();
  const queryClient = useQueryClient();
  const fetchOrder = useServerFn(getOrder);
  const cancel = useServerFn(cancelOrder);
  const paymentConfig = useQuery({
    queryKey: ["payment-config"],
    queryFn: () => getPaymentConfig(),
    staleTime: 5 * 60_000,
  });
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [cardMessage, setCardMessage] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const query = useQuery({
    queryKey: orderQueryKey(id),
    queryFn: () => fetchOrder({ data: { orderId: id, ...(token ? { token } : {}) } }),
    retry: 1,
    refetchInterval: (q) => (q.state.data?.status === "pending_payment" ? 5_000 : false),
    refetchIntervalInBackground: false,
  });
  const order = query.data;

  useEffect(() => {
    if (order && token) rememberOrder({ id: order.id, token, number: order.number });
  }, [order, token]);

  useEffect(() => {
    if (order && method === null) setMethod(order.paymentMethod ?? "pix");
  }, [order, method]);

  const refresh = () => void queryClient.invalidateQueries({ queryKey: orderQueryKey(id) });
  const isCard = method === "credit_card" || method === "debit_card";

  async function handleCancel() {
    if (!order || !confirm("Cancelar este pedido? Os produtos voltam para o estoque.")) return;
    setCancelling(true);
    try {
      await cancel({ data: { orderId: order.id, ...(token ? { token } : {}) } });
      refresh();
    } catch (err) {
      alert(friendlyError(err, "Não foi possível cancelar."));
    } finally {
      setCancelling(false);
    }
  }

  return (
    <StoreShell>
      <div className="store-container order-page">
        {query.isPending ? (
          <p role="status" className="text-muted-foreground">
            Carregando pedido…
          </p>
        ) : query.isError || !order ? (
          <section className="order-missing">
            <h1>Pedido não encontrado</h1>
            <p>Confira o link recebido ou entre na sua conta para ver seus pedidos.</p>
            <div className="audio-actions">
              <Button asChild>
                <Link to="/cliente/minha-conta">Minha conta</Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/catalogo" search={{ categoria: "Todos" }}>
                  Voltar à loja
                </Link>
              </Button>
            </div>
          </section>
        ) : (
          <>
            <OrderHeader order={order} />
            <div className="order-grid">
              <div>
                {order.status === "pending_payment" && (
                  <section className="checkout-card">
                    <h2>Pagamento</h2>
                    {order.paymentStatus === "in_process" ? (
                      <p className="order-note">
                        <Clock size={16} />
                        Pagamento recebido. Aguardando a confirmação do Mercado Pago — esta página
                        atualiza sozinha assim que o pagamento for confirmado.
                      </p>
                    ) : (
                      <>
                        <div
                          className="checkout-choices"
                          role="tablist"
                          aria-label="Forma de pagamento"
                        >
                          <button
                            type="button"
                            role="tab"
                            aria-selected={method === "pix"}
                            className={`checkout-choice ${method === "pix" ? "selected" : ""}`}
                            onClick={() => setMethod("pix")}
                          >
                            <QrCode />
                            <span>
                              <strong>PIX</strong>
                              <small>Aprovação imediata</small>
                            </span>
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={isCard}
                            className={`checkout-choice ${isCard ? "selected" : ""}`}
                            onClick={() => setMethod("credit_card")}
                          >
                            <CreditCard />
                            <span>
                              <strong>Cartão de crédito ou débito</strong>
                              <small>Ambiente seguro Mercado Pago</small>
                            </span>
                          </button>
                        </div>
                        {order.paymentStatus === "rejected" && !cardMessage && (
                          <p className="form-error">
                            O último pagamento não foi aprovado. Tente novamente ou escolha outra
                            forma.
                          </p>
                        )}
                        {method === "pix" && (
                          <PixPanel
                            orderId={order.id}
                            token={token}
                            existing={order.payment}
                            onCreated={refresh}
                          />
                        )}
                        {isCard &&
                          (paymentConfig.data?.enabled && paymentConfig.data.publicKey ? (
                            <CardPanel
                              orderId={order.id}
                              token={token}
                              amount={order.total}
                              email={order.customerEmail}
                              publicKey={paymentConfig.data.publicKey}
                              maxInstallments={paymentConfig.data.maxInstallments}
                              onResult={(result) => {
                                setCardMessage(result.message);
                                refresh();
                              }}
                            />
                          ) : paymentConfig.isPending ? (
                            <p className="text-muted-foreground">Carregando…</p>
                          ) : (
                            <p className="form-error">
                              Pagamento com cartão indisponível no momento. Use o PIX.
                            </p>
                          ))}
                        {cardMessage && <p className="order-note">{cardMessage}</p>}
                      </>
                    )}
                    {order.expiresAt && (
                      <p className="checkout-hint">
                        Os produtos ficam reservados até {formatDateTime(order.expiresAt)}.
                      </p>
                    )}
                    <Button
                      variant="ghost"
                      className="mt-2"
                      onClick={() => void handleCancel()}
                      disabled={cancelling || order.paymentStatus === "in_process"}
                    >
                      Cancelar pedido
                    </Button>
                  </section>
                )}
                <OrderTimeline order={order} />
              </div>
              <OrderDetails order={order} />
            </div>
          </>
        )}
      </div>
    </StoreShell>
  );
}

function OrderHeader({ order }: { order: OrderView }) {
  const paid = soldStatuses.includes(order.status);
  const Icon = paid
    ? CheckCircle2
    : order.status === "pending_payment"
      ? Clock
      : order.status === "shipped"
        ? Truck
        : XCircle;
  return (
    <header className={`order-hero tone-${orderStatusTone[order.status]}`}>
      <Icon size={34} />
      <div>
        <span className="eyebrow">Pedido {order.number}</span>
        <h1>
          {order.status === "paid"
            ? "Pagamento aprovado! Obrigado pela compra."
            : order.status === "pending_payment"
              ? "Falta pouco: conclua o pagamento"
              : orderStatusLabel[order.status]}
        </h1>
        <p>
          Feito em {formatDateTime(order.createdAt)} · {orderStatusLabel[order.status]}
          {order.paymentMethod ? ` · ${paymentMethodLabel[order.paymentMethod]}` : ""}
        </p>
        {paid && (
          <p>
            Acompanhe as atualizações por aqui. Se precisar ajustar a arte, a loja entra em contato
            pelos dados informados no pedido.
          </p>
        )}
      </div>
    </header>
  );
}

function OrderTimeline({ order }: { order: OrderView }) {
  if (!order.events.length) return null;
  return (
    <section className="checkout-card">
      <h2>Acompanhamento</h2>
      <ol className="order-timeline">
        {[...order.events].reverse().map((event, index) => (
          <li key={`${event.createdAt}-${index}`}>
            <strong>{event.status ? orderStatusLabel[event.status] : "Atualização"}</strong>
            <span>{event.message}</span>
            <time dateTime={event.createdAt}>{formatDateTime(event.createdAt)}</time>
          </li>
        ))}
      </ol>
      {order.trackingCode && (
        <p className="order-note">
          <Truck size={16} />
          Código de rastreio: <strong>{order.trackingCode}</strong>
        </p>
      )}
    </section>
  );
}

function OrderDetails({ order }: { order: OrderView }) {
  const help = whatsappUrl(`Olá! Tenho uma dúvida sobre o pedido ${order.number}.`);
  return (
    <aside className="checkout-summary">
      <h2>Itens</h2>
      <ul className="checkout-lines">
        {order.items.map((item) => (
          <li key={item.id}>
            <div className="checkout-line-photo">
              {item.image ? (
                <SafeImage src={item.image} alt={item.name} width={56} height={56} />
              ) : (
                <Package />
              )}
            </div>
            <div>
              <p className="checkout-line-name">{item.name}</p>
              {item.personalizationText && (
                <p className="checkout-line-meta">{item.personalizationText}</p>
              )}
              {item.personalizationId && (
                <a
                  className="section-link"
                  href={`/personalizacao/${item.personalizationId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Ver personalização
                </a>
              )}
              <p className="checkout-line-meta">
                {item.quantity} × {money(item.unitPrice)}
              </p>
            </div>
            <strong>{money(item.total)}</strong>
          </li>
        ))}
      </ul>
      <dl className="checkout-totals">
        <div>
          <dt>Subtotal</dt>
          <dd>{money(order.subtotal)}</dd>
        </div>
        {order.discount > 0 && (
          <div className="discount">
            <dt>Desconto{order.couponCode ? ` (${order.couponCode})` : ""}</dt>
            <dd>− {money(order.discount)}</dd>
          </div>
        )}
        <div>
          <dt>{order.shippingMethod === "pickup" ? "Retirada" : "Frete"}</dt>
          <dd>{order.shipping === 0 ? "Grátis" : money(order.shipping)}</dd>
        </div>
        <div className="grand-total">
          <dt>Total</dt>
          <dd>{money(order.total)}</dd>
        </div>
      </dl>
      <h2>{order.shippingMethod === "pickup" ? "Retirada" : "Entrega"}</h2>
      {order.shippingMethod === "pickup" || !order.shippingAddress ? (
        <p className="checkout-line-meta">
          Retirada na loja: você recebe as instruções quando o pedido estiver pronto.
        </p>
      ) : (
        <address className="order-address">
          {order.customerName}
          <br />
          {order.shippingAddress.street}, {order.shippingAddress.number}
          {order.shippingAddress.complement ? ` – ${order.shippingAddress.complement}` : ""}
          <br />
          {order.shippingAddress.neighborhood} · {order.shippingAddress.city}/
          {order.shippingAddress.state}
          <br />
          CEP {order.shippingAddress.zipcode.replace(/^(\d{5})(\d{3})$/, "$1-$2")}
        </address>
      )}
      <Button asChild variant="whatsapp" className="w-full mt-4">
        <a href={help} target="_blank" rel="noopener noreferrer">
          <MessageCircle />
          Falar com a loja sobre este pedido
        </a>
      </Button>
    </aside>
  );
}
