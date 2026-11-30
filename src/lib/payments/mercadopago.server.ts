import { z } from "zod";
import type { PaymentMethod, PaymentStatus } from "@/lib/order-status";

// Cliente da API de Pagamentos do Mercado Pago (Checkout Transparente).
// Usa somente fetch e Web Crypto para rodar em Workers/Node sem SDK.
// Documentação: https://www.mercadopago.com.br/developers/pt/reference/payments/_payments/post

const API_URL = "https://api.mercadopago.com";

export class PaymentConfigError extends Error {}

/** Erro devolvido pelo Mercado Pago, já com mensagem segura para o cliente. */
export class PaymentProviderError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details: unknown,
  ) {
    super(message);
  }
}

function accessToken() {
  const token = process.env["MERCADOPAGO_ACCESS_TOKEN"];
  if (!token)
    throw new PaymentConfigError(
      "Pagamentos online não configurados (MERCADOPAGO_ACCESS_TOKEN ausente).",
    );
  return token;
}

export function paymentsConfigured() {
  return Boolean(process.env["MERCADOPAGO_ACCESS_TOKEN"]);
}

const mpPaymentSchema = z
  .object({
    id: z.union([z.number(), z.string()]).transform((v) => String(v)),
    status: z.string(),
    status_detail: z.string().nullable().optional(),
    transaction_amount: z.number(),
    external_reference: z.string().nullable().optional(),
    payment_method_id: z.string().nullable().optional(),
    payment_type_id: z.string().nullable().optional(),
    installments: z.number().nullable().optional(),
    date_of_expiration: z.string().nullable().optional(),
    date_approved: z.string().nullable().optional(),
    transaction_amount_refunded: z.number().nullable().optional(),
    fee_details: z
      .array(z.object({ amount: z.number().nullable().optional() }).passthrough())
      .nullable()
      .optional(),
    transaction_details: z
      .object({ net_received_amount: z.number().nullable().optional() })
      .partial()
      .nullable()
      .optional(),
    point_of_interaction: z
      .object({
        transaction_data: z
          .object({
            qr_code: z.string().nullable().optional(),
            qr_code_base64: z.string().nullable().optional(),
            ticket_url: z.string().nullable().optional(),
          })
          .partial()
          .nullable()
          .optional(),
      })
      .partial()
      .nullable()
      .optional(),
    card: z
      .object({ last_four_digits: z.string().nullable().optional() })
      .partial()
      .nullable()
      .optional(),
  })
  .passthrough();

export type MpPayment = z.infer<typeof mpPaymentSchema>;

