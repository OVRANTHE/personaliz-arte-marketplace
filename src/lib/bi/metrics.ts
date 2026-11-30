import { round } from "./classify";
import type { ChartSpec, DashboardKey, DrillTable } from "./types";

// Cálculo das métricas a partir dos dados REAIS do banco (pedidos, itens,
// pagamentos, produtos, movimentações, eventos do funil e atendimentos).
// Funções puras: recebem os registros já carregados e uma janela de tempo.
// Quando não há dado para calcular, o valor é null (o KPI fica cinza).

export type RawOrder = {
  id: string;
  number: string;
  status: string;
  paymentMethod: string | null;
  customerId: string | null;
  customerEmail: string;
  customerName: string;
  total: number;
  createdAt: string;
  paidAt: string | null;
  cancelledAt: string | null;
  refunded: number;
  fees: number;
  /** Primeiro momento em que ficou pronto/enviado/entregue. */
  completedAt: string | null;
};
export type RawItem = {
  orderId: string;
  productId: number | null;
  name: string;
  quantity: number;
  total: number;
};
export type RawProduct = {
  id: number;
  name: string;
  categoryId: number | null;
  category: string;
  price: number | null;
  costPrice: number | null;
  stock: number;
  lowStockThreshold: number;
  trackStock: boolean;
  published: boolean;
};
export type RawMovement = { productId: number; quantity: number; balanceAfter: number; createdAt: string };
export type RawEvent = { sessionId: string; event: string; createdAt: string };
export type RawTicket = {
  id: string;
  number: string;
  subject: string;
  channel: string;
  status: string;
  customerName: string;
  openedAt: string;
  firstResponseAt: string | null;
  resolvedAt: string | null;
  rating: number | null;
};
export type RawData = {
  orders: RawOrder[];
  items: RawItem[];
  products: RawProduct[];
  movements: RawMovement[];
  events: RawEvent[];
  tickets: RawTicket[];
  productionDays: number;
  categories: { id: number; name: string }[];
};

export type Window = { start: number; end: number; days: number; from: string; to: string };
export type Scope = { paymentMethod: string; categoryId: number | null };
/** Parâmetros configuráveis (param_value) por chave de KPI. */
export type Params = Record<string, number | null>;

export type Computed = {
  values: Record<string, number | null>;
  series: Record<string, number[]>;
  detail: Record<string, string>;
  drillFor: Record<string, string>;
  ctx: Record<string, number | null>;
  charts: ChartSpec[];
  drill: DrillTable[];
};

const DAY = 86_400_000;
const BRT_OFFSET = 3 * 60 * 60 * 1000; // America/Sao_Paulo (sem horário de verão)
const VOIDED = new Set(["cancelled", "expired", "refunded"]);

export const time = (iso: string | null) => (iso ? Date.parse(iso) : NaN);
export const dayKey = (ms: number) => new Date(ms - BRT_OFFSET).toISOString().slice(0, 10);
export function windowOf(from: string, to: string, now: number): Window {
  const start = Date.parse(`${from}T00:00:00-03:00`);
  const end = Math.min(Date.parse(`${to}T23:59:59.999-03:00`), now);
  const days = Math.max(1, Math.round((Date.parse(`${to}T00:00:00-03:00`) - start) / DAY) + 1);
  return { start, end, days, from, to };
}
const inWin = (ms: number, w: Window) => ms >= w.start && ms <= w.end;
function daysOf(w: Window): string[] {
  const out: string[] = [];
  for (let t = w.start; t <= w.end; t += DAY) out.push(dayKey(t));
  return out;
}
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const safeDiv = (a: number, b: number) => (b > 0 ? a / b : null);
const pct = (a: number, b: number) => (b > 0 ? round((a / b) * 100, 2) : null);
const money2 = (v: number) => round(v, 2);
const emailOf = (o: RawOrder) => o.customerEmail.trim().toLowerCase();

function scopedOrders(raw: RawData, scope: Scope) {
  return scope.paymentMethod === "all"
    ? raw.orders
    : raw.orders.filter((o) => o.paymentMethod === scope.paymentMethod);
}
/** Venda válida = pagamento confirmado e pedido não estornado/cancelado. */
const isValidSale = (o: RawOrder) => o.paidAt != null && !VOIDED.has(o.status);

// -----------------------------------------------------------------------------
// Vendas
// -----------------------------------------------------------------------------

export function salesBase(raw: RawData, scope: Scope, w: Window) {
  const orders = scopedOrders(raw, scope);
  const paid = orders.filter((o) => o.paidAt && inWin(time(o.paidAt), w));
  const gross = sum(paid.map((o) => o.total));
  const refunds = sum(
    paid.map((o) => (o.status === "refunded" && o.refunded <= 0 ? o.total : Math.min(o.refunded, o.total))),
  );
  const valid = paid.filter(isValidSale);
  const net = gross - refunds;
  const created = orders.filter((o) => inWin(time(o.createdAt), w));
  const voided = created.filter((o) => VOIDED.has(o.status));
  const daily = new Map(daysOf(w).map((d) => [d, { net: 0, orders: 0 }]));
  for (const o of paid) {
    const slot = daily.get(dayKey(time(o.paidAt)));
    if (!slot) continue;
    const refund = o.status === "refunded" && o.refunded <= 0 ? o.total : Math.min(o.refunded, o.total);
    slot.net += o.total - refund;
    if (isValidSale(o)) slot.orders += 1;
  }
  return {
    orders: paid,
    valid,
    gross: money2(gross),
    refunds: money2(refunds),
    net: money2(net),
    paidCount: valid.length,
    ticket: valid.length ? money2(net / valid.length) : null,
    createdCount: created.length,
    voidedCount: voided.length,
    voidedValue: money2(sum(voided.map((o) => o.total))),
    cancelRate: pct(voided.length, created.length),
    daily,
  };
}

