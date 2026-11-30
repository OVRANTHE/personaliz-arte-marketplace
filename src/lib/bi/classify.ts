import type {
  BiSettings,
  Criticality,
  KpiDefinition,
  Limits,
  Priority,
  Status,
  Trend,
} from "./types";

// Regras de classificação dos KPIs. Todos os números de meta/limite vêm da
// definição do KPI (banco). Quando um limite não foi configurado, ele é
// derivado da meta pelas regras gerais do tipo:
//   Maior melhor: verde >= 100% da meta, amarelo >= 70%, crítico < 40%.
//   Menor melhor: verde <= meta, amarelo <= 130%, crítico > 160%.
//   Faixa ideal : verde dentro da faixa; amarelo até X% fora (yellow_limit,
//                 padrão 20%); crítico além de Y% (red_limit, padrão 50%).

const DEFAULT_RANGE_YELLOW_PCT = 20;
const DEFAULT_RANGE_RED_PCT = 50;

const scale = (value: number | null, factor: number) => (value == null ? null : value * factor);

/** Fator para metas mensais em períodos de N dias. */
export function periodFactor(def: Pick<KpiDefinition, "scalesWithPeriod">, days: number) {
  return def.scalesWithPeriod ? days / 30 : 1;
}

/** Limites efetivos do KPI para o período. */
export function effectiveLimits(def: KpiDefinition, days: number): { target: number | null; limits: Limits } {
  const f = periodFactor(def, days);
  const target = scale(def.target, f);
  if (def.kpiType === "range") {
    return {
      target,
      limits: {
        green: null,
        yellow: def.yellowLimit ?? DEFAULT_RANGE_YELLOW_PCT,
        red: def.redLimit ?? DEFAULT_RANGE_RED_PCT,
        rangeMin: scale(def.rangeMin, f),
        rangeMax: scale(def.rangeMax, f),
      },
    };
  }
  const higher = def.kpiType === "higher_better";
  const green = scale(def.greenLimit, f) ?? target;
  const yellow = scale(def.yellowLimit, f) ?? (target == null ? null : target * (higher ? 0.7 : 1.3));
  const red = scale(def.redLimit, f) ?? (target == null ? null : target * (higher ? 0.4 : 1.6));
  return { target, limits: { green, yellow, red, rangeMin: null, rangeMax: null } };
}

export type Classification = {
  status: Status;
  /** Além do nível crítico (red_limit): prioridade máxima. */
  critical: boolean;
  /** Percentual de atingimento da meta (100 = na meta). */
  attainment: number | null;
};

export function classify(def: KpiDefinition, value: number | null, days: number): Classification {
  if (value == null || !Number.isFinite(value)) return { status: "gray", critical: false, attainment: null };
  const { target, limits } = effectiveLimits(def, days);

  if (def.kpiType === "range") {
    const { rangeMin: min, rangeMax: max } = limits;
    if (min == null && max == null) return { status: "gray", critical: false, attainment: null };
    const yellowPct = (limits.yellow ?? DEFAULT_RANGE_YELLOW_PCT) / 100;
    const redPct = (limits.red ?? DEFAULT_RANGE_RED_PCT) / 100;
    if ((min == null || value >= min) && (max == null || value <= max)) {
      return { status: "green", critical: false, attainment: 100 };
    }
    const below = min != null && value < min;
    const edge = below ? min : max!;
    const yellowEdge = below ? edge * (1 - yellowPct) : edge * (1 + yellowPct);
    const redEdge = below ? edge * (1 - redPct) : edge * (1 + redPct);
    const inYellow = below ? value >= yellowEdge : value <= yellowEdge;
    const critical = below ? value < redEdge : value > redEdge;
    const attainment = below ? (edge === 0 ? 0 : (value / edge) * 100) : value === 0 ? 0 : (edge / value) * 100;
    return { status: inYellow ? "yellow" : "red", critical, attainment: round(attainment, 1) };
  }

  const { green, yellow, red } = limits;
  if (green == null) return { status: "gray", critical: false, attainment: null };
  const higher = def.kpiType === "higher_better";
  let status: Status;
  if (higher) status = value >= green ? "green" : yellow != null && value >= yellow ? "yellow" : "red";
  else status = value <= green ? "green" : yellow != null && value <= yellow ? "yellow" : "red";
  const critical = status === "red" && red != null && (higher ? value < red : value > red);

  const reference = target ?? green;
  let attainment: number | null = null;
  if (higher) attainment = reference > 0 ? (value / reference) * 100 : value >= reference ? 100 : 0;
  else if (value <= 0) attainment = 100;
  else attainment = reference > 0 ? (reference / value) * 100 : 0;
  return { status, critical, attainment: round(Math.min(attainment, 999), 1) };
}

