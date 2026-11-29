import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { resolveStoredImage, signStoragePaths, browserStorageUrl } from "./catalog.server";
import { AdminError, dbFail, type Db } from "./admin.server";
import {
  PAGE_SIZE,
  type AdminAttachment,
  type AdminCoupon,
  type AdminCustomerDetail,
  type AdminCustomerRow,
  type AdminOrderDetail,
  type AdminOrderRow,
  type AdminPersonalization,
  type CouponInput,
  type CustomerAddress,
  type SalesReport,
  type StockMovementRow,
  type StoreSettings,
} from "./admin-schema";
import { openStatuses, soldStatuses, type OrderAddress, type OrderStatus } from "./order-status";

// Pedidos, clientes, cupons, configurações, estoque e relatórios do painel.
// Usa o cliente com o token do administrador: a RLS (has_role) vale em tudo e
// as mudanças de status passam por admin_update_order_status.

type OrderRow = Database["public"]["Tables"]["orders"]["Row"];
const num = (v: number | string | null | undefined) =>
  v === null || v === undefined ? 0 : Number(v);
const missingFn = (code?: string) => code === "PGRST202" || code === "42883";

/** Remove caracteres que quebram o filtro "or" do PostgREST. */
const safeTerm = (value: string) =>
  value
    .replace(/[%,()*\\:"']/g, " ")
    .trim()
    .slice(0, 100);

const addressSchema = z.object({
  zipcode: z.string(),
  street: z.string(),
  number: z.string(),
  complement: z.string().default(""),
  neighborhood: z.string(),
  city: z.string(),
  state: z.string(),
});

function localDayStart(date: string) {
  // Meia-noite em São Paulo (UTC-3, sem horário de verão desde 2019).
  return new Date(`${date}T00:00:00-03:00`).toISOString();
}
function localDayEnd(date: string) {
  return new Date(new Date(`${date}T00:00:00-03:00`).getTime() + 86_400_000).toISOString();
}

function toOrderRow(
  o: Pick<
    OrderRow,
    | "id"
    | "number"
    | "customer_name"
    | "customer_email"
    | "status"
    | "payment_status"
    | "payment_method"
    | "shipping_method"
    | "total"
    | "created_at"
  > & { order_items?: { quantity: number; personalization_id: string | null }[] | null },
): AdminOrderRow {
  const items = o.order_items ?? [];
  return {
    id: o.id,
    number: o.number,
    customerName: o.customer_name,
    customerEmail: o.customer_email,
    status: o.status,
    paymentStatus: o.payment_status,
    paymentMethod: o.payment_method,
    shippingMethod: o.shipping_method,
    total: num(o.total),
    itemCount: items.reduce((s, i) => s + i.quantity, 0),
    hasAttachments: items.some((i) => i.personalization_id),
    createdAt: o.created_at,
  };
}

const ORDER_LIST_COLUMNS =
  "id,number,customer_name,customer_email,status,payment_status,payment_method,shipping_method,total,created_at,order_items(quantity,personalization_id)";

// -----------------------------------------------------------------------------
// Pedidos
// -----------------------------------------------------------------------------

export async function listOrders(
  db: Db,
  input: {
    status?: OrderStatus | undefined;
    search?: string | undefined;
    from?: string | undefined;
    to?: string | undefined;
    page: number;
  },
) {
  let query = db
    .from("orders")
    .select(ORDER_LIST_COLUMNS, { count: "exact" })
    .order("created_at", { ascending: false });
  if (input.status) query = query.eq("status", input.status);
  if (input.from) query = query.gte("created_at", localDayStart(input.from));
  if (input.to) query = query.lt("created_at", localDayEnd(input.to));
  const term = input.search ? safeTerm(input.search) : "";
  if (term)
    query = query.or(
      `number.ilike.%${term}%,customer_name.ilike.%${term}%,customer_email.ilike.%${term}%,customer_phone.ilike.%${term}%`,
    );
  const offset = (input.page - 1) * PAGE_SIZE;
  const { data, error, count } = await query.range(offset, offset + PAGE_SIZE - 1);
  if (error) dbFail(error, "Não foi possível carregar os pedidos.");

  const { data: counts } = await db.from("orders").select("status").in("status", openStatuses);
  const pending: Partial<Record<OrderStatus, number>> = {};
  for (const r of counts ?? []) pending[r.status] = (pending[r.status] ?? 0) + 1;

  return {
    rows: (data ?? []).map(toOrderRow),
    total: count ?? 0,
    pageSize: PAGE_SIZE,
    open: pending,
  };
}

function attachmentName(path: string) {
  const base = path.split("/").pop() ?? path;
  return base.replace(/^\d+-/, "");
}

async function loadPersonalizations(
  db: Db,
  ids: string[],
): Promise<Map<string, AdminPersonalization>> {
  const result = new Map<string, AdminPersonalization>();
  if (!ids.length) return result;
  const { data, error } = await db
    .from("personalizations")
    .select(
      "id,product_name,image,instructions,point_x,point_y,audio_path,reference_paths,created_at",
    )
    .in("id", ids);
  if (error) {
    console.error("[admin] personalizações", error);
    return result;
  }
  const rows = data ?? [];
  const refPaths = rows.flatMap((r) => r.reference_paths);
  const audioPaths = rows.map((r) => r.audio_path).filter((p): p is string => !!p);
  const [refs, audios] = await Promise.all([
    signStoragePaths(db, "personalization-references", refPaths),
    signStoragePaths(db, "personalization-audio", audioPaths),
  ]);
  for (const row of rows) {
    const files: AdminAttachment[] = [];
    for (const path of row.reference_paths) {
      const name = attachmentName(path);
      const download = await db.storage
        .from("personalization-references")
        .createSignedUrl(path, 3600, { download: name });
      files.push({
        kind: /\.pdf$/i.test(path) ? "pdf" : "image",
        name,
        url: refs.get(path) ?? "",
        downloadUrl: download.data
          ? browserStorageUrl(download.data.signedUrl)
          : (refs.get(path) ?? ""),
        uploadedAt: row.created_at,
      });
    }
    if (row.audio_path) {
      const name = `audio-${row.id.slice(0, 8)}`;
      const download = await db.storage
        .from("personalization-audio")
        .createSignedUrl(row.audio_path, 3600, { download: name });
      files.push({
        kind: "audio",
        name: "Áudio do cliente",
        url: audios.get(row.audio_path) ?? "",
        downloadUrl: download.data
          ? browserStorageUrl(download.data.signedUrl)
          : (audios.get(row.audio_path) ?? ""),
        uploadedAt: row.created_at,
      });
    }
    result.set(row.id, {
      id: row.id,
      productName: row.product_name,
      image: await resolveStoredImage(db, row.image),
      instructions: row.instructions,
      point:
        row.point_x !== null && row.point_y !== null
          ? { x: Number(row.point_x), y: Number(row.point_y) }
          : null,
      createdAt: row.created_at,
      files,
    });
  }
  return result;
}

export async function getOrder(db: Db, id: string): Promise<AdminOrderDetail> {
  const { data: o, error } = await db.from("orders").select("*").eq("id", id).maybeSingle();
  if (error) dbFail(error, "Não foi possível abrir o pedido.");
  if (!o) throw new AdminError("Pedido não encontrado.");
  const [items, payments, events, refunds] = await Promise.all([
    db.from("order_items").select("*").eq("order_id", id).order("id"),
    db.from("payments").select("*").eq("order_id", id).order("created_at", { ascending: false }),
    db
      .from("order_events")
      .select("status,message,visible_to_customer,created_at")
      .eq("order_id", id)
      .order("created_at"),
    db.from("payment_refunds").select("*").eq("order_id", id).order("created_at"),
  ]);
  const itemRows = items.data ?? [];
  const [images, personalizations] = await Promise.all([
    Promise.all(itemRows.map((i) => resolveStoredImage(db, i.image))),
    loadPersonalizations(
      db,
      itemRows.map((i) => i.personalization_id).filter((v): v is string => !!v),
    ),
  ]);
  const address = addressSchema.safeParse(o.shipping_address);
  return {
    id: o.id,
    number: o.number,
    publicToken: o.public_token,
    status: o.status,
    paymentStatus: o.payment_status,
    paymentMethod: o.payment_method,
    customerId: o.customer_id,
    customerName: o.customer_name,
    customerEmail: o.customer_email,
    customerPhone: o.customer_phone,
    customerDocument: o.customer_document,
    shippingMethod: o.shipping_method,
    shippingAddress: address.success ? (address.data as OrderAddress) : null,
    subtotal: num(o.subtotal),
    discount: num(o.discount),
    shipping: num(o.shipping),
    total: num(o.total),
    couponCode: o.coupon_code,
    note: o.note,
    adminNote: o.admin_note,
    trackingCode: o.tracking_code,
    expiresAt: o.expires_at,
    paidAt: o.paid_at,
    shippedAt: o.shipped_at,
    deliveredAt: o.delivered_at,
    cancelledAt: o.cancelled_at,
    createdAt: o.created_at,
    items: itemRows.map((i, index) => ({
      id: i.id,
      productId: i.product_id,
      sku: i.sku,
      name: i.name,
      image: images[index] ?? "",
      unitPrice: num(i.unit_price),
      quantity: i.quantity,
      total: num(i.total),
      personalizationId: i.personalization_id,
      personalizationText: i.personalization_text,
      personalization: i.personalization_id
        ? (personalizations.get(i.personalization_id) ?? null)
        : null,
    })),
    payments: (payments.data ?? []).map((p) => ({
      method: p.method,
      status: p.status,
      statusDetail: p.status_detail,
      amount: num(p.amount),
      installments: p.installments,
      cardBrand: p.card_brand,
      cardLastFour: p.card_last_four,
      pix: null,
      createdAt: p.created_at,
      id: p.id,
      providerPaymentId: p.provider_payment_id,
      approvedAt: p.approved_at,
      refundedAmount: num(p.refunded_amount),
      feeAmount: p.fee_amount === null ? null : num(p.fee_amount),
      netAmount: p.net_amount === null ? null : num(p.net_amount),
      paymentType: p.payment_type,
    })),
    refunds: (refunds.data ?? []).map((r) => ({
      id: r.id,
      amount: num(r.amount),
      status: r.status,
      reason: r.reason,
      createdAt: r.created_at,
    })),
    events: (events.data ?? []).map((e) => ({
      status: e.status,
      message: e.message,
      visibleToCustomer: e.visible_to_customer,
      createdAt: e.created_at,
    })),
  };
}

export async function changeOrderStatus(
  db: Db,
  input: {
    orderId: string;
    status: OrderStatus;
    message: string;
    trackingCode?: string | undefined;
  },
) {
  const { error } = await db.rpc("admin_update_order_status", {
    _order_id: input.orderId,
    _status: input.status,
    _message: input.message,
    ...(input.trackingCode ? { _tracking_code: input.trackingCode } : {}),
  });
  if (error) dbFail(error, "Não foi possível alterar o status do pedido.");
  return { ok: true };
}

export async function saveOrderNotes(
  db: Db,
  input: { orderId: string; adminNote: string; trackingCode: string },
) {
  // Somente campos operacionais; valores e estoque nunca são alterados aqui.
  const { error } = await db
    .from("orders")
    .update({ admin_note: input.adminNote, tracking_code: input.trackingCode })
    .eq("id", input.orderId);
  if (error) dbFail(error, "Não foi possível salvar as anotações.");
  return { ok: true };
}

// -----------------------------------------------------------------------------
// Clientes
// -----------------------------------------------------------------------------

async function orderStats(db: Db, customerIds: string[]) {
  const stats = new Map<string, { orders: number; spent: number; last: string | null }>();
  if (!customerIds.length) return stats;
  const { data } = await db
    .from("orders")
    .select("customer_id,total,status,created_at")
    .in("customer_id", customerIds);
  const sold = new Set<OrderStatus>(soldStatuses);
  for (const o of data ?? []) {
    if (!o.customer_id) continue;
    const s = stats.get(o.customer_id) ?? { orders: 0, spent: 0, last: null };
    s.orders += 1;
    if (sold.has(o.status)) s.spent += num(o.total);
    if (!s.last || o.created_at > s.last) s.last = o.created_at;
    stats.set(o.customer_id, s);
  }
  return stats;
}

export async function listCustomers(db: Db, input: { search?: string | undefined; page: number }) {
  let query = db
    .from("customers")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false });
  const term = input.search ? safeTerm(input.search) : "";
  if (term)
    query = query.or(
      `name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%,document.ilike.%${term}%`,
    );
  const offset = (input.page - 1) * PAGE_SIZE;
  const { data, error, count } = await query.range(offset, offset + PAGE_SIZE - 1);
  if (error) dbFail(error, "Não foi possível carregar os clientes.");
  const rows = data ?? [];
  const stats = await orderStats(
    db,
    rows.map((r) => r.id),
  );
  return {
    rows: rows.map((c): AdminCustomerRow => ({
      id: c.id,
      name: c.name,
      email: c.email,
      phone: c.phone,
      hasAccount: !!c.user_id,
      orders: stats.get(c.id)?.orders ?? 0,
      spent: stats.get(c.id)?.spent ?? 0,
      lastOrderAt: stats.get(c.id)?.last ?? null,
      createdAt: c.created_at,
    })),
    total: count ?? 0,
    pageSize: PAGE_SIZE,
  };
}