export function computeVendas(raw: RawData, scope: Scope, w: Window, prev: Window, revenueTarget: number | null): Computed {
  const cur = salesBase(raw, scope, w);
  const before = salesBase(raw, scope, prev);
  const days = [...cur.daily.entries()];
  const prevDays = [...before.daily.values()];
  const meta = revenueTarget != null && revenueTarget > 0 ? round((cur.net / revenueTarget) * 100, 1) : null;
  return {
    values: {
      vendas_receita_liquida: cur.net,
      vendas_pedidos_pagos: cur.paidCount,
      vendas_ticket_medio: cur.ticket,
      vendas_meta_atingida: meta,
      vendas_cancelamento: cur.cancelRate,
    },
    series: {
      vendas_receita_liquida: days.map(([, d]) => money2(d.net)),
      vendas_pedidos_pagos: days.map(([, d]) => d.orders),
      vendas_ticket_medio: days.filter(([, d]) => d.orders > 0).map(([, d]) => money2(d.net / d.orders)),
    },
    detail: {
      vendas_receita_liquida: cur.refunds > 0 ? `Bruto ${brl(cur.gross)} − reembolsos ${brl(cur.refunds)}` : "",
      vendas_meta_atingida: revenueTarget != null ? `Meta do período: ${brl(revenueTarget)}` : "Sem meta de receita",
      vendas_cancelamento: `${cur.voidedCount} de ${cur.createdCount} pedido(s) criados`,
    },
    drillFor: {
      vendas_receita_liquida: "vendas_pedidos",
      vendas_pedidos_pagos: "vendas_pedidos",
      vendas_ticket_medio: "vendas_pedidos",
      vendas_meta_atingida: "vendas_pedidos",
      vendas_cancelamento: "vendas_cancelados",
    },
    ctx: {
      net: cur.net,
      gross: cur.gross,
      refunds: cur.refunds,
      orders: cur.paidCount,
      ticket: cur.ticket,
      voidedCount: cur.voidedCount,
      voidedValue: cur.voidedValue,
      created: cur.createdCount,
      revenueTarget,
    },
    charts: [
      {
        id: "vendas_receita",
        title: "Receita líquida por dia",
        description: "Período atual comparado com o período de comparação (mesmo dia relativo).",
        kind: "line",
        xKey: "dia",
        unit: "currency",
        series: [
          { key: "atual", label: "Período atual", color: "var(--primary)" },
          { key: "anterior", label: "Comparação", color: "var(--bi-compare)" },
        ],
        data: days.map(([day, d], i) => ({ dia: day, atual: money2(d.net), anterior: prevDays[i] ? money2(prevDays[i]!.net) : null })),
      },
      {
        id: "vendas_pedidos",
        title: "Pedidos pagos por dia",
        description: "Pedidos com pagamento aprovado (sem cancelados/estornados).",
        kind: "bar",
        xKey: "dia",
        unit: "count",
        series: [{ key: "pedidos", label: "Pedidos pagos", color: "var(--chart-orders)" }],
        data: days.map(([day, d]) => ({ dia: day, pedidos: d.orders })),
      },
    ],
    drill: [
      {
        id: "vendas_pedidos",
        title: "Pedidos pagos no período",
        description: "Cada pedido que compõe a receita. Clique para abrir o pedido.",
        columns: [
          { key: "numero", label: "Pedido", format: "text" },
          { key: "cliente", label: "Cliente", format: "text" },
          { key: "pago_em", label: "Pago em", format: "datetime" },
          { key: "metodo", label: "Pagamento", format: "text" },
          { key: "total", label: "Total", format: "money" },
          { key: "reembolso", label: "Reembolso", format: "money" },
        ],
        rows: [...cur.orders]
          .sort((a, b) => time(b.paidAt) - time(a.paidAt))
          .map((o) => ({
            id: o.id,
            numero: o.number,
            cliente: o.customerName,
            pago_em: o.paidAt,
            metodo: methodLabel(o.paymentMethod),
            total: o.total,
            reembolso: o.status === "refunded" && o.refunded <= 0 ? o.total : o.refunded,
          })),
        link: { kind: "order", idKey: "id", labelKey: "numero" },
      },
      {
        id: "vendas_cancelados",
        title: "Pedidos cancelados, expirados ou estornados",
        description: "Pedidos criados no período que não viraram receita.",
        columns: [
          { key: "numero", label: "Pedido", format: "text" },
          { key: "cliente", label: "Cliente", format: "text" },
          { key: "criado_em", label: "Criado em", format: "datetime" },
          { key: "situacao", label: "Situação", format: "text" },
          { key: "total", label: "Total", format: "money" },
        ],
        rows: scopedOrders(raw, scope)
          .filter((o) => inWin(time(o.createdAt), w) && VOIDED.has(o.status))
          .sort((a, b) => time(b.createdAt) - time(a.createdAt))
          .map((o) => ({
            id: o.id,
            numero: o.number,
            cliente: o.customerName,
            criado_em: o.createdAt,
            situacao: o.status === "expired" ? "Expirado" : o.status === "refunded" ? "Estornado" : "Cancelado",
            total: o.total,
          })),
        link: { kind: "order", idKey: "id", labelKey: "numero" },
      },
    ],
  };
}

// -----------------------------------------------------------------------------
// Financeiro
// -----------------------------------------------------------------------------

function itemsOf(raw: RawData, orders: RawOrder[]) {
  const ids = new Set(orders.map((o) => o.id));
  return raw.items.filter((i) => ids.has(i.orderId));
}

export function financeBase(raw: RawData, scope: Scope, w: Window) {
  const sales = salesBase(raw, scope, w);
  const products = new Map(raw.products.map((p) => [p.id, p]));
  const items = itemsOf(raw, sales.valid);
  let cmv = 0;
  let itemsRevenue = 0;
  let uncostedRevenue = 0;
  const perProduct = new Map<string, { name: string; qty: number; revenue: number; cost: number | null }>();
  for (const item of items) {
    const product = item.productId != null ? products.get(item.productId) : undefined;
    const unitCost = product?.costPrice ?? null;
    itemsRevenue += item.total;
    const key = String(item.productId ?? item.name);
    const row = perProduct.get(key) ?? { name: product?.name ?? item.name, qty: 0, revenue: 0, cost: 0 };
    row.qty += item.quantity;
    row.revenue += item.total;
    if (unitCost == null) {
      uncostedRevenue += item.total;
      row.cost = null;
    } else {
      cmv += unitCost * item.quantity;
      if (row.cost != null) row.cost += unitCost * item.quantity;
    }
    perProduct.set(key, row);
  }
  const fees = sum(sales.valid.map((o) => o.fees));
  const knownCosts = items.length > 0 && uncostedRevenue < itemsRevenue;
  const costs = knownCosts || fees > 0 ? money2(cmv + fees) : null;
  const profit = costs == null ? null : money2(sales.net - costs);
  const margin = profit == null || sales.net <= 0 ? null : round((profit / sales.net) * 100, 1);
  const uncostedShare = itemsRevenue > 0 ? round((uncostedRevenue / itemsRevenue) * 100, 1) : 0;
  const daily = new Map([...sales.daily.keys()].map((d) => [d, { revenue: 0, cost: 0 }]));
  const orderDay = new Map(sales.valid.map((o) => [o.id, dayKey(time(o.paidAt))]));
  for (const o of sales.orders) {
    const slot = daily.get(dayKey(time(o.paidAt)));
    const refund = o.status === "refunded" && o.refunded <= 0 ? o.total : Math.min(o.refunded, o.total);
    if (slot) slot.revenue += o.total - refund;
  }
  for (const o of sales.valid) {
    const slot = daily.get(orderDay.get(o.id)!);
    if (slot) slot.cost += o.fees;
  }
  for (const item of items) {
    const product = item.productId != null ? products.get(item.productId) : undefined;
    const slot = daily.get(orderDay.get(item.orderId)!);
    if (slot && product?.costPrice != null) slot.cost += product.costPrice * item.quantity;
  }
  return {
    sales,
    cmv: money2(cmv),
    fees: money2(fees),
    costs,
    profit,
    margin,
    uncostedShare,
    perProduct,
    daily,
  };
}

