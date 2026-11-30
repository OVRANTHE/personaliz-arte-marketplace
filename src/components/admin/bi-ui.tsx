import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Lightbulb,
  Minus,
  Search,
  Table2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { formatValue } from "@/lib/bi/advice";
import {
  criticalityLabel,
  frequencyLabel,
  kpiTypeLabel,
  statusLabel,
  type ChartSpec,
  type Diagnosis,
  type DrillTable,
  type KpiResult,
  type KpiUnit,
  type Recommendation,
  type Status,
} from "@/lib/bi/types";
import { money } from "@/lib/catalog";
import { AdminCard, EmptyState, shortDate } from "./admin-ui";

// Peças visuais da camada de BI (semáforo, cartões de KPI, gráficos, drill-down).

const pctFmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const intFmt = new Intl.NumberFormat("pt-BR");
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const dateOnly = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

export function StatusBadge({ status, label }: { status: Status; label?: string }) {
  return (
    <span className={`bi-status bi-status-${status}`}>
      <span className="bi-dot" aria-hidden="true" />
      {label ?? statusLabel[status]}
    </span>
  );
}

export function scoreText(score: number | null) {
  return score == null ? "—" : pctFmt.format(score);
}

/** Medidor semicircular do Health Score (0–100). */
export function HealthGauge({ score, status, size = 200 }: { score: number | null; status: Status; size?: number }) {
  const value = Math.max(0, Math.min(100, score ?? 0));
  const r = 80;
  const length = Math.PI * r;
  return (
    <div className={`bi-gauge bi-text-${status}`} style={{ width: size }}>
      <svg viewBox="0 0 200 116" role="img" aria-label={`Health Score ${scoreText(score)} de 100`}>
        <path d="M20 100 A80 80 0 0 1 180 100" className="bi-gauge-track" />
        {score != null && (
          <path
            d="M20 100 A80 80 0 0 1 180 100"
            className="bi-gauge-value"
            strokeDasharray={`${(value / 100) * length} ${length}`}
          />
        )}
      </svg>
      <div className="bi-gauge-label">
        <strong>{scoreText(score)}</strong>
        <span>de 100</span>
      </div>
    </div>
  );
}

function Sparkline({ series, status }: { series: number[]; status: Status }) {
  if (series.length < 2) return null;
  const min = Math.min(...series);
  const max = Math.max(...series);
  const span = max - min || 1;
  const points = series
    .map((v, i) => `${(i / (series.length - 1)) * 100},${28 - ((v - min) / span) * 26}`)
    .join(" ");
  return (
    <svg className={`bi-spark bi-text-${status}`} viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points} />
    </svg>
  );
}

function DeltaLine({ kpi }: { kpi: KpiResult }) {
  if (kpi.previous == null) return <span className="bi-delta">Sem dado no período de comparação</span>;
  const good =
    kpi.deltaPct == null || Math.abs(kpi.deltaPct) < 0.05 || kpi.kpiType === "range"
      ? null
      : (kpi.deltaPct > 0) === (kpi.kpiType === "higher_better");
  const Icon = kpi.deltaPct == null || Math.abs(kpi.deltaPct) < 0.05 ? Minus : kpi.deltaPct > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`bi-delta ${good == null ? "" : good ? "is-good" : "is-bad"}`}>
      <Icon aria-hidden="true" />
      {kpi.deltaPct == null ? "novo" : `${kpi.deltaPct > 0 ? "+" : ""}${pctFmt.format(kpi.deltaPct)}%`}
      <span className="bi-muted"> vs {formatValue(kpi.previous, kpi.unit)}</span>
    </span>
  );
}

function goalText(kpi: KpiResult) {
  if (kpi.kpiType === "range") {
    return `Faixa ideal: ${formatValue(kpi.limits.rangeMin, kpi.unit)} a ${formatValue(kpi.limits.rangeMax, kpi.unit)}`;
  }
  const goal = kpi.target ?? kpi.limits.green;
  return `Meta: ${formatValue(goal, kpi.unit)}`;
}

function limitsText(kpi: KpiResult) {
  if (kpi.kpiType === "range") {
    return `Amarelo até ${pctFmt.format(kpi.limits.yellow ?? 0)}% fora da faixa · crítico além de ${pctFmt.format(kpi.limits.red ?? 0)}%`;
  }
  const op = kpi.kpiType === "higher_better" ? "≥" : "≤";
  return `Verde ${op} ${formatValue(kpi.limits.green, kpi.unit)} · Amarelo ${op} ${formatValue(kpi.limits.yellow, kpi.unit)} · Crítico ${kpi.kpiType === "higher_better" ? "<" : ">"} ${formatValue(kpi.limits.red, kpi.unit)}`;
}