export function toAddress(
  a: Database["public"]["Tables"]["customer_addresses"]["Row"],
): CustomerAddress {
  return {
    id: a.id,
    label: a.label,
    recipient: a.recipient,
    zipcode: a.zipcode,
    street: a.street,
    number: a.number,
    complement: a.complement,
    neighborhood: a.neighborhood,
    city: a.city,
    state: a.state,
    isDefault: a.is_default,
  };
}

export async function getCustomer(db: Db, id: string): Promise<AdminCustomerDetail> {
  const { data: c, error } = await db.from("customers").select("*").eq("id", id).maybeSingle();
  if (error) dbFail(error, "Não foi possível abrir o cliente.");
  if (!c) throw new AdminError("Cliente não encontrado.");
  const [addresses, orders, stats] = await Promise.all([
    db
      .from("customer_addresses")
      .select("*")
      .eq("customer_id", id)
      .order("is_default", { ascending: false })
      .order("created_at"),
    db
      .from("orders")
      .select(ORDER_LIST_COLUMNS)
      .eq("customer_id", id)
      .order("created_at", { ascending: false })
      .limit(50),
    orderStats(db, [id]),
  ]);
  const s = stats.get(id);
  return {
    id: c.id,
    name: c.name,
    email: c.email,
    phone: c.phone,
    hasAccount: !!c.user_id,
    document: c.document,
    marketingOptIn: c.marketing_opt_in,
    createdAt: c.created_at,
    orders: s?.orders ?? 0,
    spent: s?.spent ?? 0,
    lastOrderAt: s?.last ?? null,
    addresses: (addresses.data ?? []).map(toAddress),
    recentOrders: (orders.data ?? []).map(toOrderRow),
  };
}