export function computeFinanceiro(raw: RawData, scope: Scope, w: Window): Computed {
  const f = financeBase(raw, scope, w);
  const days = [...f.daily.entries()];
  return {
    values: {
      fin_receita: f.sales.net,
      fin_custos: f.costs,
      fin_lucro_bruto: f.profit,
      fin_margem: f.margin,
    },
    series: {
      fin_receita: days.map(([, d]) => money2(d.revenue)),
      fin_custos: days.map(([, d]) => money2(d.cost)),
      fin_lucro_bruto: days.map(([, d]) => money2(d.revenue - d.cost)),
    },
    detail: {
      fin_custos: `Mercadoria ${brl(f.cmv)} + taxas ${brl(f.fees)}`,
      fin_margem: f.uncostedShare > 0 ? `${f.uncostedShare}% da receita sem preço de custo` : "",
    },
    drillFor: {
      fin_receita: "fin_produtos",
      fin_custos: "fin_produtos",
      fin_lucro_bruto: "fin_produtos",
      fin_margem: "fin_produtos",
    },
    ctx: {
      net: f.sales.net,
      cmv: f.cmv,
      fees: f.fees,
      costs: f.costs,
      profit: f.profit,
      margin: f.margin,
      uncostedShare: f.uncostedShare,
      refunds: f.sales.refunds,
    },
    charts: [
      {
        id: "fin_diario",
        title: "Receita × custos por dia",
        description: "Custos = mercadoria vendida (preço de custo) + taxas do Mercado Pago.",
        kind: "line",
        xKey: "dia",
        unit: "currency",
        series: [
          { key: "receita", label: "Receita", color: "var(--primary)" },
          { key: "custos", label: "Custos", color: "var(--bi-compare)" },
          { key: "lucro", label: "Lucro bruto", color: "var(--admin-positive)" },
        ],
        data: days.map(([day, d]) => ({
          dia: day,
          receita: money2(d.revenue),
          custos: money2(d.cost),
          lucro: money2(d.revenue - d.cost),
        })),
      },
    ],
    drill: [
      {
        id: "fin_produtos",
        title: "Rentabilidade por produto",
        description: "Receita, custo e margem de cada produto vendido no período.",
        columns: [
          { key: "produto", label: "Produto", format: "text" },
          { key: "qtd", label: "Qtd.", format: "int" },
          { key: "receita", label: "Receita", format: "money" },
          { key: "custo", label: "Custo", format: "money" },
          { key: "lucro", label: "Lucro", format: "money" },
          { key: "margem", label: "Margem", format: "pct" },
        ],
        rows: [...f.perProduct.values()]
          .sort((a, b) => b.revenue - a.revenue)
          .map((p) => ({
            produto: p.name,
            qtd: p.qty,
            receita: money2(p.revenue),
            custo: p.cost == null ? null : money2(p.cost),
            lucro: p.cost == null ? null : money2(p.revenue - p.cost),
            margem: p.cost == null || p.revenue <= 0 ? null : round(((p.revenue - p.cost) / p.revenue) * 100, 1),
          })),
      },
    ],
  };
}

// -----------------------------------------------------------------------------
// Estoque
// -----------------------------------------------------------------------------

/** Saldo de cada produto no instante `at`, reconstruído pelas movimentações. */
export function stockAt(raw: RawData, at: number): Map<number, number> {
  const result = new Map(raw.products.map((p) => [p.id, p.stock]));
  const after = raw.movements
    .filter((m) => time(m.createdAt) > at)
    .sort((a, b) => time(a.createdAt) - time(b.createdAt));
  const seen = new Set<number>();
  for (const m of after) {
    if (seen.has(m.productId)) continue;
    seen.add(m.productId);
    result.set(m.productId, m.balanceAfter - m.quantity);
  }
  return result;
}

function unitsSold(raw: RawData, scope: Scope, start: number, end: number) {
  const orders = scopedOrders(raw, scope).filter((o) => isValidSale(o) && time(o.paidAt) >= start && time(o.paidAt) <= end);
  const units = new Map<number, number>();
  for (const item of itemsOf(raw, orders)) {
    if (item.productId == null) continue;
    units.set(item.productId, (units.get(item.productId) ?? 0) + item.quantity);
  }
  return units;
}

