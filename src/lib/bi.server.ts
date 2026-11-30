import { AdminError, type Db } from "./admin.server";
import { buildReport, comparisonPeriod, slimReport } from "./bi/report";
import { windowOf, type RawData, type RawOrder } from "./bi/metrics";
import type {
  BiConfig,
  BiFilters,
  BiReport,
  ChangeLogEntry,
  Criticality,
  DashboardDefinition,
  Frequency,
  KpiDefinition,
  KpiType,
  KpiUnit,
  KpiUpdate,
  Ticket,
  TicketInput,
} from "./bi/types";

// Serviço do BI. Usa o cliente Supabase com o token do ADMINISTRADOR: a RLS
// (has_role) protege leituras e escritas; o histórico de alterações é gravado
// por gatilho no banco (quem, quando, valor antigo e novo).

const PAGE = 1000;
const MAX_ROWS = 200_000;
const DAY = 86_400_000;

type DbError = { code?: string; message?: string } | null;

function check(error: DbError, what: string): void {
  if (!error) return;
  if (error.code === "42P01" || error.code === "PGRST205" || /does not exist|schema cache/i.test(error.message ?? "")) {
    throw new AdminError(
      "As tabelas do BI ainda não existem. Aplique database/migrations/0009_bi.sql no SQL Editor do Supabase.",
    );
  }
  console.error("[bi]", what, error);
  throw new AdminError(`Não foi possível carregar ${what}.`);
}

/** Lê todas as páginas de uma consulta (o PostgREST devolve no máximo 1000). */
async function readAll<T>(
  what: string,
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: DbError }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    check(error, what);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

// -----------------------------------------------------------------------------
// Configuração (governança)
// -----------------------------------------------------------------------------

const num = (v: unknown) => (v == null ? null : Number(v));

export async function loadConfig(db: Db): Promise<BiConfig> {
  const [dashboards, kpis, settings] = await Promise.all([
    db.from("kpi_dashboards").select("*").order("position"),
    db.from("kpi_definitions").select("*").order("dashboard_key").order("position"),
    db.from("bi_settings").select("*").eq("id", 1).maybeSingle(),
  ]);
  check(dashboards.error, "os painéis");
  check(kpis.error, "os KPIs");
  check(settings.error, "as regras do Health Score");
  if (!dashboards.data?.length || !kpis.data?.length || !settings.data) {
    throw new AdminError(
      "A governança de KPIs está vazia. Aplique database/migrations/0009_bi.sql no SQL Editor do Supabase.",
    );
  }
  const s = settings.data;
  return {
    dashboards: dashboards.data.map(
      (d): DashboardDefinition => ({
        key: d.key,
        name: d.name,
        description: d.description,
        weight: Number(d.weight),
        position: d.position,
        active: d.active,
        updatedAt: d.updated_at,
      }),
    ),
    kpis: kpis.data.map(
      (k): KpiDefinition => ({
        key: k.key,
        dashboardKey: k.dashboard_key,
        name: k.name,
        description: k.description,
        unit: k.unit as KpiUnit,
        kpiType: k.kpi_type as KpiType,
        target: num(k.target),
        greenLimit: num(k.green_limit),
        yellowLimit: num(k.yellow_limit),
        redLimit: num(k.red_limit),
        rangeMin: num(k.range_min),
        rangeMax: num(k.range_max),
        weight: Number(k.weight),
        criticality: k.criticality as Criticality,
        frequency: k.frequency as Frequency,
        scalesWithPeriod: k.scales_with_period,
        paramValue: num(k.param_value),
        paramLabel: k.param_label,
        position: k.position,
        active: k.active,
        updatedAt: k.updated_at,
      }),
    ),
    settings: {
      healthGreenMin: Number(s.health_green_min),
      healthYellowMin: Number(s.health_yellow_min),
      pointsGreen: Number(s.points_green),
      pointsYellow: Number(s.points_yellow),
      pointsRed: Number(s.points_red),
      updatedAt: s.updated_at,
    },
  };
}

