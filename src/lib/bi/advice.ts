import { round } from "./classify";
import { brl } from "./metrics";
import type { Diagnosis, DiagnosisFactor, KpiResult, KpiUnit } from "./types";

// Diagnóstico e recomendações automáticas. Os textos explicam os números
// calculados (nada inventado): cada frase usa os valores do período atual e do
// período de comparação.

export function formatValue(value: number | null, unit: KpiUnit): string {
  if (value == null) return "sem dados";
  const n = (v: number, d = 1) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: d }).format(v);
  switch (unit) {
    case "currency":
      return brl(value);
    case "percent":
      return `${n(value)}%`;
    case "days":
      return `${n(value)} dia(s)`;
    case "hours":
      return `${n(value)} h`;
    case "score":
      return n(value, 2);
    default:
      return n(value, 0);
  }
}

const signedPct = (v: number | null) =>
  v == null ? "sem base de comparação" : `${v > 0 ? "+" : ""}${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(v)}%`;

const change = (a: number | null, b: number | null) =>
  a == null || b == null ? null : b !== 0 ? round(((a - b) / Math.abs(b)) * 100, 1) : a === 0 ? 0 : null;

type Ctx = Record<string, number | null>;

// -----------------------------------------------------------------------------
// Ações recomendadas por KPI (aplicadas quando o KPI está amarelo/vermelho)
// -----------------------------------------------------------------------------