export function computeEstoque(raw: RawData, scope: Scope, w: Window, params: Params): Computed {
  const historyDays = params["est_cobertura"] ?? 30;
  const minCoverage = params["est_criticos"] ?? 7;
  const stock = stockAt(raw, w.end);
  const units = unitsSold(raw, scope, w.end - historyDays * DAY, w.end);
  const products = raw.products.filter(
    (p) => p.trackStock && (scope.categoryId == null || p.categoryId === scope.categoryId),
  );
  let value = 0;
  let uncosted = 0;
  let totalStock = 0;
  let totalRate = 0;
  const rows = products.map((p) => {
    const balance = stock.get(p.id) ?? p.stock;
    const rate = (units.get(p.id) ?? 0) / historyDays;
    const coverage = rate > 0 ? round(Math.max(balance, 0) / rate, 1) : null;
    if (balance > 0) {
      if (p.costPrice == null) uncosted += 1;
      else value += balance * p.costPrice;
    }
    if (p.published) {
      totalStock += Math.max(balance, 0);
      totalRate += rate;
    }
    const zero = p.published && balance <= 0;
    const critical = p.published && balance > 0 && (balance <= p.lowStockThreshold || (coverage != null && coverage < minCoverage));
    return { p, balance, rate, coverage, zero, critical };
  });
  const coverage = totalRate > 0 ? round(totalStock / totalRate, 1) : null;
  const zeros = rows.filter((r) => r.zero);
  const criticals = rows.filter((r) => r.critical);
  const withCost = products.length > 0 && uncosted < rows.filter((r) => r.balance > 0).length;
  const lowest = rows
    .filter((r) => r.p.published && r.coverage != null)
    .sort((a, b) => a.coverage! - b.coverage!)
    .slice(0, 10);
  return {
    values: {
      est_valor: withCost ? money2(value) : null,
      est_cobertura: coverage,
      est_criticos: products.length ? criticals.length : null,
      est_zerados: products.length ? zeros.length : null,
    },
    series: {},
    detail: {
      est_valor: uncosted ? `${uncosted} produto(s) com saldo e sem preço de custo` : "",
      est_cobertura: `Base: vendas dos últimos ${historyDays} dias`,
      est_criticos: `Limite mínimo do produto ou cobertura < ${minCoverage} dias`,
    },
    drillFor: {
      est_valor: "est_produtos",
      est_cobertura: "est_produtos",
      est_criticos: "est_criticos",
      est_zerados: "est_criticos",
    },
    ctx: {
      value,
      uncosted,
      coverage,
      criticals: criticals.length,
      zeros: zeros.length,
      tracked: products.length,
      totalRate: round(totalRate, 3),
      minCoverage,
      historyDays,
    },
    charts: [
      {
        id: "est_cobertura",
        title: "Produtos com menor cobertura",
        description: `Dias de estoque restantes no ritmo dos últimos ${historyDays} dias.`,
        kind: "hbar",
        xKey: "produto",
        unit: "days",
        series: [{ key: "dias", label: "Cobertura (dias)", color: "var(--primary)" }],
        data: lowest.map((r) => ({ produto: r.p.name, dias: r.coverage })),
      },
    ],
    drill: [
      {
        id: "est_criticos",
        title: "Produtos zerados ou críticos",
        description: "Itens publicados que precisam de reposição agora.",
        columns: [
          { key: "produto", label: "Produto", format: "text" },
          { key: "situacao", label: "Situação", format: "text" },
          { key: "saldo", label: "Saldo", format: "int" },
          { key: "minimo", label: "Mínimo", format: "int" },
          { key: "venda_dia", label: "Venda/dia", format: "text" },
          { key: "cobertura", label: "Cobertura", format: "days" },
        ],
        rows: [...zeros, ...criticals].map((r) => ({
          id: r.p.id,
          produto: r.p.name,
          situacao: r.zero ? "Zerado" : "Crítico",
          saldo: r.balance,
          minimo: r.p.lowStockThreshold,
          venda_dia: r.rate.toFixed(2).replace(".", ","),
          cobertura: r.coverage,
        })),
        link: { kind: "product", idKey: "id", labelKey: "produto" },
      },
      {
        id: "est_produtos",
        title: "Posição de estoque",
        description: "Saldo, valor a custo e cobertura de cada produto com controle de estoque.",
        columns: [
          { key: "produto", label: "Produto", format: "text" },
          { key: "saldo", label: "Saldo", format: "int" },
          { key: "custo", label: "Custo unit.", format: "money" },
          { key: "valor", label: "Valor a custo", format: "money" },
          { key: "cobertura", label: "Cobertura", format: "days" },
        ],
        rows: rows
          .sort((a, b) => (a.coverage ?? Infinity) - (b.coverage ?? Infinity))
          .map((r) => ({
            id: r.p.id,
            produto: r.p.name,
            saldo: r.balance,
            custo: r.p.costPrice,
            valor: r.p.costPrice == null ? null : money2(Math.max(r.balance, 0) * r.p.costPrice),
            cobertura: r.coverage,
          })),
        link: { kind: "product", idKey: "id", labelKey: "produto" },
      },
    ],
  };
}

// -----------------------------------------------------------------------------
// Produtos
// -----------------------------------------------------------------------------

