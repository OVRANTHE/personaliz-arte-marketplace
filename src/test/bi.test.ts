import { describe, expect, it } from "vitest";
import { classify, effectiveLimits, priorityOf, scoreStatus, trendOf, weightedScore } from "@/lib/bi/classify";
import { diagnoseSales } from "@/lib/bi/advice";
import {
  computeClientes,
  computeEstoque,
  computeFinanceiro,
  computeFunil,
  computeProducao,
  salesBase,
  stockAt,
  windowOf,
  type RawData,
  type RawOrder,
} from "@/lib/bi/metrics";
import { buildReport, comparisonPeriod } from "@/lib/bi/report";
import type { BiConfig, BiSettings, KpiDefinition } from "@/lib/bi/types";

const settings: BiSettings = {
  healthGreenMin: 80,
  healthYellowMin: 60,
  pointsGreen: 100,
  pointsYellow: 70,
  pointsRed: 25,
  updatedAt: "",
};

function kpi(partial: Partial<KpiDefinition>): KpiDefinition {
  return {
    key: "k",
    dashboardKey: "vendas",
    name: "KPI",
    description: "",
    unit: "count",
    kpiType: "higher_better",
    target: null,
    greenLimit: null,
    yellowLimit: null,
    redLimit: null,
    rangeMin: null,
    rangeMax: null,
    weight: 1,
    criticality: "media",
    frequency: "diaria",
    scalesWithPeriod: false,
    paramValue: null,
    paramLabel: "",
    position: 0,
    active: true,
    updatedAt: "",
    ...partial,
  };
}

describe("classificação: maior melhor (regra geral pela meta)", () => {
  const def = kpi({ target: 1000 });
  it(">= 100% da meta é verde", () => expect(classify(def, 1000, 30).status).toBe("green"));
  it("70% a 99% é amarelo", () => {
    expect(classify(def, 700, 30).status).toBe("yellow");
    expect(classify(def, 990, 30).status).toBe("yellow");
  });
  it("< 70% é vermelho", () => expect(classify(def, 699, 30).status).toBe("red"));
  it("calcula o atingimento", () => expect(classify(def, 850, 30).attainment).toBe(85));
  it("sem valor é cinza", () => expect(classify(def, null, 30).status).toBe("gray"));
});

describe("classificação: menor melhor (regra geral pela meta)", () => {
  const def = kpi({ kpiType: "lower_better", target: 10 });
  it("<= meta é verde", () => expect(classify(def, 10, 30).status).toBe("green"));
  it("<= 130% é amarelo", () => expect(classify(def, 13, 30).status).toBe("yellow"));
  it("> 130% é vermelho", () => expect(classify(def, 13.1, 30).status).toBe("red"));
});

describe("classificação: faixa ideal", () => {
  // Cobertura: >= 14 verde, 7 a 13 amarelo, < 7 vermelho.
  const def = kpi({ kpiType: "range", unit: "days", rangeMin: 14, rangeMax: 60, yellowLimit: 50, redLimit: 75 });
  it("dentro da faixa é verde", () => expect(classify(def, 20, 30).status).toBe("green"));
  it("próximo do limite é amarelo", () => {
    expect(classify(def, 7, 30).status).toBe("yellow");
    expect(classify(def, 13, 30).status).toBe("yellow");
  });
  it("fora da faixa é vermelho", () => expect(classify(def, 6.9, 30).status).toBe("red"));
  it("estoque excessivo também sai da faixa", () => expect(classify(def, 120, 30).status).toBe("red"));
});

describe("limites específicos do pedido", () => {
  it("margem: >=40 verde, 25–39 amarelo, <25 vermelho", () => {
    const def = kpi({ unit: "percent", target: 40, greenLimit: 40, yellowLimit: 25, redLimit: 15 });
    expect(classify(def, 40, 30).status).toBe("green");
    expect(classify(def, 25, 30).status).toBe("yellow");
    expect(classify(def, 24.9, 30).status).toBe("red");
    expect(classify(def, 10, 30).critical).toBe(true);
  });
  it("recompra: >=25 verde, 10–24 amarelo, <10 vermelho", () => {
    const def = kpi({ unit: "percent", target: 25, greenLimit: 25, yellowLimit: 10 });
    expect(classify(def, 25, 30).status).toBe("green");
    expect(classify(def, 10, 30).status).toBe("yellow");
    expect(classify(def, 9, 30).status).toBe("red");
  });
  it("conversão: >=3 verde, 1,5–2,9 amarelo, <1,5 vermelho", () => {
    const def = kpi({ unit: "percent", target: 3, greenLimit: 3, yellowLimit: 1.5 });
    expect(classify(def, 3, 30).status).toBe("green");
    expect(classify(def, 1.5, 30).status).toBe("yellow");
    expect(classify(def, 1.4, 30).status).toBe("red");
  });
  it("abandono: <50 verde, 50–70 amarelo, >70 vermelho", () => {
    const def = kpi({ kpiType: "lower_better", unit: "percent", target: 50, greenLimit: 49.99, yellowLimit: 70 });
    expect(classify(def, 45, 30).status).toBe("green");
    expect(classify(def, 60, 30).status).toBe("yellow");
    expect(classify(def, 71, 30).status).toBe("red");
  });
  it("satisfação: >=4,5 verde, 3,5–4,4 amarelo, <3,5 vermelho", () => {
    const def = kpi({ unit: "score", target: 4.5, greenLimit: 4.5, yellowLimit: 3.5 });
    expect(classify(def, 4.6, 30).status).toBe("green");
    expect(classify(def, 4.0, 30).status).toBe("yellow");
    expect(classify(def, 3.4, 30).status).toBe("red");
  });
});