async function mpRequest(
  path: string,
  init: { method: "GET" | "POST"; body?: unknown; idempotencyKey?: string | undefined },
) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken()}`,
    Accept: "application/json",
  };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  if (init.idempotencyKey) headers["X-Idempotency-Key"] = init.idempotencyKey;

  const response = await fetch(`${API_URL}${path}`, {
    method: init.method,
    headers,
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    console.error(
      "[Mercado Pago] Falha na requisição",
      init.method,
      path,
      response.status,
      JSON.stringify(payload),
    );
    throw new PaymentProviderError(providerErrorMessage(payload), response.status, payload);
  }
  return payload;
}

function providerErrorMessage(payload: unknown) {
  const parsed = z
    .object({
      message: z.string().optional(),
      cause: z.array(z.object({ code: z.union([z.string(), z.number()]).optional() })).optional(),
    })
    .safeParse(payload);
  const code = String(parsed.success ? (parsed.data.cause?.[0]?.code ?? "") : "");
  const known: Record<string, string> = {
    "2034": "Usuário de teste inválido para este pagamento.",
    "2067": "CPF inválido.",
    "3034": "Dados do cartão inválidos.",
    "4020": "Endereço de notificação inválido.",
    "4037": "Valor do pagamento inválido.",
    "13253": "Conta Mercado Pago sem chave PIX habilitada.",
  };
  return (
    known[code] ?? "Não foi possível processar o pagamento agora. Tente novamente em instantes."
  );
}

export function mapProviderStatus(status: string): PaymentStatus {
  switch (status) {
    case "approved":
      return "approved";
    case "authorized":
    case "in_process":
    case "in_mediation":
      return "in_process";
    case "rejected":
      return "rejected";
    case "cancelled":
      return "cancelled";
    case "refunded":
      return "refunded";
    case "charged_back":
      return "charged_back";
    default:
      return "pending";
  }
}

const cardRejections: Record<string, string> = {
  cc_rejected_bad_filled_card_number: "Confira o número do cartão.",
  cc_rejected_bad_filled_date: "Confira a data de validade.",
  cc_rejected_bad_filled_other: "Confira os dados do cartão.",
  cc_rejected_bad_filled_security_code: "Confira o código de segurança (CVV).",
  cc_rejected_blacklist: "Não foi possível processar este cartão. Use outro meio de pagamento.",
  cc_rejected_call_for_authorize:
    "Autorize o pagamento com o banco emissor do cartão e tente novamente.",
  cc_rejected_card_disabled: "Cartão inativo. Ligue para o emissor para ativá-lo.",
  cc_rejected_duplicated_payment:
    "Você já fez um pagamento com este valor. Se precisar pagar de novo, use outro cartão.",
  cc_rejected_high_risk: "Pagamento recusado por segurança. Tente o PIX ou outro cartão.",
  cc_rejected_insufficient_amount: "Limite insuficiente no cartão.",
  cc_rejected_invalid_installments: "O cartão não aceita esse número de parcelas.",
  cc_rejected_max_attempts: "Limite de tentativas atingido. Use outro cartão ou o PIX.",
  cc_rejected_other_reason: "O emissor recusou o pagamento. Use outro cartão ou o PIX.",
  pending_contingency:
    "Estamos processando o pagamento. Você será avisado do resultado em instantes.",
  pending_review_manual:
    "Pagamento em análise. Você será avisado do resultado em até 2 dias úteis.",
};

export function describeStatusDetail(detail: string | null | undefined) {
  return (
    (detail && cardRejections[detail]) ||
    "O pagamento não foi aprovado. Tente novamente ou use outro meio."
  );
}

/** Data no formato exigido pelo Mercado Pago (fuso de Brasília, sem horário de verão). */
export function toMercadoPagoDate(date: Date) {
  const shifted = new Date(date.getTime() - 3 * 60 * 60 * 1000);
  return shifted.toISOString().replace("Z", "-03:00");
}

function splitName(name: string) {
  const parts = name.trim().split(/\s+/);
  return {
    first_name: parts[0] ?? name,
    last_name: parts.slice(1).join(" ") || (parts[0] ?? name),
  };
}

function notificationUrl() {
  const base = (process.env["PUBLIC_SITE_URL"] ?? "").replace(/\/+$/, "");
  // O Mercado Pago só aceita URLs públicas HTTPS.
  return base.startsWith("https://") ? `${base}/api/webhooks/mercadopago` : undefined;
}

type OrderForPayment = {
  id: string;
  number: string;
  total: number;
  customerName: string;
  customerEmail: string;
  customerDocument: string;
  items: { sku: string; name: string; quantity: number; unitPrice: number }[];
};

function baseBody(order: OrderForPayment) {
  const url = notificationUrl();
  return {
    transaction_amount: Number(order.total.toFixed(2)),
    description: `Pedido ${order.number} · PersonalizArte`,
    external_reference: order.id,
    ...(url ? { notification_url: url } : {}),
    additional_info: {
      items: order.items.slice(0, 50).map((item) => ({
        id: item.sku,
        title: item.name.slice(0, 120),
        quantity: item.quantity,
        unit_price: Number(item.unitPrice.toFixed(2)),
      })),
    },
  };
}

export async function createPixPayment(
  order: OrderForPayment,
  expiresAt: Date,
  idempotencyKey: string,
) {
  const body = {
    ...baseBody(order),
    payment_method_id: "pix",
    date_of_expiration: toMercadoPagoDate(expiresAt),
    payer: {
      email: order.customerEmail,
      ...splitName(order.customerName),
      ...(order.customerDocument
        ? { identification: { type: "CPF", number: order.customerDocument } }
        : {}),
    },
  };
  const payload = await mpRequest("/v1/payments", { method: "POST", body, idempotencyKey });
  return mpPaymentSchema.parse(payload);
}

export type CardPaymentInput = {
  token: string;
  installments: number;
  paymentMethodId: string;
  issuerId?: string | undefined;
  payerEmail: string;
  identificationType?: string | undefined;
  identificationNumber?: string | undefined;
};

export async function createCardPayment(
  order: OrderForPayment,
  card: CardPaymentInput,
  idempotencyKey: string,
) {
  const identificationNumber = card.identificationNumber || order.customerDocument;
  const body = {
    ...baseBody(order),
    token: card.token,
    installments: card.installments,
    payment_method_id: card.paymentMethodId,
    ...(card.issuerId
      ? {
          issuer_id: Number.isFinite(Number(card.issuerId)) ? Number(card.issuerId) : card.issuerId,
        }
      : {}),
    statement_descriptor: "PERSONALIZARTE",
    payer: {
      email: card.payerEmail || order.customerEmail,
      ...splitName(order.customerName),
      ...(identificationNumber
        ? {
            identification: {
              type: card.identificationType || "CPF",
              number: identificationNumber,
            },
          }
        : {}),
    },
  };
  const payload = await mpRequest("/v1/payments", { method: "POST", body, idempotencyKey });
  return mpPaymentSchema.parse(payload);
}

export async function getPayment(paymentId: string) {
  if (!/^\d{1,30}$/.test(paymentId))
    throw new PaymentProviderError("Pagamento inválido.", 400, null);
  const payload = await mpRequest(`/v1/payments/${paymentId}`, { method: "GET" });
  return mpPaymentSchema.parse(payload);
}

// -----------------------------------------------------------------------------
// Webhook: validação da assinatura x-signature
// https://www.mercadopago.com.br/developers/pt/docs/your-integrations/notifications/webhooks
// -----------------------------------------------------------------------------

function timingSafeEqualHex(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmacSha256Hex(secret: string, message: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function webhookManifest(dataId: string | null, requestId: string | null, ts: string) {
  const id = dataId && /^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId;
  return `${id ? `id:${id};` : ""}${requestId ? `request-id:${requestId};` : ""}ts:${ts};`;
}

/**
 * Valida a assinatura do webhook. `maxAgeSeconds` limita reenvios antigos
 * (o Mercado Pago reenvia notificações; 0 desativa o limite).
 */
export async function verifyWebhookSignature(
  params: { signature: string | null; requestId: string | null; dataId: string | null },
  secret: string,
  maxAgeSeconds = 0,
) {
  if (!params.signature) return false;
  const parts = Object.fromEntries(
    params.signature.split(",").map((part) => {
      const [key, ...rest] = part.split("=");
      return [key?.trim() ?? "", rest.join("=").trim()];
    }),
  );
  const ts = parts["ts"];
  const v1 = parts["v1"];
  if (!ts || !v1) return false;
  if (maxAgeSeconds > 0) {
    const tsSeconds = Number(ts) > 1e12 ? Number(ts) / 1000 : Number(ts);
    if (!Number.isFinite(tsSeconds) || Math.abs(Date.now() / 1000 - tsSeconds) > maxAgeSeconds)
      return false;
  }
  const expected = await hmacSha256Hex(
    secret,
    webhookManifest(params.dataId, params.requestId, ts),
  );
  return timingSafeEqualHex(expected, v1.toLowerCase());
}

// -----------------------------------------------------------------------------
// Dados financeiros, método e reembolsos
// -----------------------------------------------------------------------------

/** Método do pagamento a partir do tipo informado pelo Mercado Pago. */
export function paymentMethodOf(payment: MpPayment): PaymentMethod {
  if (payment.payment_method_id === "pix" || payment.payment_type_id === "bank_transfer")
    return "pix";
  if (payment.payment_type_id === "debit_card") return "debit_card";
  return "credit_card";
}

/** Tarifa, valor líquido, valor reembolsado e data de aprovação (conciliação). */
export function paymentFinancials(payment: MpPayment) {
  const fees = (payment.fee_details ?? []).reduce((sum, fee) => sum + (fee.amount ?? 0), 0);
  const net = payment.transaction_details?.net_received_amount;
  return {
    feeAmount: payment.fee_details ? Number(fees.toFixed(2)) : null,
    netAmount: typeof net === "number" ? Number(net.toFixed(2)) : null,
    refundedAmount: Number((payment.transaction_amount_refunded ?? 0).toFixed(2)),
    approvedAt: payment.date_approved ?? null,
  };
}

const mpRefundSchema = z
  .object({
    id: z.union([z.number(), z.string()]).transform((v) => String(v)),
    amount: z.number(),
    status: z.string().nullable().optional(),
  })
  .passthrough();

/**
 * Reembolso total (sem `amount`) ou parcial pela API do Mercado Pago.
 * O pedido só muda quando o webhook confirmar o reembolso.
 * https://www.mercadopago.com.br/developers/pt/reference/chargebacks/_payments_id_refunds/post
 */
export async function createRefund(
  paymentId: string,
  amount: number | undefined,
  idempotencyKey: string,
) {
  if (!/^\d{1,30}$/.test(paymentId))
    throw new PaymentProviderError("Pagamento inválido.", 400, null);
  const payload = await mpRequest(`/v1/payments/${paymentId}/refunds`, {
    method: "POST",
    body: amount === undefined ? {} : { amount: Number(amount.toFixed(2)) },
    idempotencyKey,
  });
  return mpRefundSchema.parse(payload);
}
