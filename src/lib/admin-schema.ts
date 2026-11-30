import { z } from "zod";
import type {
  OrderAddress,
  OrderItemView,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PaymentView,
  ShippingMethod,
} from "./order-status";

// Tipos e validações do painel administrativo, seguros para o navegador.
// O servidor valida tudo de novo com estes mesmos schemas.

export const MAX_PRODUCT_IMAGES = 9; // 1 principal + 8 da galeria (limite do banco)

export const specificationSchema = z.object({
  label: z.string().trim().min(1, "Informe o nome da especificação").max(60),
  value: z.string().trim().min(1, "Informe o valor da especificação").max(200),
});
export type Specification = z.infer<typeof specificationSchema>;

const price = z
  .number({ invalid_type_error: "Informe um valor válido" })
  .positive("O valor deve ser maior que zero")
  .max(99999999);

export const adminProductSchema = z
  .object({
    id: z.number().int().positive().optional(),
    name: z.string().trim().min(1, "Informe o nome").max(100, "Nome com no máximo 100 caracteres"),
    slug: z.string().trim().max(120).optional(),
    sku: z.string().trim().max(80, "SKU com no máximo 80 caracteres"),
    description: z
      .string()
      .trim()
      .min(1, "Informe a descrição")
      .max(5000, "Descrição com no máximo 5000 caracteres"),
    specifications: z.array(specificationSchema).max(30, "No máximo 30 especificações"),
    categoryId: z
      .number({ invalid_type_error: "Escolha a categoria" })
      .int()
      .positive("Escolha a categoria"),
    price: price.nullable(),
    compareAtPrice: price.nullable(),
    costPrice: z.number().min(0).max(99999999).nullable(),
    dimensions: z.string().trim().max(100),
    capacity: z.string().trim().max(100),
    weightGrams: z.number().int().min(0).max(1000000).nullable(),
    imageNote: z.string().trim().max(200),
    published: z.boolean(),
    featured: z.boolean(),
    allowsPersonalization: z.boolean(),
    trackStock: z.boolean(),
    lowStockThreshold: z.number().int().min(0).max(100000),
    initialStock: z.number().int().min(0).max(1000000).optional(),
  })
  .superRefine((p, ctx) => {
    if (p.compareAtPrice === null) return;
    if (p.price === null) {
      ctx.addIssue({
        code: "custom",
        path: ["compareAtPrice"],
        message: "Defina o preço de venda para usar promoção.",
      });
    } else if (p.compareAtPrice <= p.price) {
      ctx.addIssue({
        code: "custom",
        path: ["compareAtPrice"],
        message: "O preço original precisa ser maior que o preço promocional.",
      });
    }
  });
export type AdminProductInput = z.infer<typeof adminProductSchema>;

export const adminCategorySchema = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().trim().min(1, "Informe o nome").max(80, "Nome com no máximo 80 caracteres"),
  slug: z.string().trim().max(80),
  description: z.string().trim().max(500, "Descrição com no máximo 500 caracteres"),
  active: z.boolean(),
  removeImage: z.boolean().optional(),
});
export type AdminCategoryInput = z.infer<typeof adminCategorySchema>;

export const adminStockTypes = ["entrada", "saida", "ajuste", "devolucao"] as const;
export type AdminStockType = (typeof adminStockTypes)[number];
export type StockMovementType = AdminStockType | "reserva" | "liberacao";

export const stockAdjustSchema = z.object({
  productId: z.number().int().positive(),
  type: z.enum(adminStockTypes),
  quantity: z.number().int().min(0).max(1000000),
  reason: z.string().trim().min(3, "Informe o motivo da movimentação").max(300),
});

export const stockTypeLabel: Record<StockMovementType, string> = {
  entrada: "Entrada",
  saida: "Saída",
  ajuste: "Ajuste de saldo",
  devolucao: "Devolução",
  reserva: "Reserva de pedido",
  liberacao: "Liberação de reserva",
};

export const idSchema = z.object({ id: z.number().int().positive() });

export const productImagesSchema = z.object({
  productId: z.number().int().positive(),
  paths: z.array(z.string().min(1).max(300)).max(MAX_PRODUCT_IMAGES),
});