describe("meta mensal proporcional ao período", () => {
  it("escala meta e limites pelos dias do filtro", () => {
    const def = kpi({ target: 3000, scalesWithPeriod: true });
    expect(effectiveLimits(def, 15).target).toBe(1500);
    expect(classify(def, 1500, 15).status).toBe("green");
    expect(classify(def, 1500, 30).status).toBe("red");
  });
});

describe("Health Score", () => {
  it("média ponderada ignorando cinzas e pesos zero", () => {
    expect(weightedScore([{ score: 100, weight: 3 }, { score: 25, weight: 1 }, { score: null, weight: 5 }])).toBe(81.3);
    expect(weightedScore([{ score: null, weight: 1 }])).toBeNull();
  });
  it("classificação 80/60 e cinza sem dados", () => {
    expect(scoreStatus(80, settings)).toBe("green");
    expect(scoreStatus(79.9, settings)).toBe("yellow");
    expect(scoreStatus(60, settings)).toBe("yellow");
    expect(scoreStatus(59, settings)).toBe("red");
    expect(scoreStatus(null, settings)).toBe("gray");
  });
  it("prioridade combina cor, criticidade e nível crítico", () => {
    expect(priorityOf("red", "critica", true)).toBe("Crítica");
    expect(priorityOf("red", "alta", false)).toBe("Alta");
    expect(priorityOf("yellow", "media", false)).toBe("Média");
    expect(priorityOf("yellow", "baixa", false)).toBe("Baixa");
  });
  it("tendência por regressão", () => {
    expect(trendOf([1, 2, 3, 4, 5], "higher_better", null)).toMatchObject({ direction: "up", good: true });
    expect(trendOf([5, 4, 3, 2, 1], "lower_better", null)).toMatchObject({ direction: "down", good: true });
    expect(trendOf([3, 3, 3], "higher_better", null).direction).toBe("flat");
  });
});

// -----------------------------------------------------------------------------
// Métricas sobre dados de exemplo
// -----------------------------------------------------------------------------

const NOW = Date.parse("2026-11-30T15:00:00-03:00");
const at = (day: string, hour = 12) => new Date(Date.parse(`${day}T${String(hour).padStart(2, "0")}:00:00-03:00`)).toISOString();

function order(p: Partial<RawOrder> & { id: string }): RawOrder {
  return {
    number: `PA-${p.id}`,
    status: "delivered",
    paymentMethod: "pix",
    customerId: null,
    customerEmail: `${p.id}@x.com`,
    customerName: "Cliente",
    total: 100,
    createdAt: p.paidAt ?? at("2026-11-10"),
    paidAt: at("2026-11-10"),
    cancelledAt: null,
    refunded: 0,
    fees: 0,
    completedAt: null,
    ...p,
  };
}

function raw(partial: Partial<RawData>): RawData {
  return {
    orders: [],
    items: [],
    products: [],
    movements: [],
    events: [],
    tickets: [],
    productionDays: 5,
    categories: [],
    ...partial,
  };
}

const scope = { paymentMethod: "all", categoryId: null };
const nov = windowOf("2026-11-01", "2026-11-30", NOW);
const oct = windowOf("2026-10-02", "2026-10-31", NOW);

