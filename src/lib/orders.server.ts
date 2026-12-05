import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database, Json } from "@/integrations/supabase/types";
import { resolveStoredImage } from "./catalog.server";
import type { CheckoutData, QuoteInput } from "./checkout-schema";
import type {
  OrderAddress,
  OrderStatus,
  OrderSummary,
  OrderView,
  PaymentMethod,
  PaymentStatus,
  PaymentView,
} from "./order-status";
import {
  createCardPayment,
  createPixPayment,
  createRefund,
  describeStatusDetail,
  getPayment,
  mapProviderStatus,
  paymentFinancials,
  paymentMethodOf,
  PaymentConfigError,
  PaymentProviderError,
  type CardPaymentInput,
  type MpPayment,
} from "./payments/mercadopago.server";

// Serviço de pedidos: toda escrita sensível passa pelas funções do banco
// (place_order, mark_order_paid, release_order) usando a service role.

type OrderRow = Database["public"]["Tables"]["orders"]["Row"];
type OrderItemRow = Database["public"]["Tables"]["order_items"]["Row"];
type PaymentRow = Database["public"]["Tables"]["payments"]["Row"];

/** Erro com mensagem que pode ser mostrada ao cliente. */
export class OrderError extends Error {
  readonly expose = true;
}

function rpcMessage(error: { code?: string; message?: string } | null, fallback: string) {
  if (error?.code === "P0001" && error.message) return error.message;
  if (error) console.error("[pedidos]", error);
  return fallback;
}

// -----------------------------------------------------------------------------
// Cotação e criação
// -----------------------------------------------------------------------------

const quoteResultSchema = z.object({
  items: z.array(
    z.object({
      product_id: z.number(),
      name: z.string().nullable(),
      unit_price: z.number().nullable(),
      quantity: z.number().nullable(),
      line_total: z.number(),
      stock: z.number().nullable(),
      error: z.string().nullable(),
    }),
  ),
  errors: z.array(z.string()),
  subtotal: z.number(),
  discount: z.number(),
  shipping: z.number(),
  total: z.number(),
  coupon: z
    .object({
      code: z.string(),
      description: z.string(),
      type: z.string(),
      discount: z.number(),
      free_shipping: z.boolean(),
    })
    .nullable(),
  coupon_error: z.string().nullable(),
  delivery_fee: z.number(),
  pickup_enabled: z.boolean(),
  pickup_instructions: z.string(),
  free_shipping_min: z.number().nullable(),
  reservation_minutes: z.number(),
  max_installments: z.number(),
  production_days: z.number(),
});

export type Quote = {
  items: {
    productId: number;
    name: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
    stock: number | null;
    error: string | null;
  }[];
  errors: string[];
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  coupon: { code: string; description: string; discount: number; freeShipping: boolean } | null;
  couponError: string | null;
  deliveryFee: number;
  pickupEnabled: boolean;
  pickupInstructions: string;
  freeShippingMin: number | null;
  reservationMinutes: number;
  maxInstallments: number;
  productionDays: number;
};

export async function quoteCart(
  input: QuoteInput & { items: { productId: number; quantity: number }[] },
): Promise<Quote> {
  const payload = {
    items: input.items.map((item) => ({ product_id: item.productId, quantity: item.quantity })),
    shipping_method: input.shippingMethod,
    ...(input.couponCode ? { coupon_code: input.couponCode } : {}),
    ...(input.email ? { customer: { email: input.email } } : {}),
  };
  const { data, error } = await supabaseAdmin.rpc("quote_order", { _payload: payload as Json });
  if (error) throw new OrderError(rpcMessage(error, "Não foi possível calcular o pedido agora."));
  const q = quoteResultSchema.parse(data);
  return {
    items: q.items.map((i) => ({
      productId: i.product_id,
      name: i.name ?? "Produto indisponível",
      unitPrice: i.unit_price ?? 0,
      quantity: i.quantity ?? 0,
      lineTotal: i.line_total,
      stock: i.stock,
      error: i.error,
    })),
    errors: q.errors,
    subtotal: q.subtotal,
    discount: q.discount,
    shipping: q.shipping,
    total: q.total,
    coupon: q.coupon
      ? {
          code: q.coupon.code,
          description: q.coupon.description,
          discount: q.coupon.discount,
          freeShipping: q.coupon.free_shipping,
        }
      : null,
    couponError: q.coupon_error,
    deliveryFee: q.delivery_fee,
    pickupEnabled: q.pickup_enabled,
    pickupInstructions: q.pickup_instructions,
    freeShippingMin: q.free_shipping_min,
    reservationMinutes: q.reservation_minutes,
    maxInstallments: q.max_installments,
    productionDays: q.production_days,
  };
}