export function KpiCard({ kpi, onDrill }: { kpi: KpiResult; onDrill?: (drillId: string) => void }) {
  const [open, setOpen] = useState(false);
  const progress = kpi.attainment == null ? 0 : Math.max(0, Math.min(100, kpi.attainment));
  return (
    <article className={`bi-kpi bi-border-${kpi.status}`}>
      <header className="bi-kpi-head">
        <div>
          <h3>{kpi.name}</h3>
          <p className="bi-muted">{kpi.description}</p>
        </div>
        <StatusBadge status={kpi.status} />
      </header>
      <div className="bi-kpi-value">
        <strong>{formatValue(kpi.value, kpi.unit)}</strong>
        <Sparkline series={kpi.trend.series} status={kpi.status} />
      </div>
      {kpi.detail && <p className="bi-kpi-detail">{kpi.detail}</p>}
      <div className="bi-kpi-goal">
        <span>{goalText(kpi)}</span>
        {kpi.attainment != null && <span className="bi-muted">{pctFmt.format(kpi.attainment)}% atingido</span>}
      </div>
      <div className="bi-progress" aria-hidden="true">
        <span className={`bi-fill-${kpi.status}`} style={{ width: `${progress}%` }} />
      </div>
      <div className="bi-kpi-meta">
        <DeltaLine kpi={kpi} />
        <span className="bi-muted">
          Tendência:{" "}
          {kpi.trend.direction === "up" ? "alta" : kpi.trend.direction === "down" ? "queda" : kpi.trend.direction === "flat" ? "estável" : "—"}
        </span>
      </div>
      <p className="bi-kpi-diagnosis">{kpi.diagnosis}</p>
      {kpi.recommendation && (
        <div className={`bi-reco-inline bi-border-${kpi.status}`}>
          <Lightbulb aria-hidden="true" />
          <div>
            <strong>Prioridade {kpi.recommendation.priority}</strong>
            <p>{kpi.recommendation.action}</p>
          </div>
        </div>
      )}
      <footer className="bi-kpi-foot">
        <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <ChevronDown className={open ? "rotate-180" : ""} />
          Regras
        </Button>
        {kpi.drillId && onDrill && (
          <Button variant="ghost" size="sm" onClick={() => onDrill(kpi.drillId!)}>
            <Search />
            Ver detalhes
          </Button>
        )}
      </footer>
      {open && (
        <dl className="bi-rules">
          <div>
            <dt>Tipo</dt>
            <dd>{kpiTypeLabel[kpi.kpiType]}</dd>
          </div>
          <div>
            <dt>Semáforo</dt>
            <dd>{limitsText(kpi)}</dd>
          </div>
          <div>
            <dt>Peso · criticidade</dt>
            <dd>
              {pctFmt.format(kpi.weight)} · {criticalityLabel[kpi.criticality]}
            </dd>
          </div>
          <div>
            <dt>Frequência</dt>
            <dd>{frequencyLabel[kpi.frequency]}</dd>
          </div>
        </dl>
      )}
    </article>
  );
}