export function computeProdutos(raw: RawData, scope: Scope, w: Window, params: Params): Computed {
  const windowDays = params["prod_sem_venda"] ?? 30;
  const products = new Map(raw.products.map((p) => [p.id, p]));
  const inScope = (id: number | null) =>
    scope.categoryId == null || (id != null && products.get(id)?.categoryId === scope.categoryId);
  const orders = scopedOrders(raw, scope).filter((o) => isValidSale(o) && inWin(time(o.paidAt), w));
  const stats = new Map<string, { id: number | null; name: string; qty: number; revenue: number; cost: number | null }>();
  for (const item of itemsOf(raw, orders)) {
    if (!inScope(item.productId)) continue;
    const key = String(item.productId ?? item.name);
    const product = item.productId != null ? products.get(item.productId) : undefined;
    const row = stats.get(key) ?? { id: item.productId, name: product?.name ?? item.name, qty: 0, revenue: 0, cost: 0 };
    row.qty += item.quantity;
    row.revenue += item.total;
    if (product?.costPrice == null) row.cost = null;
    else if (row.cost != null) row.cost += product.costPrice * item.quantity;
    stats.set(key, row);
  }
  const list = [...stats.values()];
  const byQty = [...list].sort((a, b) => b.qty - a.qty);
  const byRevenue = [...list].sort((a, b) => b.revenue - a.revenue);
  const withMargin = list
    .filter((p) => p.cost != null && p.revenue > 0)
    .map((p) => ({ ...p, margin: round(((p.revenue - p.cost!) / p.revenue) * 100, 1) }))
    .sort((a, b) => b.margin - a.margin);
  const sold = unitsSold(raw, scope, w.end - windowDays * DAY, w.end);
  const stale = raw.products.filter(
    (p) => p.published && inScope(p.id) && !(sold.get(p.id) ?? 0),
  );
  const totalRevenue = sum(list.map((p) => p.revenue));
  return {
    values: {
      prod_top_vendas: byQty[0]?.qty ?? null,
      prod_top_faturamento: byRevenue[0] ? money2(byRevenue[0].revenue) : null,
      prod_sem_venda: raw.products.some((p) => p.published) ? stale.length : null,
      prod_maior_margem: withMargin[0]?.margin ?? null,
    },
    series: {},
    detail: {
      prod_top_vendas: byQty[0]?.name ?? "",
      prod_top_faturamento: byRevenue[0]
        ? `${byRevenue[0].name} · ${round((byRevenue[0].revenue / (totalRevenue || 1)) * 100, 1)}% do faturamento`
        : "",
      prod_sem_venda: `Sem venda nos últimos ${windowDays} dias`,
      prod_maior_margem: withMargin[0]?.name ?? "",
    },
    drillFor: {
      prod_top_vendas: "prod_ranking",
      prod_top_faturamento: "prod_ranking",
      prod_sem_venda: "prod_parados",
      prod_maior_margem: "prod_ranking",
    },
    ctx: {
      leaderShare: byRevenue[0] && totalRevenue > 0 ? round((byRevenue[0].revenue / totalRevenue) * 100, 1) : null,
      stale: stale.length,
      published: raw.products.filter((p) => p.published && inScope(p.id)).length,
      windowDays,
      sold: list.length,
    },
    charts: [
      {
        id: "prod_top",
        title: "Top 10 por faturamento",
        description: "Produtos que mais geraram receita no período.",
        kind: "hbar",
        xKey: "produto",
        unit: "currency",
        series: [{ key: "receita", label: "Faturamento", color: "var(--primary)" }],
        data: byRevenue.slice(0, 10).map((p) => ({ produto: p.name, receita: money2(p.revenue) })),
      },
      {
        id: "prod_unidades",
        title: "Top 10 por unidades",
        description: "Produtos com mais unidades vendidas no período.",
        kind: "hbar",
        xKey: "produto",
        unit: "count",
        series: [{ key: "unidades", label: "Unidades", color: "var(--chart-orders)" }],
        data: byQty.slice(0, 10).map((p) => ({ produto: p.name, unidades: p.qty })),
      },
    ],
    drill: [
      {
        id: "prod_ranking",
        title: "Ranking de produtos",
        description: "Unidades, faturamento e margem de cada produto vendido.",
        columns: [
          { key: "produto", label: "Produto", format: "text" },
          { key: "qtd", label: "Unidades", format: "int" },
          { key: "receita", label: "Faturamento", format: "money" },
          { key: "participacao", label: "Participação", format: "pct" },
          { key: "margem", label: "Margem", format: "pct" },
        ],
        rows: byRevenue.map((p) => ({
          id: p.id,
          produto: p.name,
          qtd: p.qty,
          receita: money2(p.revenue),
          participacao: totalRevenue > 0 ? round((p.revenue / totalRevenue) * 100, 1) : null,
          margem: p.cost == null || p.revenue <= 0 ? null : round(((p.revenue - p.cost) / p.revenue) * 100, 1),
        })),
        link: { kind: "product", idKey: "id", labelKey: "produto" },
      },
      {
        id: "prod_parados",
        title: `Produtos sem venda (${windowDays} dias)`,
        description: "Publicados e sem nenhuma unidade vendida na janela.",
        columns: [
          { key: "produto", label: "Produto", format: "text" },
          { key: "categoria", label: "Categoria", format: "text" },
          { key: "preco", label: "Preço", format: "money" },
          { key: "saldo", label: "Saldo", format: "int" },
        ],
        rows: stale.map((p) => ({ id: p.id, produto: p.name, categoria: p.category, preco: p.price, saldo: p.stock })),
        link: { kind: "product", idKey: "id", labelKey: "produto" },
      },
    ],
  };
}

// -----------------------------------------------------------------------------
// Clientes
// -----------------------------------------------------------------------------

export function computeClientes(raw: RawData, scope: Scope, w: Window, params: Params): Computed {
  const activeWindow = params["cli_ativos"] ?? 90;
  const inactiveWindow = params["cli_inativos"] ?? 90;
  const sales = scopedOrders(raw, scope)
    .filter((o) => isValidSale(o) && time(o.paidAt) <= w.end)
    .sort((a, b) => time(a.paidAt) - time(b.paidAt));
  const history = new Map<string, { first: number; last: number; count: number; total: number; name: string; customerId: string | null }>();
  for (const o of sales) {
    const key = emailOf(o);
    const t = time(o.paidAt);
    const h = history.get(key) ?? { first: t, last: t, count: 0, total: 0, name: o.customerName, customerId: o.customerId };
    h.last = t;
    h.count += 1;
    h.total += o.total;
    h.customerId = h.customerId ?? o.customerId;
    history.set(key, h);
  }
  const buyers = new Set(sales.filter((o) => inWin(time(o.paidAt), w)).map(emailOf));
  const active = [...history.values()].filter((h) => h.last > w.end - activeWindow * DAY).length;
  const fresh = [...history.entries()].filter(([, h]) => inWin(h.first, w));
  const repeat = [...buyers].filter((e) => (history.get(e)?.count ?? 0) >= 2).length;
  const base = history.size;
  const inactive = [...history.values()].filter((h) => h.last <= w.end - inactiveWindow * DAY).length;
  const daily = new Map(daysOf(w).map((d) => [d, 0]));
  for (const [, h] of fresh) {
    const d = dayKey(h.first);
    daily.set(d, (daily.get(d) ?? 0) + 1);
  }
  const returning = buyers.size - fresh.length;
  return {
    values: {
      cli_ativos: base ? active : null,
      cli_novos: base ? fresh.length : null,
      cli_recompra: buyers.size ? round((repeat / buyers.size) * 100, 1) : null,
      cli_inativos: base ? round((inactive / base) * 100, 1) : null,
    },
    series: { cli_novos: [...daily.values()] },
    detail: {
      cli_ativos: `Compraram nos últimos ${activeWindow} dias`,
      cli_recompra: `${repeat} de ${buyers.size} comprador(es) do período`,
      cli_inativos: `${inactive} de ${base} cliente(s) sem compra há ${inactiveWindow}+ dias`,
    },
    drillFor: {
      cli_ativos: "cli_base",
      cli_novos: "cli_base",
      cli_recompra: "cli_base",
      cli_inativos: "cli_inativos",
    },
    ctx: {
      buyers: buyers.size,
      repeat,
      fresh: fresh.length,
      returning,
      inactive,
      base,
      activeWindow,
      inactiveWindow,
    },
    charts: [
      {
        id: "cli_novos",
        title: "Novos clientes por dia",
        description: "Primeira compra paga do cliente (identificado pelo e-mail).",
        kind: "bar",
        xKey: "dia",
        unit: "count",
        series: [{ key: "novos", label: "Novos clientes", color: "var(--primary)" }],
        data: [...daily.entries()].map(([dia, novos]) => ({ dia, novos })),
      },
      {
        id: "cli_mix",
        title: "Compradores do período",
        description: "Novos × recorrentes entre quem comprou no período.",
        kind: "hbar",
        xKey: "tipo",
        unit: "count",
        series: [{ key: "clientes", label: "Clientes", color: "var(--chart-orders)" }],
        data: [
          { tipo: "Novos", clientes: fresh.length },
          { tipo: "Recorrentes", clientes: Math.max(returning, 0) },
        ],
      },
    ],
    drill: [
      {
        id: "cli_base",
        title: "Clientes que compraram no período",
        description: "Histórico de compras pagas de cada comprador.",
        columns: [
          { key: "cliente", label: "Cliente", format: "text" },
          { key: "email", label: "E-mail", format: "text" },
          { key: "pedidos", label: "Pedidos (total)", format: "int" },
          { key: "gasto", label: "Gasto total", format: "money" },
          { key: "primeira", label: "1ª compra", format: "date" },
          { key: "ultima", label: "Última compra", format: "date" },
        ],
        rows: [...buyers]
          .map((email) => ({ email, h: history.get(email)! }))
          .sort((a, b) => b.h.total - a.h.total)
          .map(({ email, h }) => ({
            id: h.customerId,
            cliente: h.name,
            email,
            pedidos: h.count,
            gasto: money2(h.total),
            primeira: new Date(h.first).toISOString(),
            ultima: new Date(h.last).toISOString(),
          })),
        link: { kind: "customer", idKey: "id", labelKey: "cliente" },
      },
      {
        id: "cli_inativos",
        title: `Clientes inativos (${inactiveWindow}+ dias)`,
        description: "Clientes para campanhas de reativação, por valor histórico.",
        columns: [
          { key: "cliente", label: "Cliente", format: "text" },
          { key: "email", label: "E-mail", format: "text" },
          { key: "pedidos", label: "Pedidos", format: "int" },
          { key: "gasto", label: "Gasto total", format: "money" },
          { key: "ultima", label: "Última compra", format: "date" },
        ],
        rows: [...history.entries()]
          .filter(([, h]) => h.last <= w.end - inactiveWindow * DAY)
          .sort((a, b) => b[1].total - a[1].total)
          .slice(0, 200)
          .map(([email, h]) => ({
            id: h.customerId,
            cliente: h.name,
            email,
            pedidos: h.count,
            gasto: money2(h.total),
            ultima: new Date(h.last).toISOString(),
          })),
        link: { kind: "customer", idKey: "id", labelKey: "cliente" },
      },
    ],
  };
}