const placedSchema = z.object({
  id: z.string().uuid(),
  number: z.string(),
  public_token: z.string().uuid(),
  total: z.number(),
  expires_at: z.string(),
});

export async function placeOrder(data: CheckoutData, userId: string | null) {
  const payload = {
    ...(userId ? { user_id: userId } : {}),
    payment_method: data.paymentMethod,
    shipping_method: data.shippingMethod,
    ...(data.couponCode ? { coupon_code: data.couponCode } : {}),
    note: data.note ?? "",
    customer: data.customer,
    ...(data.shippingMethod === "delivery" && data.address
      ? { address: { ...data.address, complement: data.address.complement ?? "" } }
      : {}),
    items: data.items.map((item) => ({
      product_id: item.productId,
      quantity: item.quantity,
      ...(item.personalizationId ? { personalization_id: item.personalizationId } : {}),
      personalization_text: item.personalization ?? "",
    })),
  };
  const { data: result, error } = await supabaseAdmin.rpc("place_order", {
    _payload: payload as Json,
  });
  if (error)
    throw new OrderError(rpcMessage(error, "Não foi possível criar o pedido. Tente novamente."));
  const placed = placedSchema.parse(result);
  return {
    id: placed.id,
    number: placed.number,
    token: placed.public_token,
    total: placed.total,
    expiresAt: placed.expires_at,
  };
}

// -----------------------------------------------------------------------------
// Leitura e controle de acesso
// -----------------------------------------------------------------------------

/** Token de convidado (link do pedido) ou dono da conta. Comparação em tempo constante. */
function tokenMatches(expected: string, provided: string | null | undefined) {
  if (!provided || provided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1)
    diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  return diff === 0;
}

export type OrderAccess = { token?: string | null | undefined; userId?: string | null | undefined };

async function fetchOrderRow(orderId: string) {
  const { data, error } = await supabaseAdmin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw new OrderError(rpcMessage(error, "Não foi possível abrir o pedido."));
  return data;
}

export async function authorizeOrder(orderId: string, access: OrderAccess): Promise<OrderRow> {
  const row = await fetchOrderRow(orderId);
  const allowed =
    row &&
    (tokenMatches(row.public_token, access.token) ||
      (!!access.userId && row.user_id === access.userId));
  if (!row || !allowed) throw new OrderError("Pedido não encontrado.");
  return row;
}

function toNumber(value: number | string | null | undefined) {
  return value === null || value === undefined ? 0 : Number(value);
}

const addressSchema = z.object({
  zipcode: z.string(),
  street: z.string(),
  number: z.string(),
  complement: z.string(),
  neighborhood: z.string(),
  city: z.string(),
  state: z.string(),
});

export function toPaymentView(row: PaymentRow): PaymentView {
  return {
    id: row.id,
    providerPaymentId: row.provider_payment_id,
    method: row.method,
    status: row.status,
    statusDetail: row.status_detail,
    amount: toNumber(row.amount),
    installments: row.installments,
    cardBrand: row.card_brand,
    cardLastFour: row.card_last_four,
    pix:
      row.method === "pix" && row.pix_qr_code
        ? {
            qrCode: row.pix_qr_code,
            qrCodeBase64: row.pix_qr_code_base64 ?? "",
            ticketUrl: row.pix_ticket_url,
            expiresAt: row.expires_at,
          }
        : null,
    createdAt: row.created_at,
    approvedAt: row.approved_at,
    refundedAmount: toNumber(row.refunded_amount),
  };
}