const ACTIONS: Record<string, (k: KpiResult, c: Ctx) => string> = {
  vendas_receita_liquida: (_k, c) =>
    `Ataque o fator que mais pesou na queda (veja o diagnóstico de Vendas). ${c["voidedCount"] ? `Recupere os ${c["voidedCount"]} pedido(s) cancelados/expirados com contato ativo e reenvio do PIX. ` : ""}Programe uma campanha para a base ativa e destaque os produtos campeões na home.`,
  vendas_pedidos_pagos: () =>
    "Aumente o tráfego qualificado (Instagram/WhatsApp para a base) e reduza fricção no checkout: lembrete de PIX pendente e prazo de reserva adequado.",
  vendas_ticket_medio: () =>
    "Crie kits e combos (ex.: tábua + faca personalizada), frete grátis a partir de um valor acima do ticket atual e sugestões de complemento no carrinho.",
  vendas_meta_atingida: (k) =>
    `Faltam ${formatValue(Math.max((k.target ?? 0) - (k.value ?? 0), 0), "percent")} da meta. Concentre esforço nos dias restantes do período com ofertas para clientes recorrentes e acompanhamento diário da receita.`,
  vendas_cancelamento: () =>
    "Revise o prazo de expiração do PIX, envie lembrete antes de expirar e verifique recusas de cartão no Mercado Pago (motivos mais frequentes).",
  fin_receita: () => "Veja o diagnóstico de Vendas: a receita financeira segue a receita líquida de vendas.",
  fin_custos: (_k, c) =>
    `Negocie insumos dos produtos de maior volume${c["fees"] ? ` e avalie o mix PIX × cartão (taxas de ${brl(c["fees"] ?? 0)} no período)` : ""}. Confira se os preços de custo estão atualizados no cadastro.`,
  fin_lucro_bruto: () => "Combine ajuste de preço nos itens de menor margem com redução de custo dos campeões de venda.",
  fin_margem: (_k, c) =>
    `${c["uncostedShare"] ? `Cadastre o preço de custo dos produtos (${c["uncostedShare"]}% da receita está sem custo). ` : ""}Reprecifique os produtos com margem abaixo da meta (tabela "Rentabilidade por produto") e incentive o PIX, que tem taxa menor.`,
  est_valor: (k) =>
    (k.value ?? 0) > (k.limits.rangeMax ?? Infinity)
      ? "Capital parado em estoque: reduza compras dos itens com cobertura alta e faça promoção dos parados."
      : "Estoque abaixo do necessário: planeje reposição dos itens de maior giro.",
  est_cobertura: (k) =>
    (k.value ?? 0) < (k.limits.rangeMin ?? 0)
      ? "Cobertura curta: faça pedido de reposição dos produtos da lista de menor cobertura antes que zerem."
      : "Cobertura alta: suspenda compras dos itens com mais dias de estoque e use-os em campanhas.",
  est_criticos: (_k, c) =>
    `Reponha os ${c["criticals"] ?? 0} produto(s) críticos (tabela "Produtos zerados ou críticos") e revise o estoque mínimo de cada um.`,
  est_zerados: (_k, c) =>
    `Reabasteça ou pause a venda dos ${c["zeros"] ?? 0} produto(s) zerados para não perder vendas nem frustrar clientes.`,
  prod_top_vendas: () => "Dê mais visibilidade ao produto líder (home, anúncios) e garanta estoque dele.",
  prod_top_faturamento: (_k, c) =>
    c["leaderShare"] != null && c["leaderShare"] > 50
      ? `Receita concentrada (${c["leaderShare"]}% em um produto): desenvolva o segundo e o terceiro produtos para reduzir risco.`
      : "Impulsione os produtos de maior faturamento com campanhas e kits.",
  prod_sem_venda: (_k, c) =>
    `Revise foto, preço e descrição dos ${c["stale"] ?? 0} produto(s) sem venda; faça promoção ou despublique os que não giram.`,
  prod_maior_margem: () => "Reajuste preços ou custos: nenhum produto atinge a margem desejada.",
  cli_ativos: () => "Reative a base com campanha de recompra (cupom com validade curta) e conteúdo de datas comemorativas.",
  cli_novos: () => "Invista em aquisição: indicação (cupom para quem indica), parcerias locais e anúncios para públicos semelhantes aos clientes atuais.",
  cli_recompra: () =>
    "Crie um fluxo pós-venda: mensagem após a entrega, pedido de avaliação e cupom de segunda compra em 30 dias.",
  cli_inativos: (_k, c) =>
    `Faça campanha de reativação para os ${c["inactive"] ?? 0} cliente(s) inativos, começando pelos de maior gasto histórico (tabela "Clientes inativos").`,
  fun_visitantes: () => "Aumente o tráfego: publique com frequência nas redes com link para os produtos e use a base de clientes (WhatsApp).",
  fun_carrinho: () => "Melhore as páginas de produto: fotos reais, prova social, preço e prazo de produção visíveis e botão de compra destacado.",
  fun_checkout: () => "Reduza abandono antes do checkout: mostre frete cedo, mantenha o carrinho salvo e simplifique o cadastro.",
  fun_compras: () => "Veja a taxa de cada etapa do funil para descobrir onde as sessões estão se perdendo.",
  fun_conversao: () => "Ataque a etapa com menor passagem (tabela do funil) e teste ofertas de primeira compra.",
  fun_abandono: () =>
    "Recupere carrinhos: lembrete de PIX pendente, frete e prazo claros antes do pagamento e parcelamento no cartão.",
  pro_em_producao: () => "Fila acima do normal: priorize pedidos mais antigos e avalie reforço temporário na produção.",
  pro_no_prazo: () => "Revise o gargalo da produção (gravação, embalagem ou insumos) e ajuste o prazo informado ao cliente se necessário.",
  pro_atrasados: (_k, c) =>
    `Priorize hoje os ${c["late"] ?? 0} pedido(s) atrasados (tabela "Fila de produção") e avise os clientes com uma nova previsão.`,
  pro_tempo_medio: () => "Padronize etapas da produção e produza em lote os itens mais pedidos para reduzir o tempo médio.",
  at_atendimentos: () => "Muitos contatos: crie respostas prontas e uma página de dúvidas (prazo, personalização, pagamento).",
  at_primeira_resposta: () => "Defina horários fixos de atendimento, respostas rápidas no WhatsApp Business e aviso automático de recebimento.",
  at_resolucao: (_k, c) =>
    `Feche os ${c["open"] ?? 0} atendimento(s) pendentes e acompanhe diariamente os abertos há mais de 24 h.`,
  at_satisfacao: (_k, c) =>
    `Ligue para os clientes com nota baixa${c["lowRatings"] ? ` (${c["lowRatings"]} no período)` : ""}, entenda o motivo e corrija a causa (produto, prazo ou atendimento).`,
};