// -----------------------------------------------------------------------------
// Cupons
// -----------------------------------------------------------------------------

export async function listCoupons(db: Db): Promise<AdminCoupon[]> {
  const { data, error } = await db
    .from("coupons")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) dbFail(error, "Não foi possível carregar os cupons.");
  return (data ?? []).map((c) => ({
    id: c.id,
    code: c.code,
    description: c.description,
    type: c.type,
    value: num(c.value),
    minSubtotal: num(c.min_subtotal),
    maxDiscount: c.max_discount === null ? null : num(c.max_discount),
    usageLimit: c.usage_limit,
    perCustomerLimit: c.per_customer_limit,
    startsAt: c.starts_at,
    endsAt: c.ends_at,
    active: c.active,
    usageCount: c.usage_count,
    createdAt: c.created_at,
  }));
}

export async function saveCoupon(db: Db, c: CouponInput) {
  const row = {
    code: c.code,
    description: c.description,
    type: c.type,
    value: c.type === "free_shipping" ? 0 : c.value,
    min_subtotal: c.minSubtotal,
    max_discount: c.type === "percent" ? c.maxDiscount : null,
    usage_limit: c.usageLimit,
    per_customer_limit: c.perCustomerLimit,
    starts_at: c.startsAt,
    ends_at: c.endsAt,
    active: c.active,
  };
  const result = c.id
    ? await db.from("coupons").update(row).eq("id", c.id).select("id").single()
    : await db.from("coupons").insert(row).select("id").single();
  if (result.error) {
    if (result.error.code === "23505") throw new AdminError("Já existe um cupom com este código.");
    if (result.error.code === "23514")
      throw new AdminError("Confira o tipo, o valor e as datas do cupom.");
    dbFail(result.error, "Não foi possível salvar o cupom.");
  }
  return { id: result.data.id };
}