export async function buildOrderView(row: OrderRow): Promise<OrderView> {
  const [items, payments, events, refunds] = await Promise.all([
    supabaseAdmin.from("order_items").select("*").eq("order_id", row.id).order("id"),
    supabaseAdmin
      .from("payments")
      .select("*")
      .eq("order_id", row.id)
      .order("created_at", { ascending: false }),
    supabaseAdmin
      .from("order_events")
      .select("status,message,created_at")
      .eq("order_id", row.id)
      .eq("visible_to_customer", true)
      .order("created_at"),
    supabaseAdmin
      .from("payment_refunds")
      .select("amount,status,created_at")
      .eq("order_id", row.id)
      .order("created_at"),
  ]);
  const itemRows: OrderItemRow[] = items.data ?? [];
  const images = await Promise.all(
    itemRows.map((item) => resolveStoredImage(supabaseAdmin, item.image)),
  );
  const address = addressSchema.safeParse(row.shipping_address);
  const payment = payments.data?.[0];
  return {
    id: row.id,
    number: row.number,
    status: row.status,
    paymentStatus: row.payment_status,
    paymentMethod: row.payment_method,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    shippingMethod: row.shipping_method,
    shippingAddress: address.success ? (address.data as OrderAddress) : null,
    subtotal: toNumber(row.subtotal),
    discount: toNumber(row.discount),
    shipping: toNumber(row.shipping),
    total: toNumber(row.total),
    couponCode: row.coupon_code,
    note: row.note,
    trackingCode: row.tracking_code,
    expiresAt: row.expires_at,
    paidAt: row.paid_at,
    createdAt: row.created_at,
    items: itemRows.map((item, index) => ({
      id: item.id,
      productId: item.product_id,
      sku: item.sku,
      name: item.name,
      image: images[index] ?? "",
      unitPrice: toNumber(item.unit_price),
      quantity: item.quantity,
      total: toNumber(item.total),
      personalizationId: item.personalization_id,
      personalizationText: item.personalization_text,
    })),
    payment: payment ? toPaymentView(payment) : null,
    payments: (payments.data ?? []).map(toPaymentView),
    refunds: (refunds.data ?? []).map((r) => ({
      amount: toNumber(r.amount),
      status: r.status,
      createdAt: r.created_at,
    })),
    events: (events.data ?? []).map((e) => ({
      status: e.status as OrderStatus | null,
      message: e.message,
      createdAt: e.created_at,
    })),
  };
}

/**
 * Mantém o pedido atualizado quando alguém o consulta: expira reservas vencidas.
 * O pagamento NÃO é consultado aqui: o pedido só passa a "pago" quando o
 * webhook do Mercado Pago confirma (regra de negócio da loja).
 */
export async function refreshOrder(row: OrderRow): Promise<OrderRow> {
  if (row.status !== "pending_payment") return row;
  let changed = false;

  if (
    row.expires_at &&
    new Date(row.expires_at).getTime() < Date.now() &&
    row.payment_status !== "in_process"
  ) {
    await supabaseAdmin.rpc("release_order", {
      _order_id: row.id,
      _status: "expired",
      _reason: "Reserva expirada sem confirmação de pagamento.",
    });
    changed = true;
  }

  return changed ? ((await fetchOrderRow(row.id)) ?? row) : row;
}

export async function getOrderView(orderId: string, access: OrderAccess) {
  const row = await refreshOrder(await authorizeOrder(orderId, access));
  return buildOrderView(row);
}

/**
 * Vincula à conta os pedidos de convidado feitos com o e-mail confirmado dela.
 * O gatilho do banco só vincula no momento da confirmação; pedidos feitos sem
 * login depois disso são vinculados aqui, quando o cliente abre a conta.
 */
async function claimGuestOrders(userId: string) {
  const { data } = await supabaseAdmin.auth.admin.getUserById(userId);
  const email = data.user?.email?.trim().toLowerCase();
  if (!email || !data.user?.email_confirmed_at) return;
  const { error } = await supabaseAdmin
    .from("orders")
    .update({ user_id: userId })
    .eq("customer_email", email)
    .is("user_id", null);
  if (error) console.error("[pedidos] vincular pedidos de convidado", error);
}