/** Diagnóstico curto de cada KPI (o "porquê" do número). */
export function kpiDiagnosis(k: KpiResult): string {
  if (k.status === "gray") {
    return k.value == null ? "Ainda não há dados reais suficientes para calcular este indicador." : "Sem meta configurada.";
  }
  const where =
    k.kpiType === "range"
      ? k.status === "green"
        ? "dentro da faixa ideal"
        : (k.value ?? 0) < (k.limits.rangeMin ?? -Infinity)
          ? `abaixo da faixa ideal (${formatValue(k.limits.rangeMin, k.unit)})`
          : `acima da faixa ideal (${formatValue(k.limits.rangeMax, k.unit)})`
      : k.status === "green"
        ? `na meta (${formatValue(k.target ?? k.limits.green, k.unit)})`
        : `${k.kpiType === "higher_better" ? "abaixo" : "acima"} da meta (${formatValue(k.target ?? k.limits.green, k.unit)})`;
  const vs =
    k.previous == null
      ? ""
      : ` Em relação ao período de comparação: ${signedPct(k.deltaPct)} (antes ${formatValue(k.previous, k.unit)}).`;
  const trend =
    k.trend.direction === "up"
      ? " Tendência de alta no período."
      : k.trend.direction === "down"
        ? " Tendência de queda no período."
        : k.trend.direction === "flat"
          ? " Tendência estável."
          : "";
  return `${formatValue(k.value, k.unit)}, ${where}.${vs}${trend}${k.detail ? ` ${k.detail}.` : ""}`;
}

export function kpiAction(k: KpiResult, ctx: Ctx): string {
  return ACTIONS[k.key]?.(k, ctx) ?? "Investigue a causa com o drill-down do indicador e defina um responsável e um prazo.";
}

export function kpiProblem(k: KpiResult): string {
  if (k.kpiType === "range") {
    const low = (k.value ?? 0) < (k.limits.rangeMin ?? -Infinity);
    return `${k.name} ${low ? "abaixo" : "acima"} da faixa ideal`;
  }
  const bad = k.kpiType === "higher_better" ? "abaixo da meta" : "acima do limite";
  return `${k.name} ${k.status === "red" ? bad : `em atenção (${bad})`}`;
}

export function kpiEvidence(k: KpiResult): string {
  const goal =
    k.kpiType === "range"
      ? `faixa ${formatValue(k.limits.rangeMin, k.unit)} – ${formatValue(k.limits.rangeMax, k.unit)}`
      : `meta ${formatValue(k.target ?? k.limits.green, k.unit)}`;
  const att = k.attainment != null ? ` · ${round(k.attainment, 1)}% de atingimento` : "";
  const vs = k.previous != null ? ` · ${signedPct(k.deltaPct)} vs comparação` : "";
  return `Atual ${formatValue(k.value, k.unit)} · ${goal}${att}${vs}${k.critical ? " · além do nível crítico" : ""}`;
}

// -----------------------------------------------------------------------------
// Diagnóstico por painel (explica o movimento do resultado principal)
// -----------------------------------------------------------------------------

function factor(name: string, cur: string, prev: string, changePct: number | null, impact: number, total: number): DiagnosisFactor {
  return {
    factor: name,
    current: cur,
    previous: prev,
    changePct,
    impact: round(impact, 2),
    sharePct: total !== 0 ? round((impact / Math.abs(total)) * 100, 1) : null,
  };
}

function direction(delta: number) {
  return delta > 0 ? "subiu" : delta < 0 ? "caiu" : "ficou estável";
}