describe("vendas", () => {
  const data = raw({
    orders: [
      order({ id: "1", total: 200, paidAt: at("2026-11-05") }),
      order({ id: "2", total: 100, paidAt: at("2026-11-06"), status: "refunded", refunded: 100 }),
      order({ id: "3", total: 50, paidAt: null, status: "expired", createdAt: at("2026-11-07") }),
      order({ id: "4", total: 80, paidAt: at("2026-10-15") }),
    ],
  });
  it("receita líquida desconta reembolsos e conta só pedidos válidos", () => {
    const s = salesBase(data, scope, nov);
    expect(s.gross).toBe(300);
    expect(s.net).toBe(200);
    expect(s.paidCount).toBe(1);
    expect(s.ticket).toBe(200);
    expect(s.voidedCount).toBe(2);
  });
  it("filtra por forma de pagamento", () => {
    expect(salesBase(data, { paymentMethod: "credit_card", categoryId: null }, nov).net).toBe(0);
  });
});

describe("diagnóstico de vendas", () => {
  it("decompõe a variação da receita e a soma dos impactos fecha com o total", () => {
    const d = diagnoseSales(
      { net: 1200, orders: 8, voidedCount: 0, voidedValue: 0, refunds: 0 },
      { net: 1500, orders: 10, voidedCount: 0, voidedValue: 0, refunds: 0 },
      { visitors: 400 },
      { visitors: 500 },
    );
    const total = d.factors.reduce((s, f) => s + f.impact, 0);
    expect(Math.round(total)).toBe(-300);
    expect(d.headline).toContain("caiu 20%");
    expect(d.factors.map((f) => f.factor)).toEqual(["Visitantes", "Conversão", "Ticket médio"]);
  });
});

describe("financeiro", () => {
  it("custos = mercadoria + taxas; sem preço de custo fica sem dados", () => {
    const base = {
      orders: [order({ id: "1", total: 200, fees: 10, paidAt: at("2026-11-05") })],
      items: [{ orderId: "1", productId: 1, name: "Tábua", quantity: 2, total: 200 }],
    };
    const withCost = computeFinanceiro(
      raw({ ...base, products: [{ id: 1, name: "Tábua", categoryId: null, category: "", price: 100, costPrice: 40, stock: 5, lowStockThreshold: 1, trackStock: true, published: true }] }),
      scope,
      nov,
    );
    expect(withCost.values["fin_custos"]).toBe(90);
    expect(withCost.values["fin_lucro_bruto"]).toBe(110);
    expect(withCost.values["fin_margem"]).toBe(55);
    const noCost = computeFinanceiro(
      raw({ ...base, orders: [order({ id: "1", total: 200, fees: 0, paidAt: at("2026-11-05") })], products: [{ id: 1, name: "Tábua", categoryId: null, category: "", price: 100, costPrice: null, stock: 5, lowStockThreshold: 1, trackStock: true, published: true }] }),
      scope,
      nov,
    );
    expect(noCost.values["fin_margem"]).toBeNull();
  });
});

describe("estoque", () => {
  const product = { id: 1, name: "Copo", categoryId: null, category: "", price: 50, costPrice: 20, stock: 6, lowStockThreshold: 2, trackStock: true, published: true };
  it("cobertura = saldo ÷ venda média diária; produto crítico abaixo de 7 dias", () => {
    const data = raw({
      products: [product, { ...product, id: 2, name: "Garrafa", stock: 0 }],
      orders: [order({ id: "1", paidAt: at("2026-11-20") })],
      items: [{ orderId: "1", productId: 1, name: "Copo", quantity: 30, total: 100 }],
    });
    const c = computeEstoque(data, scope, nov, { est_cobertura: 30, est_criticos: 7 });
    expect(c.values["est_cobertura"]).toBe(6);
    expect(c.values["est_criticos"]).toBe(1);
    expect(c.values["est_zerados"]).toBe(1);
    expect(c.values["est_valor"]).toBe(120);
  });
  it("reconstrói o saldo passado pelas movimentações", () => {
    const data = raw({
      products: [product],
      movements: [{ productId: 1, quantity: -4, balanceAfter: 6, createdAt: at("2026-11-15") }],
    });
    expect(stockAt(data, Date.parse(at("2026-11-01"))).get(1)).toBe(10);
    expect(stockAt(data, NOW).get(1)).toBe(6);
  });
});

describe("clientes", () => {
  it("novos, recompra e inativos pelo e-mail", () => {
    const data = raw({
      orders: [
        order({ id: "a1", customerEmail: "a@x.com", paidAt: at("2026-06-01") }),
        order({ id: "a2", customerEmail: "a@x.com", paidAt: at("2026-11-10") }),
        order({ id: "b1", customerEmail: "b@x.com", paidAt: at("2026-11-12") }),
        order({ id: "c1", customerEmail: "c@x.com", paidAt: at("2026-03-01") }),
      ],
    });
    const c = computeClientes(data, scope, nov, { cli_ativos: 90, cli_inativos: 90 });
    expect(c.values["cli_novos"]).toBe(1);
    expect(c.values["cli_recompra"]).toBe(50);
    expect(c.values["cli_ativos"]).toBe(2);
    expect(c.values["cli_inativos"]).toBeCloseTo(33.3, 1);
  });
});