export async function setCouponActive(db: Db, id: number, active: boolean) {
  const { error } = await db.from("coupons").update({ active }).eq("id", id);
  if (error) dbFail(error, "Não foi possível alterar o cupom.");
  return { ok: true };
}

export async function deleteCoupon(db: Db, id: number) {
  const { data } = await db.from("coupons").select("usage_count").eq("id", id).maybeSingle();
  if (data && data.usage_count > 0)
    throw new AdminError("Este cupom já foi usado em pedidos. Desative-o em vez de excluir.");
  const { error } = await db.from("coupons").delete().eq("id", id);
  if (error) dbFail(error, "Não foi possível excluir o cupom.");
  return { ok: true };
}

// -----------------------------------------------------------------------------
// Configurações
// -----------------------------------------------------------------------------

export async function getSettings(db: Db): Promise<StoreSettings> {
  const { data, error } = await db.from("store_settings").select("*").eq("id", 1).maybeSingle();
  if (error) dbFail(error, "Não foi possível carregar as configurações.");
  if (!data)
    throw new AdminError("Configurações da loja não encontradas. Aplique a migração 0004.");
  return {
    shippingFlatRate: num(data.shipping_flat_rate),
    freeShippingMin: data.free_shipping_min === null ? null : num(data.free_shipping_min),
    pickupEnabled: data.pickup_enabled,
    pickupInstructions: data.pickup_instructions,
    reservationMinutes: data.reservation_minutes,
    maxInstallments: data.max_installments,
    productionDays: data.production_days,
    updatedAt: data.updated_at,
  };
}