/** Vendas: Receita = Visitantes × Conversão × Ticket (substituição sequencial, soma exata). */
export function diagnoseSales(cur: Ctx, prev: Ctx, funnelCur: Ctx, funnelPrev: Ctx): Diagnosis {
  const r1 = cur["net"] ?? 0;
  const r0 = prev["net"] ?? 0;
  const delta = r1 - r0;
  const pctChange = change(r1, r0);
  const headline =
    r0 === 0 && r1 === 0
      ? "Sem receita no período nem no período de comparação."
      : `Receita líquida ${direction(delta)} ${pctChange == null ? "" : `${Math.abs(pctChange)}% `}(${delta >= 0 ? "+" : "−"}${brl(Math.abs(delta))}): ${brl(r0)} → ${brl(r1)}.`;
  const factors: DiagnosisFactor[] = [];
  const n1 = cur["orders"] ?? 0;
  const n0 = prev["orders"] ?? 0;
  const t1 = n1 ? r1 / n1 : 0;
  const t0 = n0 ? r0 / n0 : 0;
  const v1 = funnelCur["visitors"] ?? 0;
  const v0 = funnelPrev["visitors"] ?? 0;
  if (v1 > 0 && v0 > 0) {
    const c1 = n1 / v1;
    const c0 = n0 / v0;
    const eV = (v1 - v0) * c0 * t0;
    const eC = v1 * (c1 - c0) * t0;
    const eT = v1 * c1 * (t1 - t0);
    factors.push(
      factor("Visitantes", String(v1), String(v0), change(v1, v0), eV, delta),
      factor("Conversão", `${round(c1 * 100, 2)}%`, `${round(c0 * 100, 2)}%`, change(c1, c0), eC, delta),
      factor("Ticket médio", brl(t1), brl(t0), change(t1, t0), eT, delta),
    );
  } else {
    const eN = (n1 - n0) * t0;
    const eT = n1 * (t1 - t0);
    factors.push(
      factor("Pedidos pagos", String(n1), String(n0), change(n1, n0), eN, delta),
      factor("Ticket médio", brl(t1), brl(t0), change(t1, t0), eT, delta),
    );
  }
  const details: string[] = [];
  const main = [...factors].sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))[0];
  if (main && delta !== 0) {
    details.push(
      `Principal fator: ${main.factor.toLowerCase()} (${signedPct(main.changePct)}), impacto de ${main.impact >= 0 ? "+" : "−"}${brl(Math.abs(main.impact))}.`,
    );
  }
  const vc1 = cur["voidedCount"] ?? 0;
  const vc0 = prev["voidedCount"] ?? 0;
  if (vc1 || vc0) {
    details.push(
      `Cancelados/expirados/estornados: ${vc1} pedido(s) (${brl(cur["voidedValue"] ?? 0)}) contra ${vc0} (${brl(prev["voidedValue"] ?? 0)}) na comparação.`,
    );
  }
  if ((cur["refunds"] ?? 0) > 0) details.push(`Reembolsos descontados da receita: ${brl(cur["refunds"] ?? 0)}.`);
  if (!(v1 > 0 && v0 > 0)) {
    details.push("Sem eventos de visita nos dois períodos: a análise usa pedidos × ticket médio.");
  }
  return { headline, details, factors };
}