describe("funil", () => {
  it("sem eventos os KPIs de navegação ficam sem dados (nada fictício)", () => {
    const f = computeFunil(raw({ orders: [order({ id: "1", paidAt: at("2026-11-05") })] }), scope, nov, oct);
    expect(f.values["fun_visitantes"]).toBeNull();
    expect(f.values["fun_conversao"]).toBeNull();
    expect(f.values["fun_compras"]).toBe(1);
  });
  it("conversão e abandono a partir de sessões reais", () => {
    const events = [
      ...Array.from({ length: 50 }, (_, i) => ({ sessionId: `sessao-${i}000`, event: "page_view", createdAt: at("2026-11-05") })),
      ...Array.from({ length: 4 }, (_, i) => ({ sessionId: `sessao-${i}000`, event: "add_to_cart", createdAt: at("2026-11-05") })),
    ];
    const f = computeFunil(raw({ events, orders: [order({ id: "1", paidAt: at("2026-11-05") })] }), scope, nov, oct);
    expect(f.values["fun_visitantes"]).toBe(50);
    expect(f.values["fun_conversao"]).toBe(2);
    expect(f.values["fun_abandono"]).toBe(75);
  });
});

describe("produção", () => {
  it("fila, atrasados e no prazo pelo prazo de produção", () => {
    const data = raw({
      productionDays: 5,
      orders: [
        order({ id: "1", status: "in_production", paidAt: at("2026-11-20"), completedAt: null }),
        order({ id: "2", status: "paid", paidAt: at("2026-11-28"), completedAt: null }),
        order({ id: "3", paidAt: at("2026-11-01"), completedAt: at("2026-11-04") }),
        order({ id: "4", paidAt: at("2026-11-01"), completedAt: at("2026-11-10") }),
      ],
    });
    const p = computeProducao(data, scope, nov, {});
    expect(p.values["pro_em_producao"]).toBe(2);
    expect(p.values["pro_atrasados"]).toBe(1);
    expect(p.values["pro_no_prazo"]).toBe(50);
    expect(p.values["pro_tempo_medio"]).toBe(6);
  });
});

describe("relatório completo", () => {
  it("período anterior com o mesmo número de dias", () => {
    expect(comparisonPeriod("2026-11-01", "2026-11-30", "previous")).toMatchObject({
      days: 30,
      previousFrom: "2026-10-02",
      previousTo: "2026-10-31",
    });
    expect(comparisonPeriod("2026-11-01", "2026-11-30", "year")).toMatchObject({
      previousFrom: "2025-11-01",
      previousTo: "2025-11-30",
    });
  });

  it("gera Health Score, cinza para painéis sem dados e recomendações para vermelhos", () => {
    const config: BiConfig = {
      settings,
      dashboards: [
        { key: "vendas", name: "Vendas", description: "", weight: 20, position: 1, active: true, updatedAt: "" },
        { key: "atendimento", name: "Atendimento", description: "", weight: 5, position: 8, active: true, updatedAt: "" },
      ],
      kpis: [
        kpi({ key: "vendas_receita_liquida", dashboardKey: "vendas", unit: "currency", target: 1000, scalesWithPeriod: true, criticality: "alta" }),
        kpi({ key: "vendas_pedidos_pagos", dashboardKey: "vendas", target: 5 }),
        kpi({ key: "at_satisfacao", dashboardKey: "atendimento", unit: "score", target: 4.5, greenLimit: 4.5, yellowLimit: 3.5 }),
      ],
    };
    const data = raw({ orders: [order({ id: "1", total: 300, paidAt: at("2026-11-05") })] });
    const report = buildReport(
      config,
      data,
      { from: "2026-11-01", to: "2026-11-30", compare: "previous", paymentMethod: "all", categoryId: null, dashboard: null },
      NOW,
    );
    const vendas = report.dashboards.find((d) => d.key === "vendas")!;
    expect(vendas.kpis.map((k) => k.status)).toEqual(["red", "red"]);
    expect(vendas.score).toBe(25);
    expect(report.dashboards.find((d) => d.key === "atendimento")!.status).toBe("gray");
    expect(report.health.score).toBe(25);
    expect(report.health.status).toBe("red");
    expect(report.recommendations[0]).toMatchObject({ kpiKey: "vendas_receita_liquida", priority: "Crítica" });
    expect(report.dataNotes.length).toBeGreaterThan(0);
  });
});