export async function listCustomerOrders(userId: string): Promise<OrderSummary[]> {
  await claimGuestOrders(userId);
  const { data, error } = await supabaseAdmin
    .from("orders")
    .select("id,number,status,total,created_at,public_token,order_items(quantity)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new OrderError(rpcMessage(error, "Não foi possível carregar seus pedidos."));
  return (data ?? []).map((o) => ({
    id: o.id,
    number: o.number,
    status: o.status,
    total: toNumber(o.total),
    createdAt: o.created_at,
    publicToken: o.public_token,
    itemCount: (o.order_items ?? []).reduce((sum, item) => sum + item.quantity, 0),
  }));
}

// -----------------------------------------------------------------------------
// Pagamentos
// -----------------------------------------------------------------------------

async function orderForPayment(row: OrderRow) {
  const { data: items } = await supabaseAdmin
    .from("order_items")
    .select("sku,name,quantity,unit_price")
    .eq("order_id", row.id);
  return {
    id: row.id,
    number: row.number,
    total: toNumber(row.total),
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerDocument: row.customer_document,
    items: (items ?? []).map((i) => ({
      sku: i.sku,
      name: i.name,
      quantity: i.quantity,
      unitPrice: toNumber(i.unit_price),
    })),
  };
}

function assertPayable(row: OrderRow) {
  if (row.status === "paid" || row.payment_status === "approved")
    throw new OrderError("Este pedido já está pago.");
  if (row.status === "expired")
    throw new OrderError(
      "O prazo para pagamento deste pedido terminou. Monte o carrinho novamente.",
    );
  if (row.status !== "pending_payment")
    throw new OrderError("Este pedido não aceita mais pagamento.");
  if (row.payment_status === "in_process")
    throw new OrderError("Já existe um pagamento em análise para este pedido.");
}

async function storePayment(orderId: string, method: PaymentMethod, payment: MpPayment) {
  const status = mapProviderStatus(payment.status);
  const tx = payment.point_of_interaction?.transaction_data;
  const money = paymentFinancials(payment);
  const { error } = await supabaseAdmin.from("payments").upsert(
    {
      order_id: orderId,
      provider: "mercadopago",
      provider_payment_id: payment.id,
      method,
      status,
      status_detail: payment.status_detail ?? "",
      amount: payment.transaction_amount,
      installments: payment.installments ?? 1,
      ...(tx?.qr_code ? { pix_qr_code: tx.qr_code } : {}),
      ...(tx?.qr_code_base64 ? { pix_qr_code_base64: tx.qr_code_base64 } : {}),
      ...(tx?.ticket_url ? { pix_ticket_url: tx.ticket_url } : {}),
      ...(payment.date_of_expiration ? { expires_at: payment.date_of_expiration } : {}),
      ...(payment.card?.last_four_digits ? { card_last_four: payment.card.last_four_digits } : {}),
      ...(payment.payment_method_id && method !== "pix"
        ? { card_brand: payment.payment_method_id }
        : {}),
      payment_type: payment.payment_type_id ?? "",
      refunded_amount: money.refundedAmount,
      ...(money.feeAmount !== null ? { fee_amount: money.feeAmount } : {}),
      ...(money.netAmount !== null ? { net_amount: money.netAmount } : {}),
      ...(money.approvedAt ? { approved_at: money.approvedAt } : {}),
      raw: JSON.parse(
        JSON.stringify({
          id: payment.id,
          status: payment.status,
          status_detail: payment.status_detail ?? null,
          payment_method_id: payment.payment_method_id ?? null,
          payment_type_id: payment.payment_type_id ?? null,
        }),
      ) as Json,
    },
    { onConflict: "provider,provider_payment_id" },
  );
  if (error) console.error("[pedidos] Falha ao registrar pagamento", error);
  return status;
}

/**
 * Aplica ao pedido o status de um pagamento já gravado.
 * `source = "webhook"`: notificação validada do Mercado Pago (única que confirma
 * pagamento, reembolso e estorno). `source = "api"`: resposta síncrona da
 * criação do pagamento; aprovado aqui só deixa o pedido "em análise" até o webhook.
 */
async function applyPaymentStatus(
  order: OrderRow,
  method: PaymentMethod,
  status: PaymentStatus,
  amount: number,
  source: "webhook" | "api",
  refundedAmount = 0,
) {
  if (status === "approved" && source === "api") {
    await supabaseAdmin
      .from("orders")
      .update({ payment_method: method, payment_status: "in_process" })
      .eq("id", order.id)
      .eq("status", "pending_payment");
    return;
  }
  if ((status === "refunded" || status === "charged_back") && source === "webhook") {
    const { error } = await supabaseAdmin.rpc("apply_payment_reversal", {
      _order_id: order.id,
      _kind: status,
      _refunded_total: refundedAmount || amount,
      _reason: "Confirmado pelo Mercado Pago.",
    });
    if (error) throw new OrderError(rpcMessage(error, "Não foi possível registrar o reembolso."));
    return;
  }
  if (status === "approved" && refundedAmount > 0 && source === "webhook") {
    // Reembolso parcial: o pagamento continua aprovado.
    await supabaseAdmin.rpc("apply_payment_reversal", {
      _order_id: order.id,
      _kind: "refunded",
      _refunded_total: refundedAmount,
      _reason: "Reembolso parcial confirmado pelo Mercado Pago.",
    });
  }
  if (status === "approved") {
    if (amount + 0.009 < toNumber(order.total)) {
      await supabaseAdmin.from("order_events").insert({
        order_id: order.id,
        message: `Pagamento aprovado com valor divergente (${amount.toFixed(2)} de ${toNumber(order.total).toFixed(2)}). Conferir antes de produzir.`,
        visible_to_customer: false,
      });
      return;
    }
    const { error } = await supabaseAdmin.rpc("mark_order_paid", {
      _order_id: order.id,
      _method: method,
    });
    if (error) throw new OrderError(rpcMessage(error, "Não foi possível confirmar o pagamento."));
    // Dois pagamentos aprovados (ex.: PIX pago duas vezes) precisam de reembolso manual.
    const { count } = await supabaseAdmin
      .from("payments")
      .select("id", { count: "exact", head: true })
      .eq("order_id", order.id)
      .eq("status", "approved");
    if ((count ?? 0) > 1) {
      const { count: alerts } = await supabaseAdmin
        .from("order_events")
        .select("id", { count: "exact", head: true })
        .eq("order_id", order.id)
        .like("message", "Pagamento em duplicidade%");
      if (!alerts) {
        await supabaseAdmin.from("order_events").insert({
          order_id: order.id,
          message:
            "Pagamento em duplicidade: há mais de um pagamento aprovado para este pedido. Reembolse o excedente no Mercado Pago.",
          visible_to_customer: false,
        });
      }
    }
    return;
  }
  if (order.status !== "pending_payment") return;
  const tracked: PaymentStatus[] = ["pending", "in_process", "rejected", "cancelled"];
  const next: Database["public"]["Tables"]["orders"]["Update"] = {
    payment_method: method,
    ...(tracked.includes(status) ? { payment_status: status } : {}),
  };
  await supabaseAdmin
    .from("orders")
    .update(next)
    .eq("id", order.id)
    .eq("status", "pending_payment");
}

/**
 * Processa uma notificação validada do Mercado Pago: reconsulta o pagamento na
 * API (nunca confia no corpo da notificação), grava a transação e aplica ao pedido.
 */
export async function syncProviderPayment(providerPaymentId: string) {
  const payment = await getPayment(providerPaymentId);
  const orderId = payment.external_reference;
  if (!orderId || !z.string().uuid().safeParse(orderId).success) return null;
  const order = await fetchOrderRow(orderId);
  if (!order) return null;
  const method = paymentMethodOf(payment);
  const { data: previous } = await supabaseAdmin
    .from("payments")
    .select("refunded_amount")
    .eq("provider", "mercadopago")
    .eq("provider_payment_id", payment.id)
    .maybeSingle();
  const refunded = paymentFinancials(payment).refundedAmount;
  const refundGrew = refunded > toNumber(previous?.refunded_amount) + 0.009;
  const status = await storePayment(order.id, method, payment);
  await applyPaymentStatus(
    order,
    method,
    status,
    payment.transaction_amount,
    "webhook",
    refundGrew || status === "refunded" ? refunded : 0,
  );
  if (refundGrew || status === "refunded") {
    await supabaseAdmin
      .from("payment_refunds")
      .update({ status: "approved" })
      .eq("order_id", order.id)
      .eq("status", "pending");
  }
  return order.id;
}

// -----------------------------------------------------------------------------
// Registro de notificações (auditoria e conciliação)
// -----------------------------------------------------------------------------

export async function recordNotification(input: {
  topic: string;
  action: string;
  resourceId: string;
  requestId: string;
  signatureValid: boolean;
}) {
  const { data, error } = await supabaseAdmin
    .from("payment_notifications")
    .insert({
      topic: input.topic.slice(0, 60),
      action: input.action.slice(0, 60),
      resource_id: input.resourceId.slice(0, 60),
      request_id: input.requestId.slice(0, 120),
      signature_valid: input.signatureValid,
      result: input.signatureValid ? "received" : "invalid_signature",
    })
    .select("id")
    .single();
  if (error) console.error("[webhook] Falha ao registrar notificação", error);
  return data?.id ?? null;
}

export async function finishNotification(
  id: number | null,
  result: string,
  orderId: string | null,
) {
  if (id === null) return;
  await supabaseAdmin
    .from("payment_notifications")
    .update({
      result: result.slice(0, 300),
      order_id: orderId,
      processed_at: new Date().toISOString(),
    })
    .eq("id", id);
}

// -----------------------------------------------------------------------------
// Reembolso solicitado pela loja (painel). O pedido só muda quando o webhook
// confirmar o reembolso no Mercado Pago.
// -----------------------------------------------------------------------------

export async function refundOrderPayment(input: {
  orderId: string;
  amount?: number | undefined;
  reason: string;
  adminUserId: string;
}) {
  const order = await fetchOrderRow(input.orderId);
  if (!order) throw new OrderError("Pedido não encontrado.");
  const { data: payment } = await supabaseAdmin
    .from("payments")
    .select("*")
    .eq("order_id", order.id)
    .eq("status", "approved")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!payment) throw new OrderError("Este pedido não tem pagamento aprovado para reembolsar.");
  const { data: pendingRefunds } = await supabaseAdmin
    .from("payment_refunds")
    .select("amount")
    .eq("payment_id", payment.id)
    .eq("status", "pending");
  const pending = (pendingRefunds ?? []).reduce((sum, r) => sum + toNumber(r.amount), 0);
  const available = Number(
    (toNumber(payment.amount) - toNumber(payment.refunded_amount) - pending).toFixed(2),
  );
  if (available <= 0) throw new OrderError("O valor deste pagamento já foi reembolsado.");
  const amount = input.amount === undefined ? available : Number(input.amount.toFixed(2));
  if (amount <= 0 || amount > available + 0.009) {
    throw new OrderError(
      `Valor máximo para reembolso: R$ ${available.toFixed(2).replace(".", ",")}.`,
    );
  }
  try {
    const refund = await createRefund(
      payment.provider_payment_id,
      amount + 0.009 >= available ? undefined : amount,
      `${payment.id}-refund-${crypto.randomUUID()}`,
    );
    await supabaseAdmin.from("payment_refunds").insert({
      payment_id: payment.id,
      order_id: order.id,
      provider_refund_id: refund.id,
      amount: refund.amount,
      status: "pending",
      reason: input.reason.slice(0, 300),
      created_by: input.adminUserId,
    });
    await supabaseAdmin.from("order_events").insert({
      order_id: order.id,
      message:
        `Reembolso de R$ ${refund.amount.toFixed(2).replace(".", ",")} solicitado ao Mercado Pago. ${input.reason}`.slice(
          0,
          1000,
        ),
      visible_to_customer: false,
      created_by: input.adminUserId,
    });
    return { amount: refund.amount, providerRefundId: refund.id };
  } catch (error) {
    if (error instanceof PaymentProviderError || error instanceof PaymentConfigError)
      throw new OrderError(error.message);
    throw error;
  }
}