export const reorderSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(500),
});

export const deleteCategorySchema = z.object({
  id: z.number().int().positive(),
  moveTo: z.number().int().positive().optional(),
});

export const toggleSchema = z.object({ id: z.number().int().positive(), value: z.boolean() });

export const dashboardSchema = z.object({
  days: z.union([z.literal(7), z.literal(30), z.literal(90)]),
});

// -----------------------------------------------------------------------------
// Visões entregues ao navegador
// -----------------------------------------------------------------------------

export type AdminImage = { path: string; url: string };

export type AdminProduct = {
  id: number;
  sku: string;
  slug: string;
  name: string;
  description: string;
  categoryId: number | null;
  category: string;
  price: number | null;
  compareAtPrice: number | null;
  costPrice: number | null;
  dimensions: string;
  capacity: string;
  weightGrams: number | null;
  imageNote: string;
  specifications: Specification[];
  published: boolean;
  featured: boolean;
  allowsPersonalization: boolean;
  trackStock: boolean;
  stock: number;
  lowStockThreshold: number;
  images: AdminImage[];
  /** Foto antiga gravada como URL (anterior ao Storage). Some quando uma foto nova vira a principal. */
  legacyImage: string;
  createdAt: string;
  updatedAt: string;
};

export type StockMovementView = {
  id: number;
  type: StockMovementType;
  quantity: number;
  balanceAfter: number;
  reason: string;
  orderNumber: string | null;
  createdAt: string;
};

export type AdminCategory = {
  id: number;
  name: string;
  slug: string;
  description: string;
  image: string;
  imagePath: string;
  position: number;
  active: boolean;
  productCount: number;
};

export type DashboardData = {
  periodDays: number;
  generatedAt: string;
  totals: {
    salesCount: number;
    salesRevenue: number;
    periodRevenue: number;
    periodSales: number;
    monthRevenue: number;
    monthSales: number;
    averageTicket: number;
    ordersToday: number;
    revenueToday: number;
    pendingPayment: number;
    toFulfill: number;
    customers: number;
    productsActive: number;
    lowStockCount: number;
  };
  series: { day: string; revenue: number; sales: number; orders: number }[];
  statusBreakdown: Partial<Record<OrderStatus, number>>;
  topProducts: {
    productId: number | null;
    name: string;
    sku: string;
    quantity: number;
    revenue: number;
  }[];
  lowStock: {
    id: number;
    name: string;
    sku: string | null;
    stock: number;
    lowStockThreshold: number;
    published: boolean;
  }[];
  recentCustomers: {
    id: string;
    name: string;
    email: string;
    createdAt: string;
    orders: number;
    spent: number;
  }[];
  recentOrders: {
    id: string;
    number: string;
    customerName: string;
    status: OrderStatus;
    total: number;
    createdAt: string;
  }[];
};

// -----------------------------------------------------------------------------
// Utilidades de formulário
// -----------------------------------------------------------------------------

/** Converte "1.234,56", "45,90" ou "45.90" em número. Vazio → null. */
export function parseMoneyInput(value: string): number | null {
  const raw = value.replace(/[R$\s]/g, "");
  if (!raw) return null;
  const normalized = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) throw new Error(`Valor inválido: ${value}`);
  return Math.round(parsed * 100) / 100;
}

/** Inteiro opcional a partir de um campo de texto. Vazio → null. */
export function parseIntInput(value: string): number | null {
  const raw = value.trim();
  if (!raw) return null;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed)) throw new Error(`Número inteiro inválido: ${value}`);
  return parsed;
}

export const moneyInput = (value: number | null | undefined) =>
  value === null || value === undefined ? "" : value.toFixed(2).replace(".", ",");

/** Percentual de desconto de uma promoção (compare_at_price > price). */
export function discountPercent(price: number | null, compareAt: number | null) {
  if (price === null || compareAt === null || compareAt <= price) return 0;
  return Math.round((1 - price / compareAt) * 100);
}

export function stockState(
  p: Pick<AdminProduct, "trackStock" | "stock" | "lowStockThreshold">,
): "untracked" | "out" | "low" | "ok" {
  if (!p.trackStock) return "untracked";
  if (p.stock <= 0) return "out";
  if (p.stock <= p.lowStockThreshold) return "low";
  return "ok";
}