export async function updateKpi(db: Db, input: KpiUpdate) {
  const { data, error } = await db
    .from("kpi_definitions")
    .update({
      target: input.target,
      green_limit: input.greenLimit,
      yellow_limit: input.yellowLimit,
      red_limit: input.redLimit,
      range_min: input.rangeMin,
      range_max: input.rangeMax,
      weight: input.weight,
      criticality: input.criticality,
      kpi_type: input.kpiType,
      frequency: input.frequency,
      scales_with_period: input.scalesWithPeriod,
      param_value: input.paramValue,
      active: input.active,
    })
    .eq("key", input.key)
    .select("key");
  check(error, "o KPI");
  if (!data?.length) throw new AdminError("KPI não encontrado ou sem permissão para alterar.");
}

export async function updateDashboardWeights(
  db: Db,
  weights: { key: string; weight: number; active: boolean }[],
) {
  for (const w of weights) {
    const { error } = await db
      .from("kpi_dashboards")
      .update({ weight: w.weight, active: w.active })
      .eq("key", w.key);
    check(error, "os pesos dos painéis");
  }
}

export async function updateSettings(
  db: Db,
  s: { healthGreenMin: number; healthYellowMin: number; pointsGreen: number; pointsYellow: number; pointsRed: number },
) {
  const { error } = await db
    .from("bi_settings")
    .update({
      health_green_min: s.healthGreenMin,
      health_yellow_min: s.healthYellowMin,
      points_green: s.pointsGreen,
      points_yellow: s.pointsYellow,
      points_red: s.pointsRed,
    })
    .eq("id", 1);
  check(error, "as regras do Health Score");
}

const FIELD_LABELS: Record<string, string> = {
  target: "Meta",
  green_limit: "Limite verde",
  yellow_limit: "Limite amarelo",
  red_limit: "Limite vermelho",
  range_min: "Faixa mínima",
  range_max: "Faixa máxima",
  weight: "Peso",
  criticality: "Criticidade",
  kpi_type: "Tipo do KPI",
  frequency: "Frequência",
  scales_with_period: "Meta mensal proporcional",
  param_value: "Parâmetro",
  active: "Ativo",
  health_green_min: "Health Score: mínimo verde",
  health_yellow_min: "Health Score: mínimo amarelo",
  points_green: "Pontos (verde)",
  points_yellow: "Pontos (amarelo)",
  points_red: "Pontos (vermelho)",
  name: "Nome",
  description: "Descrição",
  position: "Posição",
};

export async function loadChangeLog(db: Db, page: number, entityKey?: string) {
  const size = 30;
  let query = db
    .from("kpi_change_log")
    .select("*", { count: "exact" })
    .order("changed_at", { ascending: false })
    .range((page - 1) * size, page * size - 1);
  if (entityKey) query = query.eq("entity_key", entityKey);
  const [{ data, error, count }, config] = await Promise.all([query, loadConfig(db)]);
  check(error, "o histórico");
  const names = new Map<string, string>([
    ...config.kpis.map((k) => [k.key, k.name] as const),
    ...config.dashboards.map((d) => [d.key, `Painel ${d.name}`] as const),
    ["1", "Health Score"],
  ]);
  const entries: ChangeLogEntry[] = (data ?? []).map((r) => ({
    id: r.id,
    entity: r.entity,
    entityKey: r.entity_key,
    entityName: names.get(r.entity_key) ?? r.entity_key,
    field: r.field,
    fieldLabel: FIELD_LABELS[r.field] ?? r.field,
    oldValue: r.old_value,
    newValue: r.new_value,
    changedByEmail: r.changed_by_email || "—",
    changedAt: r.changed_at,
  }));
  return { entries, total: count ?? entries.length, pageSize: size };
}

// -----------------------------------------------------------------------------
// Dados reais para o relatório
// -----------------------------------------------------------------------------