export async function startPixPayment(orderId: string, access: OrderAccess) {
  const row = await authorizeOrder(orderId, access);
  assertPayable(row);

  const { data: pixRows } = await supabaseAdmin
    .from("payments")
    .select("*")
    .eq("order_id", row.id)
    .eq("method", "pix")
    .order("created_at", { ascending: false });
  const reusable = (pixRows ?? []).find(
    (p) =>
      p.status === "pending" &&
      p.pix_qr_code &&
      p.expires_at &&
      new Date(p.expires_at).getTime() > Date.now() + 2 * 60_000,
  );
  if (reusable) return toPaymentView(reusable);

  // O Mercado Pago exige no mínimo 30 minutos de validade para o PIX.
  const minimum = Date.now() + 31 * 60_000;
  const reservation = row.expires_at ? new Date(row.expires_at).getTime() : minimum;
  const expiresAt = new Date(Math.max(reservation, minimum));
  try {
    // Chave nova a cada tentativa: o Mercado Pago guarda a resposta (inclusive erros) por chave.
    const payment = await createPixPayment(
      await orderForPayment(row),
      expiresAt,
      `${row.id}-pix-${crypto.randomUUID()}`,
    );
    await storePayment(row.id, "pix", payment);
    await supabaseAdmin
      .from("orders")
      .update({
        payment_method: "pix",
        payment_status: "pending",
        expires_at: expiresAt.toISOString(),
      })
      .eq("id", row.id)
      .eq("status", "pending_payment");
    const { data: stored } = await supabaseAdmin
      .from("payments")
      .select("*")
      .eq("provider", "mercadopago")
      .eq("provider_payment_id", payment.id)
      .single();
    if (!stored?.pix_qr_code)
      throw new OrderError("O Mercado Pago não devolveu o QR Code. Tente novamente.");
    return toPaymentView(stored);
  } catch (error) {
    if (error instanceof PaymentProviderError || error instanceof PaymentConfigError)
      throw new OrderError(error.message);
    throw error;
  }
}

