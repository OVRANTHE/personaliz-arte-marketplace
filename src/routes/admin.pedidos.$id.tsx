import { useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Download,
  ExternalLink,
  EyeOff,
  FileText,
  Mic,
  Paperclip,
  Save,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { MarkedPhoto } from "@/components/personalization";
import { SafeImage } from "@/components/store/safe-image";
import {
  AdminCard,
  AdminPageHeader,
  ErrorBlock,
  Field,
  LoadingBlock,
  OrderStatusBadge,
  PaymentStatusBadge,
  errorMessage,
} from "@/components/admin/admin-ui";
import {
  adminChangeOrderStatus,
  adminGetOrder,
  adminRefundOrder,
  adminSaveOrderNotes,
} from "@/lib/admin.functions";
import {
  orderTransitions,
  parseMoneyInput,
  type AdminAttachment,
  type AdminOrderDetail,
} from "@/lib/admin-schema";
import { money } from "@/lib/catalog";
import {
  formatDateTime,
  orderStatusLabel,
  paymentMethodLabel,
  type OrderStatus,
} from "@/lib/order-status";

export const Route = createFileRoute("/admin/pedidos/$id")({
  head: () => ({
    meta: [
      { title: "Pedido | Painel PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: OrderPage,
});

function OrderPage() {
  const { id } = Route.useParams();
  const fetchOrder = useServerFn(adminGetOrder);
  const valid = /^[0-9a-f-]{36}$/i.test(id);
  const query = useQuery({
    queryKey: ["admin", "order", id],
    queryFn: () => fetchOrder({ data: { id } }),
    enabled: valid,
  });
  const back = (
    <Button variant="ghost" size="sm" asChild>
      <Link to="/admin/pedidos">
        <ArrowLeft />
        Pedidos
      </Link>
    </Button>
  );

  if (!valid)
    return (
      <>
        <AdminPageHeader title="Pedido" actions={back} />
        <ErrorBlock error={new Error("Endereço de pedido inválido.")} />
      </>
    );
  if (query.isPending) return <LoadingBlock />;
  if (query.error)
    return (
      <>
        <AdminPageHeader title="Pedido" actions={back} />
        <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
      </>
    );
  return <OrderDetail order={query.data} back={back} />;
}

function OrderDetail({ order, back }: { order: AdminOrderDetail; back: ReactNode }) {
  const attachments = order.items.reduce((n, i) => n + (i.personalization?.files.length ?? 0), 0);
  return (
    <>
      <AdminPageHeader
        title={`Pedido ${order.number}`}
        description={
          <>
            Criado em {formatDateTime(order.createdAt)} · <OrderStatusBadge status={order.status} />
          </>
        }
        actions={
          <>
            {back}
            <Button variant="outline" size="sm" asChild>
              <a
                href={`/pedido/${order.id}?token=${order.publicToken}`}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink />
                Página do cliente
              </a>
            </Button>
          </>
        }
      />
      <div className="admin-editor-grid">
        <div className="admin-stack">
          <AdminCard
            title="Itens"
            description={
              attachments ? `${attachments} arquivo(s) anexado(s) pelo cliente` : undefined
            }
          >
            <ul className="admin-order-items">
              {order.items.map((item) => (
                <li key={item.id}>
                  <div className="admin-order-item-head">
                    <SafeImage
                      src={item.image}
                      alt=""
                      className="admin-thumb"
                      width={48}
                      height={48}
                    />
                    <div>
                      {item.productId ? (
                        <Link
                          to="/admin/produtos/$id"
                          params={{ id: String(item.productId) }}
                          className="admin-link"
                        >
                          {item.name}
                        </Link>
                      ) : (
                        <strong>{item.name}</strong>
                      )}
                      <small className="admin-sub">
                        {item.sku} · {item.quantity} × {money(item.unitPrice)}
                      </small>
                    </div>
                    <strong className="num">{money(item.total)}</strong>
                  </div>
                  {item.personalizationText && (
                    <p className="admin-quote">
                      <strong>Texto do cliente:</strong> {item.personalizationText}
                    </p>
                  )}
                  {item.personalization && <PersonalizationBlock data={item.personalization} />}
                </li>
              ))}
            </ul>
            <dl className="admin-totals">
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
                <dt>Frete ({order.shippingMethod === "pickup" ? "retirada" : "entrega"})</dt>
                <dd>{order.shipping ? money(order.shipping) : "Grátis"}</dd>
              </div>
              <div className="is-total">
                <dt>Total</dt>
                <dd>{money(order.total)}</dd>
              </div>
            </dl>
            {order.note && (
              <p className="admin-quote">
                <strong>Observação do cliente:</strong> {order.note}
              </p>
            )}
          </AdminCard>

          <AdminCard title="Histórico">
            <ol className="order-timeline">
              {order.events.map((e, i) => (
                <li key={i}>
                  <strong>
                    {e.status ? orderStatusLabel[e.status] : "Anotação"}
                    {!e.visibleToCustomer && (
                      <span className="admin-internal">
                        <EyeOff size={12} aria-hidden="true" />
                        interno
                      </span>
                    )}
                  </strong>
                  <span>{e.message}</span>
                  <time>{formatDateTime(e.createdAt)}</time>
                </li>
              ))}
            </ol>
          </AdminCard>
        </div>

        <div className="admin-stack admin-editor-side">
          <StatusCard order={order} />
          <NotesCard order={order} />
          <AdminCard title="Cliente">
            <div className="admin-kv">
              <strong>
                {order.customerId ? (
                  <Link
                    to="/admin/clientes/$id"
                    params={{ id: order.customerId }}
                    className="admin-link"
                  >
                    {order.customerName}
                  </Link>
                ) : (
                  order.customerName
                )}
              </strong>
              <a href={`mailto:${order.customerEmail}`} className="admin-link">
                {order.customerEmail}
              </a>
              <a
                href={`https://wa.me/55${order.customerPhone.replace(/\D/g, "")}`}
                target="_blank"
                rel="noreferrer"
                className="admin-link"
              >
                {order.customerPhone}
              </a>
              {order.customerDocument && (
                <span className="muted">CPF {order.customerDocument}</span>
              )}
            </div>
          </AdminCard>
          <AdminCard title={order.shippingMethod === "pickup" ? "Retirada na loja" : "Entrega"}>
            {order.shippingAddress ? (
              <address className="order-address">
                {order.shippingAddress.street}, {order.shippingAddress.number}
                {order.shippingAddress.complement ? ` – ${order.shippingAddress.complement}` : ""}
                <br />
                {order.shippingAddress.neighborhood} · {order.shippingAddress.city}/
                {order.shippingAddress.state}
                <br />
                CEP {order.shippingAddress.zipcode}
              </address>
            ) : (
              <p className="muted">O cliente retira o pedido.</p>
            )}
            {order.trackingCode && (
              <p className="admin-sub">
                Rastreio: <strong>{order.trackingCode}</strong>
              </p>
            )}
          </AdminCard>
          <AdminCard title="Pagamento">
            <div className="admin-kv">
              <span>
                <PaymentStatusBadge status={order.paymentStatus} />{" "}
                {order.paymentMethod
                  ? paymentMethodLabel[order.paymentMethod]
                  : "Método não escolhido"}
              </span>
              {order.paidAt && (
                <span className="muted">Pago em {formatDateTime(order.paidAt)}</span>
              )}
              {order.status === "pending_payment" && order.expiresAt && (
                <span className="muted">Reserva até {formatDateTime(order.expiresAt)}</span>
              )}
            </div>
            {order.payments.length > 0 && (
              <ul className="admin-list">
                {order.payments.map((p) => (
                  <li key={p.providerPaymentId}>
                    <div>
                      <strong>
                        {paymentMethodLabel[p.method]}
                        {p.cardLastFour ? ` •••• ${p.cardLastFour}` : ""}
                        {p.installments > 1 ? ` · ${p.installments}x` : ""}
                      </strong>
                      <small className="admin-sub">
                        MP {p.providerPaymentId} · {formatDateTime(p.createdAt)}
                        {p.statusDetail ? ` · ${p.statusDetail}` : ""}
                      </small>
                      <small className="admin-sub">
                        {p.approvedAt
                          ? `Aprovado em ${formatDateTime(p.approvedAt)}`
                          : "Não aprovado"}
                        {p.feeAmount !== null ? ` · tarifa ${money(p.feeAmount)}` : ""}
                        {p.netAmount !== null ? ` · líquido ${money(p.netAmount)}` : ""}
                        {p.refundedAmount > 0 ? ` · reembolsado ${money(p.refundedAmount)}` : ""}
                      </small>
                    </div>
                    <div className="admin-list-end">
                      <span>{money(p.amount)}</span>
                      <PaymentStatusBadge status={p.status} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {order.refunds.length > 0 && (
              <>
                <strong className="admin-attach-title">Reembolsos</strong>
                <ul className="admin-list">
                  {order.refunds.map((r) => (
                    <li key={r.id}>
                      <div>
                        <strong>{money(r.amount)}</strong>
                        <small className="admin-sub">
                          {formatDateTime(r.createdAt)}
                          {r.reason ? ` · ${r.reason}` : ""}
                        </small>
                      </div>
                      <span
                        className={`status-badge ${r.status === "approved" ? "tone-success" : "tone-warning"}`}
                      >
                        {r.status === "approved" ? "Confirmado" : "Aguardando Mercado Pago"}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </AdminCard>
          {order.payments.some((p) => p.status === "approved") && <RefundCard order={order} />}
        </div>
      </div>
    </>
  );
}

function PersonalizationBlock({
  data,
}: {
  data: NonNullable<AdminOrderDetail["items"][number]["personalization"]>;
}) {
  const [preview, setPreview] = useState<AdminAttachment | null>(null);
  const images = data.files.filter((f) => f.kind === "image");
  return (
    <div className="admin-personalization">
      <div className="admin-personalization-photo">
        <MarkedPhoto image={data.image} name={data.productName} point={data.point} />
        {data.point && (
          <small className="admin-sub">
            Local marcado: {data.point.x.toFixed(1)}% da esquerda · {data.point.y.toFixed(1)}% do
            topo
          </small>
        )}
      </div>
      <div className="admin-stack">
        {data.instructions && (
          <p className="admin-quote">
            <strong>Instruções:</strong> {data.instructions}
          </p>
        )}
        <div>
          <strong className="admin-attach-title">
            <Paperclip size={14} aria-hidden="true" />
            Anexos ({data.files.length})
          </strong>
          {data.files.length === 0 ? (
            <p className="muted">Nenhum arquivo enviado.</p>
          ) : (
            <ul className="admin-attachments">
              {data.files.map((file) => (
                <li key={file.url || file.name}>
                  {file.kind === "image" ? (
                    <button
                      type="button"
                      className="admin-attachment-thumb"
                      onClick={() => setPreview(file)}
                      aria-label={`Ampliar ${file.name}`}
                    >
                      <img src={file.url} alt={file.name} loading="lazy" />
                    </button>
                  ) : file.kind === "pdf" ? (
                    <a
                      className="admin-attachment-thumb is-file"
                      href={file.url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Abrir ${file.name}`}
                    >
                      <FileText />
                    </a>
                  ) : (
                    <span className="admin-attachment-thumb is-file">
                      <Mic />
                    </span>
                  )}
                  <div className="admin-attachment-info">
                    <strong title={file.name}>{file.name}</strong>
                    <small className="muted">Enviado em {formatDateTime(file.uploadedAt)}</small>
                    {file.kind === "audio" && file.url && (
                      <audio controls src={file.url} preload="none" />
                    )}
                    {file.downloadUrl && (
                      <a
                        className="admin-link admin-download"
                        href={file.downloadUrl}
                        rel="noreferrer"
                      >
                        <Download size={14} aria-hidden="true" />
                        Baixar
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Link
          to="/personalizacao/$id"
          params={{ id: data.id }}
          target="_blank"
          className="admin-link admin-sub"
        >
          Abrir link de compartilhamento da personalização
        </Link>
      </div>
      <Dialog
        open={preview !== null}
        onOpenChange={(open) => {
          if (!open) setPreview(null);
        }}
      >
        <DialogContent className="product-lightbox">
          <DialogTitle>{preview?.name}</DialogTitle>
          <DialogDescription>
            Enviado em {preview ? formatDateTime(preview.uploadedAt) : ""}
          </DialogDescription>
          <div className="product-lightbox-stage">
            {preview && <img src={preview.url} alt={preview.name} />}
          </div>
          <div className="admin-page-actions">
            {preview?.downloadUrl && (
              <Button asChild>
                <a href={preview.downloadUrl}>
                  <Download />
                  Baixar arquivo
                </a>
              </Button>
            )}
            {images.length > 1 &&
              images.map((img) => (
                <button
                  key={img.url}
                  type="button"
                  className={`admin-attachment-thumb small ${img.url === preview?.url ? "is-active" : ""}`}
                  onClick={() => setPreview(img)}
                  aria-label={`Ver ${img.name}`}
                >
                  <img src={img.url} alt="" />
                </button>
              ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatusCard({ order }: { order: AdminOrderDetail }) {
  const client = useQueryClient();
  const change = useServerFn(adminChangeOrderStatus);
  const options = orderTransitions[order.status];
  const [status, setStatus] = useState<OrderStatus | "">(options[0] ?? "");
  const [message, setMessage] = useState("");
  const [tracking, setTracking] = useState(order.trackingCode);
  const mutation = useMutation({
    mutationFn: () =>
      change({
        data: {
          orderId: order.id,
          status: status as OrderStatus,
          message,
          ...(status === "shipped" && tracking ? { trackingCode: tracking } : {}),
        },
      }),
    onSuccess: () => {
      toast.success("Status atualizado.");
      setMessage("");
      void client.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const destructive = status === "cancelled" || status === "refunded";

  return (
    <AdminCard title="Status do pedido" actions={<OrderStatusBadge status={order.status} />}>
      {options.length === 0 ? (
        <p className="muted">
          Este pedido está encerrado ({orderStatusLabel[order.status].toLowerCase()}).
        </p>
      ) : (
        <>
          <Field label="Novo status">
            <select
              className="admin-input"
              value={status}
              onChange={(e) => setStatus(e.target.value as OrderStatus)}
            >
              {options.map((s) => (
                <option key={s} value={s}>
                  {orderStatusLabel[s]}
                </option>
              ))}
            </select>
          </Field>
          {status === "shipped" && (
            <Field label="Código de rastreio">
              <input
                className="admin-input"
                value={tracking}
                maxLength={60}
                onChange={(e) => setTracking(e.target.value)}
              />
            </Field>
          )}
          <Field
            label="Mensagem ao cliente"
            hint="Aparece no acompanhamento do pedido. Vazio usa a mensagem padrão."
          >
            <textarea
              className="admin-input"
              rows={2}
              maxLength={1000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </Field>
          {destructive && (
            <p className="admin-note">
              Cancelar devolve o estoque reservado. Pedidos pagos são encerrados pelo reembolso
              (cartão abaixo), confirmado pelo Mercado Pago.
            </p>
          )}
          {order.status === "pending_payment" && (
            <p className="admin-note">
              O pagamento é confirmado automaticamente pelo webhook do Mercado Pago.
            </p>
          )}
          <Button
            disabled={!status || mutation.isPending}
            variant={destructive ? "destructive" : "default"}
            onClick={() => {
              if (destructive && !confirm(`Confirmar: ${orderStatusLabel[status as OrderStatus]}?`))
                return;
              mutation.mutate();
            }}
          >
            {mutation.isPending
              ? "Atualizando…"
              : `Marcar como ${status ? orderStatusLabel[status].toLowerCase() : "…"}`}
          </Button>
        </>
      )}
    </AdminCard>
  );
}

function NotesCard({ order }: { order: AdminOrderDetail }) {
  const client = useQueryClient();
  const save = useServerFn(adminSaveOrderNotes);
  const [note, setNote] = useState(order.adminNote);
  const [tracking, setTracking] = useState(order.trackingCode);
  const dirty = note !== order.adminNote || tracking !== order.trackingCode;
  const mutation = useMutation({
    mutationFn: () =>
      save({ data: { orderId: order.id, adminNote: note, trackingCode: tracking } }),
    onSuccess: () => {
      toast.success("Anotações salvas.");
      void client.invalidateQueries({ queryKey: ["admin", "order", order.id] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <AdminCard title="Anotações internas" description="Visíveis só para a equipe.">
      <Field label="Anotação">
        <textarea
          className="admin-input"
          rows={3}
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
      <Field label="Código de rastreio">
        <input
          className="admin-input"
          maxLength={60}
          value={tracking}
          onChange={(e) => setTracking(e.target.value)}
        />
      </Field>
      <Button
        variant="secondary"
        disabled={!dirty || mutation.isPending}
        onClick={() => mutation.mutate()}
      >
        <Save />
        {mutation.isPending ? "Salvando…" : "Salvar anotações"}
      </Button>
    </AdminCard>
  );
}

function RefundCard({ order }: { order: AdminOrderDetail }) {
  const client = useQueryClient();
  const refund = useServerFn(adminRefundOrder);
  const approved = order.payments.find((p) => p.status === "approved");
  const pending = order.refunds
    .filter((r) => r.status === "pending")
    .reduce((s, r) => s + r.amount, 0);
  const available = approved ? Math.max(0, approved.amount - approved.refundedAmount - pending) : 0;
  const [mode, setMode] = useState<"total" | "partial">("total");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const mutation = useMutation({
    mutationFn: () => {
      const value = mode === "partial" ? parseMoneyInput(amount) : null;
      return refund({
        data: { orderId: order.id, reason, ...(value !== null ? { amount: value } : {}) },
      });
    },
    onSuccess: (r) => {
      toast.success(
        `Reembolso de ${money(r.amount)} solicitado. O pedido muda quando o Mercado Pago confirmar.`,
      );
      setAmount("");
      setReason("");
      void client.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (!approved) return null;
  return (
    <AdminCard
      title="Reembolso"
      description={`Disponível para reembolso: ${money(available)} · pelo Mercado Pago`}
    >
      {available <= 0 ? (
        <p className="muted">Não há saldo a reembolsar neste pagamento.</p>
      ) : (
        <>
          <div className="admin-segmented" role="radiogroup" aria-label="Tipo de reembolso">
            <Button
              type="button"
              size="sm"
              variant={mode === "total" ? "default" : "ghost"}
              aria-pressed={mode === "total"}
              onClick={() => setMode("total")}
            >
              Total
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === "partial" ? "default" : "ghost"}
              aria-pressed={mode === "partial"}
              onClick={() => setMode("partial")}
            >
              Parcial
            </Button>
          </div>
          {mode === "partial" && (
            <Field label="Valor (R$)">
              <input
                className="admin-input"
                inputMode="decimal"
                value={amount}
                maxLength={12}
                onChange={(e) => setAmount(e.target.value)}
              />
            </Field>
          )}
          <Field label="Motivo *">
            <input
              className="admin-input"
              value={reason}
              maxLength={300}
              placeholder="Ex.: arte não aprovada, item com defeito"
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <p className="admin-note">
            Reembolso total devolve o estoque e marca o pedido como reembolsado quando o Mercado
            Pago confirmar.
          </p>
          <Button
            variant="destructive"
            disabled={
              mutation.isPending || reason.trim().length < 3 || (mode === "partial" && !amount)
            }
            onClick={() => {
              if (
                !confirm(
                  mode === "total"
                    ? `Reembolsar ${money(available)} ao cliente pelo Mercado Pago?`
                    : `Reembolsar R$ ${amount} ao cliente pelo Mercado Pago?`,
                )
              )
                return;
              try {
                mutation.mutate();
              } catch (err) {
                toast.error(errorMessage(err));
              }
            }}
          >
            {mutation.isPending ? "Solicitando…" : "Solicitar reembolso"}
          </Button>
        </>
      )}
    </AdminCard>
  );
}