export async function saveSettings(db: Db, s: Omit<StoreSettings, "updatedAt">) {
  const { data, error } = await db
    .from("store_settings")
    .update({
      shipping_flat_rate: s.shippingFlatRate,
      free_shipping_min: s.freeShippingMin,
      pickup_enabled: s.pickupEnabled,
      pickup_instructions: s.pickupInstructions,
      reservation_minutes: s.reservationMinutes,
      max_installments: s.maxInstallments,
      production_days: s.productionDays,
    })
    .eq("id", 1)
    .select("id");
  if (error) dbFail(error, "Não foi possível salvar as configurações.");
  if (!data?.length) throw new AdminError("Sem permissão para alterar as configurações.");
  return { ok: true };
}

// -----------------------------------------------------------------------------
// Estoque
// -----------------------------------------------------------------------------

export async function listMovements(
  db: Db,
  input: { productId?: number | undefined; type?: string | undefined; page: number },
) {
  let query = db
    .from("stock_movements")
    .select(
      "id,product_id,type,quantity,balance_after,reason,created_at,products(name),orders(number)",
      { count: "exact" },
    )
    .order("created_at", { ascending: false });
  if (input.productId) query = query.eq("product_id", input.productId);
  if (input.type)
    query = query.eq("type", input.type as Database["public"]["Enums"]["stock_movement_type"]);
  const offset = (input.page - 1) * PAGE_SIZE;
  const { data, error, count } = await query.range(offset, offset + PAGE_SIZE - 1);
  if (error) dbFail(error, "Não foi possível carregar as movimentações.");
  return {
    rows: (data ?? []).map((m): StockMovementRow => ({
      id: m.id,
      productId: m.product_id,
      productName: m.products?.name ?? `Produto ${m.product_id}`,
      type: m.type,
      quantity: m.quantity,
      balanceAfter: m.balance_after,
      reason: m.reason,
      orderNumber: m.orders?.number ?? null,
      createdAt: m.created_at,
    })),
    total: count ?? 0,
    pageSize: PAGE_SIZE,
  };
}

