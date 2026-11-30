import { diagnoseFinance, diagnoseFunnel, diagnoseGeneric, diagnoseSales, kpiAction, kpiDiagnosis, kpiEvidence, kpiProblem } from "./advice";
import {
  classify,
  effectiveLimits,
  priorityOf,
  priorityRank,
  scoreStatus,
  statusPoints,
  trendOf,
  variation,
  weightedScore,
} from "./classify";
import { computeDashboard, windowOf, type Computed, type ComputeInput, type RawData } from "./metrics";
import {
  DASHBOARD_KEYS,
  frequencyRefreshMs,
  type BiConfig,
  type BiFilters,
  type BiPeriod,
  type BiReport,
  type DashboardKey,
  type DashboardResult,
  type Diagnosis,
  type KpiResult,
  type Recommendation,
} from "./types";

// Monta o relatório de BI: calcula cada painel no período atual e no de
// comparação, classifica os KPIs pelas regras do banco, calcula notas dos
// painéis e o Health Score global, e gera diagnósticos e recomendações.

const DAY = 86_400_000;

function isoDay(ms: number) {
  return new Date(ms - 3 * 3_600_000).toISOString().slice(0, 10);
}

export function comparisonPeriod(from: string, to: string, compare: "previous" | "year"): BiPeriod {
  const start = Date.parse(`${from}T12:00:00-03:00`);
  const end = Date.parse(`${to}T12:00:00-03:00`);
  const days = Math.round((end - start) / DAY) + 1;
  if (compare === "year") {
    const shift = (iso: string) => {
      const [y, m, d] = iso.split("-").map(Number);
      const date = new Date(Date.UTC(y! - 1, m! - 1, Math.min(d!, m === 2 && d === 29 ? 28 : d!)));
      return date.toISOString().slice(0, 10);
    };
    return { from, to, days, previousFrom: shift(from), previousTo: shift(to), compare };
  }
  return {
    from,
    to,
    days,
    previousFrom: isoDay(start - days * DAY + 3 * 3_600_000),
    previousTo: isoDay(start - DAY + 3 * 3_600_000),
    compare,
  };
}

const dashboardLabel: Record<DashboardKey, string> = {
  vendas: "vendas",
  financeiro: "financeiro",
  estoque: "estoque",
  produtos: "produtos",
  clientes: "clientes",
  funil: "funil",
  producao: "produção",
  atendimento: "atendimento",
};