/** Financeiro: Lucro = Receita − Mercadoria − Taxas. */
export function diagnoseFinance(cur: Ctx, prev: Ctx): Diagnosis {
  if (cur["profit"] == null) {
    return {
      headline: "Lucro e margem não podem ser calculados: nenhum produto vendido tem preço de custo cadastrado.",
      details: ["Cadastre o preço de custo em Produtos para liberar o diagnóstico financeiro."],
      factors: [],
    };
  }
  const p1 = cur["profit"] ?? 0;
  const p0 = prev["profit"] ?? 0;
  const delta = p1 - p0;
  const factors = [
    factor("Receita", brl(cur["net"] ?? 0), brl(prev["net"] ?? 0), change(cur["net"] ?? 0, prev["net"] ?? 0), (cur["net"] ?? 0) - (prev["net"] ?? 0), delta),
    factor("Custo da mercadoria", brl(cur["cmv"] ?? 0), brl(prev["cmv"] ?? 0), change(cur["cmv"] ?? 0, prev["cmv"] ?? 0), -((cur["cmv"] ?? 0) - (prev["cmv"] ?? 0)), delta),
    factor("Taxas de pagamento", brl(cur["fees"] ?? 0), brl(prev["fees"] ?? 0), change(cur["fees"] ?? 0, prev["fees"] ?? 0), -((cur["fees"] ?? 0) - (prev["fees"] ?? 0)), delta),
  ];
  const details: string[] = [];
  if (cur["margin"] != null)
    details.push(
      `Margem bruta de ${cur["margin"]}%${prev["margin"] != null ? ` (antes ${prev["margin"]}%, ${round((cur["margin"] ?? 0) - (prev["margin"] ?? 0), 1)} p.p.)` : ""}.`,
    );
  if ((cur["uncostedShare"] ?? 0) > 0)
    details.push(`${cur["uncostedShare"]}% da receita vem de produtos sem preço de custo: custos e margem podem estar distorcidos.`);
  details.push("O frete cobrado entra na receita; o custo de envio não está registrado no sistema.");
  return {
    headline: `Lucro bruto ${direction(delta)} ${brl(Math.abs(delta))}: ${brl(p0)} → ${brl(p1)}.`,
    details,
    factors,
  };
}

export function diagnoseGeneric(kpis: KpiResult[], label: string): Diagnosis {
  const bad = kpis.filter((k) => k.status === "red" || k.status === "yellow");
  const gray = kpis.filter((k) => k.status === "gray");
  const headline = bad.length
    ? `${bad.length} indicador(es) de ${label} pedem atenção: ${bad.map((k) => k.name).join(", ")}.`
    : gray.length === kpis.length
      ? `Ainda não há dados suficientes para avaliar ${label}.`
      : `Indicadores de ${label} dentro das metas.`;
  const details = bad.map((k) => `${k.name}: ${kpiDiagnosis(k)}`);
  if (gray.length && gray.length < kpis.length) details.push(`Sem dados: ${gray.map((k) => k.name).join(", ")}.`);
  return { headline, details, factors: [] };
}

export function diagnoseFunnel(kpis: KpiResult[], cur: Ctx, prev: Ctx): Diagnosis {
  if (!cur["visitors"]) {
    return {
      headline: "Ainda não há eventos de navegação registrados para este período.",
      details: [
        "A captura de visitas, carrinho e checkout começa a contar a partir da aplicação da migration 0009 e da publicação desta versão da loja.",
      ],
      factors: [],
    };
  }
  const base = diagnoseGeneric(kpis, "funil");
  const steps = [
    { name: "Visitante → carrinho", a: cur["carts"], b: cur["visitors"], pa: prev["carts"], pb: prev["visitors"] },
    { name: "Carrinho → checkout", a: cur["checkouts"], b: cur["carts"], pa: prev["checkouts"], pb: prev["carts"] },
    { name: "Checkout → compra", a: cur["purchases"], b: cur["checkouts"], pa: prev["purchases"], pb: prev["checkouts"] },
  ];
  const rates = steps.map((s) => ({
    name: s.name,
    rate: s.b ? ((s.a ?? 0) / s.b) * 100 : null,
    prev: s.pb ? ((s.pa ?? 0) / s.pb) * 100 : null,
  }));
  const worst = rates.filter((r) => r.rate != null).sort((x, y) => x.rate! - y.rate!)[0];
  if (worst) base.details.unshift(`Maior perda na etapa ${worst.name.toLowerCase()}: só ${round(worst.rate!, 1)}% avançam.`);
  base.factors = rates.map((r) => ({
    factor: r.name,
    current: r.rate == null ? "—" : `${round(r.rate, 1)}%`,
    previous: r.prev == null ? "—" : `${round(r.prev, 1)}%`,
    changePct: r.rate != null && r.prev != null ? round(r.rate - r.prev, 1) : null,
    changeUnit: "pp" as const,
    impact: 0,
    sharePct: null,
  }));
  return base;
}