export async function payWithCard(orderId: string, access: OrderAccess, card: CardPaymentInput) {
  const row = await authorizeOrder(orderId, access);
  assertPayable(row);
  try {
    const payment = await createCardPayment(
      await orderForPayment(row),
      card,
      `${row.id}-card-${card.token}`.slice(0, 120),
    );
    const method = paymentMethodOf(payment);
    const status = await storePayment(row.id, method, payment);
    await applyPaymentStatus(row, method, status, payment.transaction_amount, "api");
    return {
      status,
      message:
        status === "approved"
          ? "Pagamento aprovado pelo emissor. Aguardando a confirmação do Mercado Pago…"
          : status === "in_process" || status === "pending"
            ? describeStatusDetail(payment.status_detail ?? "pending_contingency")
            : describeStatusDetail(payment.status_detail),
    };
  } catch (error) {
    if (error instanceof PaymentProviderError || error instanceof PaymentConfigError)
      throw new OrderError(error.message);
    throw error;
  }
}

export async function cancelPendingOrder(orderId: string, access: OrderAccess) {
  const row = await authorizeOrder(orderId, access);
  if (row.status !== "pending_payment")
    throw new OrderError("Somente pedidos aguardando pagamento podem ser cancelados.");
  if (row.payment_status === "in_process")
    throw new OrderError("Há um pagamento em análise. Aguarde o resultado.");
  const { error } = await supabaseAdmin.rpc("release_order", {
    _order_id: row.id,
    _status: "cancelled",
    _reason: "Pedido cancelado pelo cliente.",
  });
  if (error) throw new OrderError(rpcMessage(error, "Não foi possível cancelar o pedido."));
}

export async function expirePendingOrders() {
  const { data, error } = await supabaseAdmin.rpc("expire_pending_orders");
  if (error) throw error;
  return data ?? 0;
}
