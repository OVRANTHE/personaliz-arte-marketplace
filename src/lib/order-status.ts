// Rótulos e tipos de pedidos, seguros para o navegador.

export type OrderStatus =
  | "pending_payment"
  | "paid"
  | "in_production"
  | "ready_to_ship"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "expired"
  | "refunded";

export type PaymentStatus =
  | "pending"
  | "in_process"
  | "approved"
  | "rejected"
  | "cancelled"
  | "refunded"
  | "expired"
  | "charged_back";
export type PaymentMethod = "pix" | "credit_card" | "debit_card";
export type ShippingMethod = "delivery" | "pickup";

export const orderStatusLabel: Record<OrderStatus, string> = {
  pending_payment: "Aguardando pagamento",
  paid: "Pago",
  in_production: "Em produção",
  ready_to_ship: "Em separação",
  shipped: "Enviado",
  delivered: "Entregue",
  cancelled: "Cancelado",
  expired: "Expirado",
  refunded: "Reembolsado",
};

export const orderStatusTone: Record<
  OrderStatus,
  "warning" | "success" | "info" | "muted" | "danger"
> = {
  pending_payment: "warning",
  paid: "success",
  in_production: "info",
  ready_to_ship: "info",
  shipped: "info",
  delivered: "success",
  cancelled: "danger",
  expired: "muted",
  refunded: "muted",
};

export const paymentStatusLabel: Record<PaymentStatus, string> = {
  pending: "Pendente",
  in_process: "Em análise",
  approved: "Aprovado",
  rejected: "Recusado",
  cancelled: "Cancelado",
  refunded: "Reembolsado",
  expired: "Expirado",
  charged_back: "Estornado (chargeback)",
};

export const paymentMethodLabel: Record<PaymentMethod, string> = {
  pix: "PIX",
  credit_card: "Cartão de crédito",
  debit_card: "Cartão de débito",
};

export type OrderAddress = {
  zipcode: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
};

export type OrderItemView = {
  id: number;
  productId: number | null;
  sku: string;
  name: string;
  image: string;
  unitPrice: number;
  quantity: number;
  total: number;
  personalizationId: string | null;
  personalizationText: string;
};

export type PixView = {
  qrCode: string;
  qrCodeBase64: string;
  ticketUrl: string | null;
  expiresAt: string | null;
};

export type PaymentView = {
  id: string;
  providerPaymentId: string;
  method: PaymentMethod;
  status: PaymentStatus;
  statusDetail: string;
  amount: number;
  installments: number;
  cardBrand: string | null;
  cardLastFour: string | null;
  pix: PixView | null;
  createdAt: string;
  approvedAt: string | null;
  refundedAmount: number;
};

export type OrderEventView = { status: OrderStatus | null; message: string; createdAt: string };

export type OrderView = {
  id: string;
  number: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingMethod: ShippingMethod;
  shippingAddress: OrderAddress | null;
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  couponCode: string | null;
  note: string;
  trackingCode: string;
  expiresAt: string | null;
  paidAt: string | null;
  createdAt: string;
  items: OrderItemView[];
  /** Pagamento mais recente (usado na tela de pagamento). */
  payment: PaymentView | null;
  /** Todas as transações do pedido, da mais recente para a mais antiga. */
  payments: PaymentView[];
  refunds: { amount: number; status: string; createdAt: string }[];
  events: OrderEventView[];
};

export type OrderSummary = {
  id: string;
  number: string;
  status: OrderStatus;
  total: number;
  createdAt: string;
  itemCount: number;
  publicToken: string;
};

export const formatDateTime = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(iso));

/**
 * Linha do tempo exibida ao cliente e no painel (especificação de e-commerce):
 * Recebido → Pago → Em produção → Separação → Enviado → Entregue (ou Cancelado).
 */
export const orderTimelineSteps: { status: OrderStatus; label: string }[] = [
  { status: "pending_payment", label: "Recebido" },
  { status: "paid", label: "Pago" },
  { status: "in_production", label: "Em produção" },
  { status: "ready_to_ship", label: "Separação" },
  { status: "shipped", label: "Enviado" },
  { status: "delivered", label: "Entregue" },
];

/** Pedidos que contam como venda (pagos e em andamento). */
export const soldStatuses: OrderStatus[] = [
  "paid",
  "in_production",
  "ready_to_ship",
  "shipped",
  "delivered",
];

/** Pedidos em andamento (ainda não entregues nem encerrados). */
export const openStatuses: OrderStatus[] = [
  "pending_payment",
  "paid",
  "in_production",
  "ready_to_ship",
  "shipped",
];