export function statusPoints(status: Status, settings: BiSettings): number | null {
  if (status === "green") return settings.pointsGreen;
  if (status === "yellow") return settings.pointsYellow;
  if (status === "red") return settings.pointsRed;
  return null;
}

/** Média ponderada; itens sem pontuação (cinza) ou com peso 0 ficam de fora. */
export function weightedScore(items: { score: number | null; weight: number }[]): number | null {
  let total = 0;
  let weights = 0;
  for (const item of items) {
    if (item.score == null || !(item.weight > 0)) continue;
    total += item.score * item.weight;
    weights += item.weight;
  }
  return weights > 0 ? round(total / weights, 1) : null;
}

export function scoreStatus(score: number | null, settings: BiSettings): Status {
  if (score == null) return "gray";
  if (score >= settings.healthGreenMin) return "green";
  if (score >= settings.healthYellowMin) return "yellow";
  return "red";
}

/** Tendência pela regressão linear da série do período (variação relativa). */
export function trendOf(series: number[], kpiType: KpiDefinition["kpiType"], fallbackDeltaPct: number | null): Trend {
  let direction: Trend["direction"] = null;
  const clean = series.filter((v) => Number.isFinite(v));
  if (clean.length >= 3) {
    const n = clean.length;
    const meanX = (n - 1) / 2;
    const meanY = clean.reduce((a, b) => a + b, 0) / n;
    let num = 0;
    let den = 0;
    clean.forEach((y, x) => {
      num += (x - meanX) * (y - meanY);
      den += (x - meanX) ** 2;
    });
    const slope = den ? num / den : 0;
    const relative = meanY !== 0 ? (slope * (n - 1)) / Math.abs(meanY) : slope === 0 ? 0 : Math.sign(slope);
    direction = relative > 0.05 ? "up" : relative < -0.05 ? "down" : "flat";
  } else if (fallbackDeltaPct != null) {
    direction = fallbackDeltaPct > 5 ? "up" : fallbackDeltaPct < -5 ? "down" : "flat";
  }
  let good: boolean | null = null;
  if (direction && direction !== "flat" && kpiType !== "range") {
    good = (direction === "up") === (kpiType === "higher_better");
  } else if (direction === "flat") good = null;
  return { direction, good, series: clean };
}

const criticalityRank: Record<Criticality, number> = { baixa: 0, media: 1, alta: 2, critica: 3 };

export function priorityOf(status: Status, criticality: Criticality, critical: boolean): Priority {
  const score = (status === "red" ? 2 : status === "yellow" ? 1 : 0) + criticalityRank[criticality] + (critical ? 2 : 0);
  if (score >= 6) return "Crítica";
  if (score >= 4) return "Alta";
  if (score >= 2) return "Média";
  return "Baixa";
}

export const priorityRank: Record<Priority, number> = { Crítica: 0, Alta: 1, Média: 2, Baixa: 3 };

export function variation(current: number | null, previous: number | null) {
  if (current == null || previous == null) return { delta: null, deltaPct: null };
  const delta = current - previous;
  const deltaPct = previous !== 0 ? (delta / Math.abs(previous)) * 100 : current === 0 ? 0 : null;
  return { delta: round(delta, 4), deltaPct: deltaPct == null ? null : round(deltaPct, 1) };
}

export function round(value: number, digits = 2) {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}