// -----------------------------------------------------------------------------
// Funil
// -----------------------------------------------------------------------------

export function funnelBase(raw: RawData, scope: Scope, w: Window) {
  const sessions = { page_view: new Set<string>(), add_to_cart: new Set<string>(), checkout_start: new Set<string>() };
  const all = new Set<string>();
  const daily = new Map(daysOf(w).map((d) => [d, new Set<string>()]));
  for (const e of raw.events) {
    const t = time(e.createdAt);
    if (!inWin(t, w)) continue;
    all.add(e.sessionId);
    daily.get(dayKey(t))?.add(e.sessionId);
    if (e.event in sessions) sessions[e.event as keyof typeof sessions].add(e.sessionId);
  }
  const purchases = salesBase(raw, scope, w).paidCount;
  const visitors = all.size;
  const carts = sessions.add_to_cart.size;
  const checkouts = sessions.checkout_start.size;
  return {
    visitors,
    carts,
    checkouts,
    purchases,
    cartRate: pct(carts, visitors),
    checkoutRate: pct(checkouts, carts),
    conversion: pct(purchases, visitors),
    abandonment: carts > 0 ? round(Math.min(100, Math.max(0, (1 - purchases / carts) * 100)), 1) : null,
    daily,
  };
}

export function computeFunil(raw: RawData, scope: Scope, w: Window, prev: Window): Computed {
  const f = funnelBase(raw, scope, w);
  const p = funnelBase(raw, scope, prev);
  const tracked = f.visitors > 0;
  return {
    values: {
      fun_visitantes: tracked ? f.visitors : null,
      fun_carrinho: tracked ? f.cartRate : null,
      fun_checkout: tracked ? f.checkoutRate : null,
      fun_compras: f.purchases,
      fun_conversao: tracked ? f.conversion : null,
      fun_abandono: tracked ? f.abandonment : null,
    },
    series: { fun_visitantes: [...f.daily.values()].map((s) => s.size) },
    detail: {
      fun_carrinho: tracked ? `${f.carts} sessão(ões) com carrinho` : "",
      fun_checkout: tracked ? `${f.checkouts} sessão(ões) no checkout` : "",
      fun_abandono: tracked ? `${Math.max(f.carts - f.purchases, 0)} carrinho(s) sem compra` : "",
    },
    drillFor: {
      fun_visitantes: "fun_etapas",
      fun_carrinho: "fun_etapas",
      fun_checkout: "fun_etapas",
      fun_compras: "fun_etapas",
      fun_conversao: "fun_etapas",
      fun_abandono: "fun_etapas",
    },
    ctx: {
      visitors: f.visitors,
      carts: f.carts,
      checkouts: f.checkouts,
      purchases: f.purchases,
      conversion: f.conversion,
      prevVisitors: p.visitors,
      prevConversion: p.conversion,
    },
    charts: [
      {
        id: "fun_etapas",
        title: "Funil de conversão",
        description: "Sessões em cada etapa: período atual × comparação.",
        kind: "bar",
        xKey: "etapa",
        unit: "count",
        series: [
          { key: "atual", label: "Período atual", color: "var(--primary)" },
          { key: "anterior", label: "Comparação", color: "var(--bi-compare)" },
        ],
        data: [
          { etapa: "Visitantes", atual: f.visitors, anterior: p.visitors },
          { etapa: "Carrinho", atual: f.carts, anterior: p.carts },
          { etapa: "Checkout", atual: f.checkouts, anterior: p.checkouts },
          { etapa: "Compras", atual: f.purchases, anterior: p.purchases },
        ],
      },
      {
        id: "fun_visitas",
        title: "Visitantes por dia",
        description: "Sessões únicas registradas na loja.",
        kind: "line",
        xKey: "dia",
        unit: "count",
        series: [{ key: "visitantes", label: "Visitantes", color: "var(--chart-orders)" }],
        data: [...f.daily.entries()].map(([dia, s]) => ({ dia, visitantes: s.size })),
      },
    ],
    drill: [
      {
        id: "fun_etapas",
        title: "Passagem entre etapas",
        description: "Quantas sessões avançam de uma etapa para a próxima.",
        columns: [
          { key: "etapa", label: "Etapa", format: "text" },
          { key: "atual", label: "Atual", format: "int" },
          { key: "taxa", label: "Passagem", format: "pct" },
          { key: "anterior", label: "Comparação", format: "int" },
          { key: "taxa_ant", label: "Passagem (comp.)", format: "pct" },
        ],
        rows: [
          { etapa: "Visitantes", atual: f.visitors, taxa: null, anterior: p.visitors, taxa_ant: null },
          { etapa: "Carrinho", atual: f.carts, taxa: f.cartRate, anterior: p.carts, taxa_ant: p.cartRate },
          { etapa: "Checkout", atual: f.checkouts, taxa: f.checkoutRate, anterior: p.checkouts, taxa_ant: p.checkoutRate },
          {
            etapa: "Compras",
            atual: f.purchases,
            taxa: pct(f.purchases, f.checkouts),
            anterior: p.purchases,
            taxa_ant: pct(p.purchases, p.checkouts),
          },
        ],
      },
    ],
  };
}