export function DiagnosisPanel({ diagnosis }: { diagnosis: Diagnosis }) {
  const showImpact = diagnosis.factors.some((f) => f.impact !== 0);
  return (
    <AdminCard title="Diagnóstico automático" description={diagnosis.headline}>
      {diagnosis.factors.length > 0 && (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Fator</th>
                <th className="num">Atual</th>
                <th className="num">Comparação</th>
                <th className="num">Variação</th>
                {showImpact && <th className="num">Impacto (R$)</th>}
                {showImpact && <th className="num">Peso no resultado</th>}
              </tr>
            </thead>
            <tbody>
              {diagnosis.factors.map((f) => (
                <tr key={f.factor}>
                  <td>{f.factor}</td>
                  <td className="num">{f.current}</td>
                  <td className="num">{f.previous}</td>
                  <td className="num">
                    {f.changePct == null
                      ? "—"
                      : `${f.changePct > 0 ? "+" : ""}${pctFmt.format(f.changePct)}${f.changeUnit === "pp" ? " p.p." : "%"}`}
                  </td>
                  {showImpact && (
                    <td className={`num ${f.impact < 0 ? "bi-neg" : f.impact > 0 ? "bi-pos" : ""}`}>
                      {f.impact > 0 ? "+" : f.impact < 0 ? "−" : ""}
                      {money(Math.abs(f.impact))}
                    </td>
                  )}
                  {showImpact && (
                    <td className="num">{f.sharePct == null ? "—" : `${pctFmt.format(f.sharePct)}%`}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {diagnosis.details.length > 0 && (
        <ul className="bi-list">
          {diagnosis.details.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      )}
    </AdminCard>
  );
}

export function RecommendationList({
  items,
  showDashboard = false,
  empty = "Nenhum indicador em amarelo ou vermelho. Nada urgente agora.",
  limit,
}: {
  items: Recommendation[];
  showDashboard?: boolean;
  empty?: string;
  limit?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!items.length) {
    return <EmptyState icon={Lightbulb} title={empty} />;
  }
  const visible = limit && !expanded ? items.slice(0, limit) : items;
  return (
    <>
      <ol className="bi-recos">
        {visible.map((r) => (
          <li key={r.kpiKey} className={`bi-reco bi-border-${r.status}`}>
            <div className="bi-reco-head">
              <span className={`bi-priority bi-priority-${r.priority === "Crítica" ? "critica" : r.priority === "Alta" ? "alta" : r.priority === "Média" ? "media" : "baixa"}`}>
                {r.priority}
              </span>
              <strong>{r.problem}</strong>
              {showDashboard && (
                <Link to="/admin/bi/$painel" params={{ painel: r.dashboardKey }} className="bi-reco-link">
                  {r.dashboardName}
                  <ArrowRight aria-hidden="true" />
                </Link>
              )}
            </div>
            <p className="bi-muted">
              <AlertTriangle aria-hidden="true" /> {r.evidence}
            </p>
            <p>
              <strong>Ação recomendada:</strong> {r.action}
            </p>
          </li>
        ))}
      </ol>
      {limit && items.length > limit && (
        <Button variant="ghost" size="sm" onClick={() => setExpanded((v) => !v)}>
          {expanded ? "Mostrar menos" : `Ver todas (${items.length})`}
        </Button>
      )}
    </>
  );
}

// -----------------------------------------------------------------------------
// Gráficos
// -----------------------------------------------------------------------------

function axisValue(unit: KpiUnit) {
  return (v: number) => {
    if (unit === "currency")
      return v >= 1000
        ? `R$ ${new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(v)}`
        : `R$ ${Math.round(v)}`;
    if (unit === "percent") return `${pctFmt.format(v)}%`;
    return intFmt.format(v);
  };
}

export function BiChart({ chart }: { chart: ChartSpec }) {
  const [showTable, setShowTable] = useState(false);
  const config = Object.fromEntries(chart.series.map((s) => [s.key, { label: s.label, color: s.color }])) as ChartConfig;
  const isDay = chart.xKey === "dia";
  const tick = (v: string) => (isDay ? shortDate(v) : v);
  const hasData = chart.data.some((row) => chart.series.some((s) => Number(row[s.key] ?? 0) !== 0));
  const fmt = (v: unknown) => (typeof v === "number" ? formatValue(v, chart.unit) : String(v ?? "—"));
  const interval = chart.data.length <= 10 ? 0 : Math.ceil(chart.data.length / 8) - 1;

  let body: ReactNode;
  if (!hasData) {
    body = <EmptyState icon={Table2} title="Sem dados reais para este gráfico no período." />;
  } else if (showTable) {
    body = (
      <div className="admin-table-wrap admin-series-table">
        <table className="admin-table">
          <thead>
            <tr>
              <th>{isDay ? "Dia" : "Item"}</th>
              {chart.series.map((s) => (
                <th key={s.key} className="num">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {chart.data.map((row, i) => (
              <tr key={i}>
                <td>{tick(String(row[chart.xKey]))}</td>
                {chart.series.map((s) => (
                  <td key={s.key} className="num">
                    {fmt(row[s.key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  } else if (chart.kind === "hbar") {
    body = (
      <ChartContainer config={config} className="admin-chart bi-chart-hbar" style={{ height: Math.max(160, chart.data.length * 34 + 40) }}>
        <BarChart data={chart.data} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 4 }}>
          <CartesianGrid horizontal={false} />
          <XAxis type="number" tickLine={false} axisLine={false} tickFormatter={axisValue(chart.unit)} />
          <YAxis
            type="category"
            dataKey={chart.xKey}
            width={150}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: string) => (v.length > 22 ? `${v.slice(0, 21)}…` : v)}
          />
          <ChartTooltip content={<ChartTooltipContent formatter={(value, name) => <TooltipRow name={String(config[name as string]?.label ?? name)} value={fmt(value)} />} />} />
          {chart.series.map((s) => (
            <Bar key={s.key} dataKey={s.key} fill={`var(--color-${s.key})`} radius={4} />
          ))}
        </BarChart>
      </ChartContainer>
    );
  } else {
    const Chart = chart.kind === "line" ? LineChart : BarChart;
    body = (
      <ChartContainer config={config} className="admin-chart">
        <Chart data={chart.data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey={chart.xKey} tickLine={false} axisLine={false} tickMargin={8} interval={interval} tickFormatter={tick} />
          <YAxis tickLine={false} axisLine={false} width={64} tickFormatter={axisValue(chart.unit)} />
          <ChartTooltip
            content={
              <ChartTooltipContent
                labelFormatter={(v) => tick(String(v))}
                formatter={(value, name) => <TooltipRow name={String(config[name as string]?.label ?? name)} value={fmt(value)} />}
              />
            }
          />
          {chart.series.length > 1 && <ChartLegend content={<ChartLegendContent />} />}
          {chart.series.map((s) =>
            chart.kind === "line" ? (
              <Line key={s.key} dataKey={s.key} type="monotone" stroke={`var(--color-${s.key})`} strokeWidth={2} dot={false} connectNulls />
            ) : (
              <Bar key={s.key} dataKey={s.key} fill={`var(--color-${s.key})`} radius={[4, 4, 0, 0]} />
            ),
          )}
        </Chart>
      </ChartContainer>
    );
  }

  return (
    <AdminCard
      title={chart.title}
      description={chart.description}
      actions={
        hasData ? (
          <Button variant="ghost" size="sm" aria-pressed={showTable} onClick={() => setShowTable((v) => !v)}>
            <Table2 />
            {showTable ? "Ver gráfico" : "Ver tabela"}
          </Button>
        ) : undefined
      }
    >
      {body}
    </AdminCard>
  );
}

function TooltipRow({ name, value }: { name: string; value: string }) {
  return (
    <div className="admin-tooltip-row">
      <span className="text-muted-foreground">{name}</span>
      <span className="font-mono font-medium tabular-nums">{value}</span>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Drill-down
// -----------------------------------------------------------------------------

function cell(value: string | number | null | undefined, format: DrillTable["columns"][number]["format"]) {
  if (value == null || value === "") return "—";
  switch (format) {
    case "money":
      return money(Number(value));
    case "int":
      return intFmt.format(Number(value));
    case "pct":
      return `${pctFmt.format(Number(value))}%`;
    case "days":
      return `${pctFmt.format(Number(value))} d`;
    case "hours":
      return `${pctFmt.format(Number(value))} h`;
    case "score":
      return `${value} ★`;
    case "date":
      return dateOnly.format(new Date(String(value)));
    case "datetime":
      return dateTime.format(new Date(String(value)));
    default:
      return String(value);
  }
}

const NUMERIC = new Set(["money", "int", "pct", "days", "hours", "score"]);
const PAGE = 15;

export function DrillTableView({ table }: { table: DrillTable }) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(table.rows.length / PAGE));
  const rows = table.rows.slice((page - 1) * PAGE, page * PAGE);

  function renderLink(row: Record<string, string | number | null>, content: ReactNode) {
    const id = table.link ? row[table.link.idKey] : null;
    if (!table.link || id == null || id === "") return content;
    if (table.link.kind === "order")
      return (
        <Link to="/admin/pedidos/$id" params={{ id: String(id) }} className="admin-link">
          {content}
        </Link>
      );
    if (table.link.kind === "customer")
      return (
        <Link to="/admin/clientes/$id" params={{ id: String(id) }} className="admin-link">
          {content}
        </Link>
      );
    return (
      <Link to="/admin/produtos/$id" params={{ id: String(id) }} className="admin-link">
        {content}
      </Link>
    );
  }

  return (
    <AdminCard title={table.title} description={`${table.description} ${intFmt.format(table.rows.length)} registro(s).`}>
      {table.rows.length === 0 ? (
        <EmptyState icon={Table2} title="Nenhum registro no período." />
      ) : (
        <>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  {table.columns.map((c) => (
                    <th key={c.key} className={NUMERIC.has(c.format ?? "") ? "num" : ""}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i}>
                    {table.columns.map((c) => {
                      const content = cell(row[c.key], c.format);
                      return (
                        <td key={c.key} className={NUMERIC.has(c.format ?? "") ? "num" : ""}>
                          {table.link?.labelKey === c.key ? renderLink(row, content) : content}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="admin-pagination">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Anterior
              </Button>
              <span>
                Página {page} de {pages}
              </span>
              <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                Próxima
              </Button>
            </div>
          )}
        </>
      )}
    </AdminCard>
  );
}