// -----------------------------------------------------------------------------
// Relatórios
// -----------------------------------------------------------------------------

const n = z.coerce.number();
const reportResult = z.object({
  from: z.string(),
  to: z.string(),
  totals: z.object({
    orders: n,
    sales: n,
    revenue: n,
    subtotal: n,
    discount: n,
    shipping: n,
    average_ticket: n,
    items: n,
    cancelled: n,
    refunded: n,
    new_customers: n,
  }),
  by_day: z.array(z.object({ day: z.string(), revenue: n, sales: n, orders: n })),
  by_status: z.array(z.object({ status: z.string(), count: n, total: n })),
  by_payment: z.array(z.object({ method: z.string(), count: n, revenue: n })),
  by_shipping: z.array(z.object({ method: z.string(), count: n, shipping: n })),
  top_products: z.array(
    z.object({
      product_id: z.number().nullable(),
      name: z.string(),
      sku: z.string().nullable(),
      quantity: n,
      revenue: n,
    }),
  ),
  by_category: z.array(z.object({ category: z.string(), quantity: n, revenue: n })),
  coupons: z.array(z.object({ code: z.string(), uses: n, discount: n, revenue: n })),
});

export async function salesReport(db: Db, from: string, to: string): Promise<SalesReport> {
  const { data, error } = await db.rpc("admin_sales_report", { _from: from, _to: to });
  if (error) {
    if (missingFn(error.code))
      throw new AdminError(
        "Os relatórios precisam da migração database/migrations/0006_admin_complete.sql.",
      );
    dbFail(error, "Não foi possível gerar o relatório.");
  }
  const r = reportResult.parse(data);
  const t = r.totals;
  return {
    from: r.from,
    to: r.to,
    totals: {
      orders: t.orders,
      sales: t.sales,
      revenue: t.revenue,
      subtotal: t.subtotal,
      discount: t.discount,
      shipping: t.shipping,
      averageTicket: t.average_ticket,
      items: t.items,
      cancelled: t.cancelled,
      refunded: t.refunded,
      newCustomers: t.new_customers,
    },
    byDay: r.by_day.map((d) => ({ ...d, day: d.day.slice(0, 10) })),
    byStatus: r.by_status.map((s) => ({
      status: s.status as OrderStatus,
      count: s.count,
      total: s.total,
    })),
    byPayment: r.by_payment,
    byShipping: r.by_shipping,
    topProducts: r.top_products.map((p) => ({
      productId: p.product_id,
      name: p.name,
      sku: p.sku ?? "",
      quantity: p.quantity,
      revenue: p.revenue,
    })),
    byCategory: r.by_category,
    coupons: r.coupons,
  };
}

/** Pedidos do período para exportação (CSV), limitado a 5000 linhas. */
export async function exportOrders(db: Db, from: string, to: string) {
  const { data, error } = await db
    .from("orders")
    .select(
      "number,created_at,paid_at,status,payment_status,payment_method,shipping_method,customer_name,customer_email,customer_phone,subtotal,discount,shipping,total,coupon_code,tracking_code",
    )
    .gte("created_at", localDayStart(from))
    .lt("created_at", localDayEnd(to))
    .order("created_at")
    .limit(5000);
  if (error) dbFail(error, "Não foi possível exportar os pedidos.");
  return (data ?? []).map((o) => ({
    ...o,
    subtotal: num(o.subtotal),
    discount: num(o.discount),
    shipping: num(o.shipping),
    total: num(o.total),
  }));
}