// -----------------------------------------------------------------------------
// Produção
// -----------------------------------------------------------------------------

export function computeProducao(raw: RawData, scope: Scope, w: Window, params: Params): Computed {
  const sla = params["pro_no_prazo"] ?? params["pro_atrasados"] ?? raw.productionDays;
  const slaLate = params["pro_atrasados"] ?? params["pro_no_prazo"] ?? raw.productionDays;
  const orders = scopedOrders(raw, scope).filter((o) => o.paidAt != null);
  const voidedAt = (o: RawOrder) => (VOIDED.has(o.status) ? time(o.cancelledAt ?? o.createdAt) : Infinity);
  const queue = orders.filter((o) => {
    const paid = time(o.paidAt);
    const done = o.completedAt ? time(o.completedAt) : Infinity;
    return paid <= w.end && done > w.end && voidedAt(o) > w.end && !(VOIDED.has(o.status) && !o.cancelledAt);
  });
  const ageDays = (o: RawOrder) => (w.end - time(o.paidAt)) / DAY;
  const late = queue.filter((o) => ageDays(o) > slaLate);
  const completed = orders.filter((o) => o.completedAt && inWin(time(o.completedAt), w));
  const durations = completed.map((o) => Math.max(0, (time(o.completedAt) - time(o.paidAt)) / DAY));
  const onTime = durations.filter((d) => d <= sla).length;
  const daily = new Map(daysOf(w).map((d) => [d, { prazo: 0, atraso: 0, dur: [] as number[] }]));
  completed.forEach((o, i) => {
    const slot = daily.get(dayKey(time(o.completedAt)));
    if (!slot) return;
    if (durations[i]! <= sla) slot.prazo += 1;
    else slot.atraso += 1;
    slot.dur.push(durations[i]!);
  });
  const buckets = [
    { faixa: `Até ${Math.ceil(sla / 2)} dia(s)`, max: Math.ceil(sla / 2) },
    { faixa: `Até ${sla} dia(s) (prazo)`, max: sla },
    { faixa: `Até ${sla * 2} dia(s)`, max: sla * 2 },
    { faixa: `Mais de ${sla * 2} dia(s)`, max: Infinity },
  ];
  const aging = buckets.map((b, i) => ({
    faixa: b.faixa,
    pedidos: queue.filter((o) => {
      const age = ageDays(o);
      return age <= b.max && (i === 0 || age > buckets[i - 1]!.max);
    }).length,
  }));
  return {
    values: {
      pro_em_producao: orders.length ? queue.length : null,
      pro_no_prazo: completed.length ? round((onTime / completed.length) * 100, 1) : null,
      pro_atrasados: orders.length ? late.length : null,
      pro_tempo_medio: durations.length ? round(sum(durations) / durations.length, 1) : null,
    },
    series: {
      pro_tempo_medio: [...daily.values()].filter((d) => d.dur.length).map((d) => round(sum(d.dur) / d.dur.length, 2)),
    },
    detail: {
      pro_no_prazo: `${onTime} de ${completed.length} concluído(s) em até ${sla} dia(s)`,
      pro_atrasados: `Na fila há mais de ${slaLate} dia(s)`,
    },
    drillFor: {
      pro_em_producao: "pro_fila",
      pro_no_prazo: "pro_concluidos",
      pro_atrasados: "pro_fila",
      pro_tempo_medio: "pro_concluidos",
    },
    ctx: { queue: queue.length, late: late.length, completed: completed.length, onTime, sla, slaLate },
    charts: [
      {
        id: "pro_conclusoes",
        title: "Conclusões por dia",
        description: "Pedidos que ficaram prontos/foram enviados, dentro e fora do prazo.",
        kind: "bar",
        xKey: "dia",
        unit: "count",
        series: [
          { key: "prazo", label: "No prazo", color: "var(--admin-positive)" },
          { key: "atraso", label: "Com atraso", color: "var(--destructive)" },
        ],
        data: [...daily.entries()].map(([dia, d]) => ({ dia, prazo: d.prazo, atraso: d.atraso })),
      },
      {
        id: "pro_idade",
        title: "Idade da fila de produção",
        description: "Pedidos aguardando conclusão, por dias desde o pagamento.",
        kind: "hbar",
        xKey: "faixa",
        unit: "count",
        series: [{ key: "pedidos", label: "Pedidos", color: "var(--primary)" }],
        data: aging,
      },
    ],
    drill: [
      {
        id: "pro_fila",
        title: "Fila de produção",
        description: "Pedidos pagos ainda não concluídos, do mais antigo ao mais novo.",
        columns: [
          { key: "numero", label: "Pedido", format: "text" },
          { key: "cliente", label: "Cliente", format: "text" },
          { key: "pago_em", label: "Pago em", format: "datetime" },
          { key: "dias", label: "Dias na fila", format: "days" },
          { key: "situacao", label: "Prazo", format: "text" },
        ],
        rows: [...queue]
          .sort((a, b) => time(a.paidAt) - time(b.paidAt))
          .map((o) => ({
            id: o.id,
            numero: o.number,
            cliente: o.customerName,
            pago_em: o.paidAt,
            dias: round(ageDays(o), 1),
            situacao: ageDays(o) > slaLate ? "Atrasado" : "No prazo",
          })),
        link: { kind: "order", idKey: "id", labelKey: "numero" },
      },
      {
        id: "pro_concluidos",
        title: "Concluídos no período",
        description: "Tempo entre pagamento e conclusão de cada pedido.",
        columns: [
          { key: "numero", label: "Pedido", format: "text" },
          { key: "cliente", label: "Cliente", format: "text" },
          { key: "concluido_em", label: "Concluído em", format: "datetime" },
          { key: "dias", label: "Dias", format: "days" },
          { key: "situacao", label: "Prazo", format: "text" },
        ],
        rows: completed
          .map((o, i) => ({ o, d: durations[i]! }))
          .sort((a, b) => b.d - a.d)
          .map(({ o, d }) => ({
            id: o.id,
            numero: o.number,
            cliente: o.customerName,
            concluido_em: o.completedAt,
            dias: round(d, 1),
            situacao: d <= sla ? "No prazo" : "Atrasado",
          })),
        link: { kind: "order", idKey: "id", labelKey: "numero" },
      },
    ],
  };
}