async function loadRaw(db: Db, filters: BiFilters, config: BiConfig, now: number): Promise<RawData> {
  const period = comparisonPeriod(filters.from, filters.to, filters.compare);
  const current = windowOf(period.from, period.to, now);
  const previous = windowOf(period.previousFrom, period.previousTo, now);
  const maxParam = Math.max(90, ...config.kpis.map((k) => k.paramValue ?? 0));
  const earliest = Math.min(previous.start, current.end - maxParam * DAY, previous.end - maxParam * DAY) - 30 * DAY;
  const earliestIso = new Date(earliest).toISOString();
  const stockFrom = new Date(Math.min(previous.end, current.end) - DAY).toISOString();
  const eventsFrom = new Date(Math.min(previous.start, current.start)).toISOString();
  const eventsTo = new Date(Math.max(previous.end, current.end)).toISOString();

  const [orders, payments, events, items, products, categories, movements, analytics, tickets, settings] =
    await Promise.all([
      readAll("os pedidos", (a, b) =>
        db
          .from("orders")
          .select(
            "id,number,status,payment_method,customer_id,customer_email,customer_name,total,created_at,paid_at,cancelled_at,shipped_at,delivered_at",
          )
          .order("created_at")
          .range(a, b),
      ),
      readAll("os pagamentos", (a, b) =>
        db.from("payments").select("order_id,fee_amount,refunded_amount,status").order("created_at").range(a, b),
      ),
      readAll("o histórico dos pedidos", (a, b) =>
        db
          .from("order_events")
          .select("order_id,status,created_at")
          .in("status", ["ready_to_ship", "shipped", "delivered"])
          .order("created_at")
          .range(a, b),
      ),
      readAll("os itens vendidos", (a, b) =>
        db
          .from("order_items")
          .select("order_id,product_id,name,quantity,total")
          .gte("created_at", earliestIso)
          .order("id")
          .range(a, b),
      ),
      readAll("os produtos", (a, b) =>
        db
          .from("products")
          .select("id,name,category,category_id,price,cost_price,stock,low_stock_threshold,track_stock,published")
          .order("id")
          .range(a, b),
      ),
      db.from("categories").select("id,name").order("position"),
      readAll("as movimentações de estoque", (a, b) =>
        db
          .from("stock_movements")
          .select("product_id,quantity,balance_after,created_at")
          .gt("created_at", stockFrom)
          .order("id")
          .range(a, b),
      ),
      readAll("os eventos do funil", (a, b) =>
        db
          .from("analytics_events")
          .select("session_id,event,created_at")
          .gte("created_at", eventsFrom)
          .lte("created_at", eventsTo)
          .order("id")
          .range(a, b),
      ),
      readAll("os atendimentos", (a, b) =>
        db
          .from("support_tickets")
          .select("id,number,subject,channel,status,customer_name,opened_at,first_response_at,resolved_at,rating")
          .gte("opened_at", eventsFrom)
          .order("opened_at")
          .range(a, b),
      ),
      db.from("store_settings").select("production_days").limit(1).maybeSingle(),
    ]);
  check(categories.error, "as categorias");

  const money = new Map<string, { fees: number; refunded: number }>();
  for (const p of payments) {
    const m = money.get(p.order_id) ?? { fees: 0, refunded: 0 };
    if (p.status === "approved" || p.status === "refunded" || p.status === "charged_back") {
      m.fees += Number(p.fee_amount ?? 0);
    }
    m.refunded += Number(p.refunded_amount ?? 0);
    if (p.status === "charged_back" && !Number(p.refunded_amount)) m.refunded = Number.POSITIVE_INFINITY;
    money.set(p.order_id, m);
  }
  const completion = new Map<string, string>();
  for (const e of events) if (!completion.has(e.order_id)) completion.set(e.order_id, e.created_at);

  const rawOrders: RawOrder[] = orders.map((o) => {
    const m = money.get(o.id);
    const total = Number(o.total);
    const fallbackDone = [o.shipped_at, o.delivered_at].filter(Boolean).sort()[0] ?? null;
    return {
      id: o.id,
      number: o.number,
      status: o.status,
      paymentMethod: o.payment_method,
      customerId: o.customer_id,
      customerEmail: o.customer_email,
      customerName: o.customer_name,
      total,
      createdAt: o.created_at,
      paidAt: o.paid_at,
      cancelledAt: o.cancelled_at,
      refunded: m ? Math.min(m.refunded, total) : 0,
      fees: m?.fees ?? 0,
      completedAt: completion.get(o.id) ?? fallbackDone,
    };
  });

  return {
    orders: rawOrders,
    items: items.map((i) => ({
      orderId: i.order_id,
      productId: i.product_id,
      name: i.name,
      quantity: i.quantity,
      total: Number(i.total),
    })),
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      categoryId: p.category_id,
      category: p.category,
      price: num(p.price),
      costPrice: num(p.cost_price),
      stock: p.stock,
      lowStockThreshold: p.low_stock_threshold,
      trackStock: p.track_stock,
      published: p.published,
    })),
    movements: movements.map((m) => ({
      productId: m.product_id,
      quantity: m.quantity,
      balanceAfter: m.balance_after,
      createdAt: m.created_at,
    })),
    events: analytics.map((e) => ({ sessionId: e.session_id, event: e.event, createdAt: e.created_at })),
    tickets: tickets.map((t) => ({
      id: t.id,
      number: t.number,
      subject: t.subject,
      channel: t.channel,
      status: t.status,
      customerName: t.customer_name,
      openedAt: t.opened_at,
      firstResponseAt: t.first_response_at,
      resolvedAt: t.resolved_at,
      rating: t.rating,
    })),
    productionDays: settings.data?.production_days ?? 5,
    categories: (categories.data ?? []).map((c) => ({ id: c.id, name: c.name })),
  };
}