/** Move um item da lista uma posição para cima (-1) ou para baixo (+1). */
export function moveItem<T>(list: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return list;
  const copy = [...list];
  const [item] = copy.splice(index, 1);
  if (item === undefined) return list;
  copy.splice(target, 0, item);
  return copy;
}

// -----------------------------------------------------------------------------
// Pedidos
// -----------------------------------------------------------------------------

/**
 * Transições que o administrador pode fazer (espelha admin_update_order_status).
 * "Pago" e "Reembolsado" não aparecem: chegam somente pelo webhook do Mercado Pago.
 */
export const orderTransitions: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ["cancelled"],
  paid: ["in_production", "ready_to_ship", "shipped", "delivered"],
  in_production: ["ready_to_ship", "shipped", "delivered"],
  ready_to_ship: ["shipped", "delivered"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
  expired: [],
  refunded: [],
};

const orderStatusEnum = z.enum([
  "pending_payment",
  "paid",
  "in_production",
  "ready_to_ship",
  "shipped",
  "delivered",
  "cancelled",
  "expired",
  "refunded",
]);

export const orderListSchema = z.object({
  status: orderStatusEnum.optional(),
  search: z.string().trim().max(100).optional(),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  page: z.number().int().min(1).max(10000).default(1),
});
export type OrderListInput = z.input<typeof orderListSchema>;

export const orderStatusChangeSchema = z.object({
  orderId: z.string().uuid(),
  status: orderStatusEnum,
  message: z.string().trim().max(1000),
  trackingCode: z.string().trim().max(60).optional(),
});

export const orderNotesSchema = z.object({
  orderId: z.string().uuid(),
  adminNote: z.string().trim().max(2000),
  trackingCode: z.string().trim().max(60),
});

export const uuidSchema = z.object({ id: z.string().uuid() });

export type AdminOrderRow = {
  id: string;
  number: string;
  customerName: string;
  customerEmail: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod | null;
  shippingMethod: ShippingMethod;
  total: number;
  itemCount: number;
  hasAttachments: boolean;
  createdAt: string;
};

export type AdminAttachment = {
  kind: "image" | "pdf" | "audio";
  name: string;
  url: string;
  downloadUrl: string;
  uploadedAt: string;
};

export type AdminPersonalization = {
  id: string;
  productName: string;
  image: string;
  instructions: string;
  point: { x: number; y: number } | null;
  createdAt: string;
  files: AdminAttachment[];
};

export type AdminOrderDetail = {
  id: string;
  number: string;
  publicToken: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod | null;
  customerId: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerDocument: string;
  shippingMethod: ShippingMethod;
  shippingAddress: OrderAddress | null;
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  couponCode: string | null;
  note: string;
  adminNote: string;
  trackingCode: string;
  expiresAt: string | null;
  paidAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  items: (OrderItemView & { personalization: AdminPersonalization | null })[];
  payments: (PaymentView & {
    feeAmount: number | null;
    netAmount: number | null;
    paymentType: string;
  })[];
  refunds: { id: number; amount: number; status: string; reason: string; createdAt: string }[];
  events: {
    status: OrderStatus | null;
    message: string;
    visibleToCustomer: boolean;
    createdAt: string;
  }[];
};

// -----------------------------------------------------------------------------
// Clientes
// -----------------------------------------------------------------------------

export const customerListSchema = z.object({
  search: z.string().trim().max(100).optional(),
  page: z.number().int().min(1).max(10000).default(1),
});

export type AdminCustomerRow = {
  id: string;
  name: string;
  email: string;
  phone: string;
  hasAccount: boolean;
  orders: number;
  spent: number;
  lastOrderAt: string | null;
  createdAt: string;
};

export type CustomerAddress = {
  id: string;
  label: string;
  recipient: string;
  zipcode: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  isDefault: boolean;
};

export type AdminCustomerDetail = AdminCustomerRow & {
  document: string;
  marketingOptIn: boolean;
  addresses: CustomerAddress[];
  recentOrders: AdminOrderRow[];
};