// -----------------------------------------------------------------------------
// Atendimento
// -----------------------------------------------------------------------------

export function computeAtendimento(raw: RawData, w: Window): Computed {
  const tickets = raw.tickets.filter((t) => inWin(time(t.openedAt), w));
  const valid = tickets.filter((t) => t.status !== "cancelado");
  const responses = valid
    .filter((t) => t.firstResponseAt)
    .map((t) => (time(t.firstResponseAt) - time(t.openedAt)) / 3_600_000);
  const resolved = valid.filter((t) => t.status === "resolvido" || t.resolvedAt);
  const rated = valid.filter((t) => t.rating != null);
  const daily = new Map(daysOf(w).map((d) => [d, 0]));
  for (const t of tickets) {
    const d = dayKey(time(t.openedAt));
    daily.set(d, (daily.get(d) ?? 0) + 1);
  }
  const anyTickets = raw.tickets.length > 0;
  return {
    values: {
      at_atendimentos: anyTickets ? tickets.length : null,
      at_primeira_resposta: responses.length ? round(sum(responses) / responses.length, 1) : null,
      at_resolucao: valid.length ? round((resolved.length / valid.length) * 100, 1) : null,
      at_satisfacao: rated.length ? round(sum(rated.map((t) => t.rating!)) / rated.length, 2) : null,
    },
    series: { at_atendimentos: [...daily.values()] },
    detail: {
      at_primeira_resposta: `${responses.length} atendimento(s) com resposta registrada`,
      at_resolucao: `${resolved.length} de ${valid.length} resolvido(s)`,
      at_satisfacao: `${rated.length} avaliação(ões)`,
    },
    drillFor: {
      at_atendimentos: "at_lista",
      at_primeira_resposta: "at_lista",
      at_resolucao: "at_lista",
      at_satisfacao: "at_lista",
    },
    ctx: {
      tickets: tickets.length,
      open: valid.length - resolved.length,
      lowRatings: rated.filter((t) => (t.rating ?? 5) <= 3).length,
      slowest: responses.length ? round(Math.max(...responses), 1) : null,
    },
    charts: [
      {
        id: "at_volume",
        title: "Atendimentos por dia",
        description: "Atendimentos abertos (todos os canais).",
        kind: "bar",
        xKey: "dia",
        unit: "count",
        series: [{ key: "atendimentos", label: "Atendimentos", color: "var(--primary)" }],
        data: [...daily.entries()].map(([dia, atendimentos]) => ({ dia, atendimentos })),
      },
      {
        id: "at_notas",
        title: "Distribuição das notas",
        description: "Avaliações de 1 a 5 dos atendimentos do período.",
        kind: "hbar",
        xKey: "nota",
        unit: "count",
        series: [{ key: "avaliacoes", label: "Avaliações", color: "var(--chart-orders)" }],
        data: [5, 4, 3, 2, 1].map((n) => ({ nota: `${n} ★`, avaliacoes: rated.filter((t) => t.rating === n).length })),
      },
    ],
    drill: [
      {
        id: "at_lista",
        title: "Atendimentos do período",
        description: "Tempo de resposta, situação e nota de cada atendimento.",
        columns: [
          { key: "numero", label: "Nº", format: "text" },
          { key: "assunto", label: "Assunto", format: "text" },
          { key: "cliente", label: "Cliente", format: "text" },
          { key: "aberto_em", label: "Aberto em", format: "datetime" },
          { key: "resposta_h", label: "1ª resposta", format: "hours" },
          { key: "situacao", label: "Situação", format: "text" },
          { key: "nota", label: "Nota", format: "score" },
        ],
        rows: [...tickets]
          .sort((a, b) => time(b.openedAt) - time(a.openedAt))
          .map((t) => ({
            numero: t.number,
            assunto: t.subject,
            cliente: t.customerName,
            aberto_em: t.openedAt,
            resposta_h: t.firstResponseAt ? round((time(t.firstResponseAt) - time(t.openedAt)) / 3_600_000, 1) : null,
            situacao: t.status === "resolvido" ? "Resolvido" : t.status === "cancelado" ? "Cancelado" : t.status === "em_andamento" ? "Em andamento" : "Aberto",
            nota: t.rating,
          })),
      },
    ],
  };
}

// -----------------------------------------------------------------------------

export type ComputeInput = {
  raw: RawData;
  scope: Scope;
  current: Window;
  previous: Window;
  params: Params;
  /** Meta de receita do período (kpi vendas_receita_liquida), para "meta atingida". */
  revenueTargets: { current: number | null; previous: number | null };
};

export function computeDashboard(key: DashboardKey, input: ComputeInput, which: "current" | "previous"): Computed {
  const { raw, scope, params } = input;
  const w = which === "current" ? input.current : input.previous;
  const other = which === "current" ? input.previous : input.current;
  switch (key) {
    case "vendas":
      return computeVendas(raw, scope, w, other, input.revenueTargets[which]);
    case "financeiro":
      return computeFinanceiro(raw, scope, w);
    case "estoque":
      return computeEstoque(raw, scope, w, params);
    case "produtos":
      return computeProdutos(raw, scope, w, params);
    case "clientes":
      return computeClientes(raw, scope, w, params);
    case "funil":
      return computeFunil(raw, scope, w, other);
    case "producao":
      return computeProducao(raw, scope, w, params);
    case "atendimento":
      return computeAtendimento(raw, w);
  }
}

export const brl = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);

function methodLabel(method: string | null) {
  if (method === "pix") return "PIX";
  if (method === "credit_card") return "Cartão de crédito";
  if (method === "debit_card") return "Cartão de débito";
  return "—";
}

export { safeDiv };