export function buildReport(config: BiConfig, raw: RawData, filters: BiFilters, now: number): BiReport {
  const period = comparisonPeriod(filters.from, filters.to, filters.compare);
  const current = windowOf(period.from, period.to, now);
  const previous = windowOf(period.previousFrom, period.previousTo, now);
  const params: Record<string, number | null> = {};
  for (const k of config.kpis) params[k.key] = k.paramValue;

  const revenueDef = config.kpis.find((k) => k.key === "vendas_receita_liquida");
  const revenueTarget = (days: number) =>
    revenueDef ? effectiveLimits(revenueDef, days).target : null;
  const input: ComputeInput = {
    raw,
    scope: { paymentMethod: filters.paymentMethod, categoryId: filters.categoryId },
    current,
    previous,
    params,
    revenueTargets: { current: revenueTarget(current.days), previous: revenueTarget(previous.days) },
  };

  const dashDefs = new Map(config.dashboards.map((d) => [d.key, d]));
  const computedCur = new Map<DashboardKey, Computed>();
  const computedPrev = new Map<DashboardKey, Computed>();
  for (const key of DASHBOARD_KEYS) {
    computedCur.set(key, computeDashboard(key, input, "current"));
    computedPrev.set(key, computeDashboard(key, input, "previous"));
  }

  const dashboards: DashboardResult[] = [];
  for (const key of DASHBOARD_KEYS) {
    const def = dashDefs.get(key);
    if (!def) continue;
    const cur = computedCur.get(key)!;
    const prev = computedPrev.get(key)!;
    const defs = config.kpis
      .filter((k) => k.dashboardKey === key && k.active)
      .sort((a, b) => a.position - b.position);

    const kpis: KpiResult[] = defs.map((d) => {
      const value = cur.values[d.key] ?? null;
      const before = prev.values[d.key] ?? null;
      const { target, limits } = effectiveLimits(d, current.days);
      const c = classify(d, value, current.days);
      const v = variation(value, before);
      const result: KpiResult = {
        key: d.key,
        name: d.name,
        description: d.description,
        unit: d.unit,
        kpiType: d.kpiType,
        criticality: d.criticality,
        frequency: d.frequency,
        weight: d.weight,
        value,
        previous: before,
        delta: v.delta,
        deltaPct: v.deltaPct,
        target,
        limits,
        status: c.status,
        critical: c.critical,
        attainment: c.attainment,
        trend: trendOf(cur.series[d.key] ?? [], d.kpiType, v.deltaPct),
        detail: cur.detail[d.key] ?? "",
        diagnosis: "",
        recommendation: null,
        drillId: cur.drillFor[d.key] ?? null,
      };
      result.diagnosis = kpiDiagnosis(result);
      if (result.status === "yellow" || result.status === "red") {
        result.recommendation = {
          kpiKey: d.key,
          kpiName: d.name,
          dashboardKey: key,
          dashboardName: def.name,
          status: result.status,
          problem: kpiProblem(result),
          evidence: kpiEvidence(result),
          priority: priorityOf(result.status, d.criticality, result.critical),
          action: kpiAction(result, cur.ctx),
        };
      }
      return result;
    });

    const score = weightedScore(
      kpis.map((k) => ({ score: statusPoints(k.status, config.settings), weight: k.weight })),
    );
    let diagnosis: Diagnosis;
    if (key === "vendas") {
      diagnosis = diagnoseSales(cur.ctx, prev.ctx, computedCur.get("funil")!.ctx, computedPrev.get("funil")!.ctx);
    } else if (key === "financeiro") {
      diagnosis = diagnoseFinance(cur.ctx, prev.ctx);
    } else if (key === "funil") {
      diagnosis = diagnoseFunnel(kpis, cur.ctx, prev.ctx);
    } else {
      diagnosis = diagnoseGeneric(kpis, dashboardLabel[key]);
    }
    const refreshes = defs
      .map((d) => frequencyRefreshMs[d.frequency])
      .filter((v): v is number => v != null);

    dashboards.push({
      key,
      name: def.name,
      description: def.description,
      weight: def.active ? def.weight : 0,
      score,
      status: scoreStatus(score, config.settings),
      kpis,
      diagnosis,
      recommendations: sortRecommendations(kpis.flatMap((k) => (k.recommendation ? [k.recommendation] : []))),
      charts: cur.charts,
      drill: cur.drill,
      refreshMs: refreshes.length ? Math.min(...refreshes) : null,
    });
  }

  const healthScore = weightedScore(dashboards.map((d) => ({ score: d.score, weight: d.weight })));
  const dataNotes: string[] = [];
  if (!raw.events.length) dataNotes.push("Funil: nenhum evento de navegação registrado ainda (a captura começa com esta versão).");
  if (!raw.tickets.length) dataNotes.push("Atendimento: nenhum atendimento registrado. Cadastre em Atendimentos para medir.");
  if (!raw.products.some((p) => p.costPrice != null))
    dataNotes.push("Financeiro: nenhum produto tem preço de custo cadastrado; lucro e margem ficam sem dados.");

  return {
    generatedAt: new Date(now).toISOString(),
    period,
    health: {
      score: healthScore,
      status: scoreStatus(healthScore, config.settings),
      dashboards: dashboards.map((d) => ({ key: d.key, name: d.name, weight: d.weight, score: d.score, status: d.status })),
    },
    dashboards,
    recommendations: sortRecommendations(dashboards.flatMap((d) => d.recommendations)),
    dataNotes,
    categories: raw.categories,
  };
}

export function sortRecommendations(list: Recommendation[]) {
  return [...list].sort(
    (a, b) => priorityRank[a.priority] - priorityRank[b.priority] || (a.status === "red" ? -1 : 1) - (b.status === "red" ? -1 : 1),
  );
}

/** Versão enxuta para a visão geral (sem gráficos e tabelas de drill-down). */
export function slimReport(report: BiReport): BiReport {
  return {
    ...report,
    dashboards: report.dashboards.map((d) => ({ ...d, charts: [], drill: [] })),
  };
}