// -----------------------------------------------------------------------------
// Cupons
// -----------------------------------------------------------------------------

export const couponSchema = z
  .object({
    id: z.number().int().positive().optional(),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{3,30}$/, "Use de 3 a 30 letras, números, hífen ou sublinhado"),
    description: z.string().trim().max(200),
    type: z.enum(["percent", "fixed", "free_shipping"]),
    value: z.number().min(0).max(99999999),
    minSubtotal: z.number().min(0).max(99999999),
    maxDiscount: z.number().positive().max(99999999).nullable(),
    usageLimit: z.number().int().positive().max(1000000).nullable(),
    perCustomerLimit: z.number().int().positive().max(1000).nullable(),
    startsAt: z.string().datetime({ offset: true }).nullable(),
    endsAt: z.string().datetime({ offset: true }).nullable(),
    active: z.boolean(),
  })
  .superRefine((c, ctx) => {
    if (c.type === "percent" && (c.value <= 0 || c.value > 100))
      ctx.addIssue({ code: "custom", path: ["value"], message: "Percentual entre 0,01 e 100." });
    if (c.type === "fixed" && c.value <= 0)
      ctx.addIssue({ code: "custom", path: ["value"], message: "Informe o valor do desconto." });
    if (c.startsAt && c.endsAt && new Date(c.endsAt) <= new Date(c.startsAt))
      ctx.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: "O fim precisa ser depois do início.",
      });
  });
export type CouponInput = z.infer<typeof couponSchema>;
export type AdminCoupon = CouponInput & { id: number; usageCount: number; createdAt: string };

export const couponTypeLabel = {
  percent: "Percentual",
  fixed: "Valor fixo",
  free_shipping: "Frete grátis",
} as const;

// -----------------------------------------------------------------------------
// Configurações da loja
// -----------------------------------------------------------------------------

export const settingsSchema = z.object({
  shippingFlatRate: z.number().min(0).max(99999),
  freeShippingMin: z.number().positive().max(9999999).nullable(),
  pickupEnabled: z.boolean(),
  pickupInstructions: z.string().trim().max(300),
  reservationMinutes: z
    .number()
    .int()
    .min(15, "Mínimo de 15 minutos")
    .max(1440, "Máximo de 24 horas"),
  maxInstallments: z.number().int().min(1).max(12),
  productionDays: z.number().int().min(0).max(90),
});
export type StoreSettings = z.infer<typeof settingsSchema> & { updatedAt: string };

// -----------------------------------------------------------------------------
// Estoque e relatórios
// -----------------------------------------------------------------------------

export const movementListSchema = z.object({
  productId: z.number().int().positive().optional(),
  type: z.enum(["entrada", "saida", "ajuste", "devolucao", "reserva", "liberacao"]).optional(),
  page: z.number().int().min(1).max(10000).default(1),
});

export type StockMovementRow = StockMovementView & { productId: number; productName: string };

export const reportSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export type SalesReport = {
  from: string;
  to: string;
  totals: {
    orders: number;
    sales: number;
    revenue: number;
    subtotal: number;
    discount: number;
    shipping: number;
    averageTicket: number;
    items: number;
    cancelled: number;
    refunded: number;
    newCustomers: number;
  };
  byDay: { day: string; revenue: number; sales: number; orders: number }[];
  byStatus: { status: OrderStatus; count: number; total: number }[];
  byPayment: { method: string; count: number; revenue: number }[];
  byShipping: { method: string; count: number; shipping: number }[];
  topProducts: {
    productId: number | null;
    name: string;
    sku: string;
    quantity: number;
    revenue: number;
  }[];
  byCategory: { category: string; quantity: number; revenue: number }[];
  coupons: { code: string; uses: number; discount: number; revenue: number }[];
};

export const PAGE_SIZE = 25;

/** Data local (America/Sao_Paulo) no formato AAAA-MM-DD. */
export function localDate(offsetDays = 0) {
  const now = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
}

export const refundSchema = z.object({
  orderId: z.string().uuid(),
  /** Vazio: reembolso do saldo restante do pagamento. */
  amount: z.number().positive().max(99999999).optional(),
  reason: z.string().trim().min(3, "Informe o motivo do reembolso").max(300),
});