export async function loadReport(db: Db, filters: BiFilters): Promise<BiReport> {
  const now = Date.now();
  const config = await loadConfig(db);
  const raw = await loadRaw(db, filters, config, now);
  const report = buildReport(config, raw, filters, now);
  if (!filters.dashboard) return slimReport(report);
  return {
    ...report,
    dashboards: report.dashboards.map((d) => (d.key === filters.dashboard ? d : { ...d, charts: [], drill: [] })),
  };
}

// -----------------------------------------------------------------------------
// Atendimentos
// -----------------------------------------------------------------------------

export async function listTickets(db: Db, status: string, page: number) {
  const size = 25;
  let query = db
    .from("support_tickets")
    .select("*", { count: "exact" })
    .order("opened_at", { ascending: false })
    .range((page - 1) * size, page * size - 1);
  if (status !== "all") query = query.eq("status", status);
  const { data, error, count } = await query;
  check(error, "os atendimentos");
  const orderIds = [...new Set((data ?? []).map((t) => t.order_id).filter((v): v is string => !!v))];
  const numbers = new Map<string, string>();
  if (orderIds.length) {
    const orders = await db.from("orders").select("id,number").in("id", orderIds);
    check(orders.error, "os pedidos dos atendimentos");
    for (const o of orders.data ?? []) numbers.set(o.id, o.number);
  }
  const tickets: Ticket[] = (data ?? []).map((t) => ({
    id: t.id,
    number: t.number,
    customerName: t.customer_name,
    customerEmail: t.customer_email,
    orderId: t.order_id,
    orderNumber: t.order_id ? (numbers.get(t.order_id) ?? "") : "",
    channel: t.channel as Ticket["channel"],
    subject: t.subject,
    status: t.status as Ticket["status"],
    openedAt: t.opened_at,
    firstResponseAt: t.first_response_at,
    resolvedAt: t.resolved_at,
    rating: t.rating,
    notes: t.notes,
  }));
  return { tickets, total: count ?? tickets.length, pageSize: size };
}

export async function saveTicket(db: Db, userId: string, input: TicketInput) {
  let orderId: string | null = null;
  if (input.orderNumber) {
    const order = await db.from("orders").select("id").eq("number", input.orderNumber).maybeSingle();
    check(order.error, "o pedido");
    if (!order.data) throw new AdminError(`Pedido ${input.orderNumber} não encontrado.`);
    orderId = order.data.id;
  }
  const resolvedAt =
    input.status === "resolvido" ? (input.resolvedAt ?? new Date().toISOString()) : input.resolvedAt;
  const row = {
    customer_name: input.customerName,
    customer_email: input.customerEmail,
    order_id: orderId,
    channel: input.channel,
    subject: input.subject,
    status: input.status,
    opened_at: input.openedAt,
    first_response_at: input.firstResponseAt,
    resolved_at: resolvedAt,
    rating: input.rating,
    notes: input.notes,
  };
  if (input.id) {
    const { data, error } = await db.from("support_tickets").update(row).eq("id", input.id).select("id");
    check(error, "o atendimento");
    if (!data?.length) throw new AdminError("Atendimento não encontrado.");
    return { id: input.id };
  }
  const { data, error } = await db
    .from("support_tickets")
    .insert({ ...row, created_by: userId })
    .select("id")
    .single();
  check(error, "o atendimento");
  return { id: data!.id };
}
