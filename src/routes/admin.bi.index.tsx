import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Info, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AdminCard, AdminPageHeader, ErrorBlock, LoadingBlock } from "@/components/admin/admin-ui";
import { BiFiltersBar, biSearchSchema, filtersFrom, useBiReport } from "@/components/admin/bi-filters";
import { HealthGauge, RecommendationList, scoreText, StatusBadge } from "@/components/admin/bi-ui";
import type { BiReport, DashboardResult, Status } from "@/lib/bi/types";
import { formatDateTime } from "@/lib/order-status";

export const Route = createFileRoute("/admin/bi/")({
  validateSearch: biSearchSchema,
  head: () => ({
    meta: [
      { title: "Health Score | Painel PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: BiOverviewPage,
});

function BiOverviewPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/admin/bi/" });
  const filters = filtersFrom(search, null);
  const query = useBiReport(filters, 5 * 60_000);

  return (
    <>
      <AdminPageHeader
        title="Health Score da operação"
        description={
          query.data
            ? `Calculado com dados reais em ${formatDateTime(query.data.generatedAt)}`
            : "Saúde da loja em uma nota de 0 a 100"
        }
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link to="/admin/kpis">
              <Settings2 />
              Metas e pesos
            </Link>
          </Button>
        }
      />
      <div className="admin-stack">
        <BiFiltersBar
          filters={filters}
          onChange={(next) => void navigate({ search: next, replace: true })}
          categories={query.data?.categories ?? []}
          showCategory={false}
          fetching={query.isFetching}
          onRefresh={() => void query.refetch()}
        />
        {query.isPending ? (
          <LoadingBlock label="Calculando indicadores…" />
        ) : query.error && !query.data ? (
          <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
        ) : query.data ? (
          <Overview report={query.data} search={search} />
        ) : null}
      </div>
    </>
  );
}

const QUESTIONS: { question: string; keys: string[] }[] = [
  { question: "Estamos vendendo bem?", keys: ["vendas", "funil"] },
  { question: "Estamos lucrando?", keys: ["financeiro"] },
  { question: "Estamos perdendo clientes?", keys: ["clientes"] },
  { question: "Estamos ficando sem estoque?", keys: ["estoque"] },
  { question: "Onde estão os gargalos?", keys: ["producao", "atendimento", "funil"] },
  { question: "Quais produtos puxam (ou travam) a loja?", keys: ["produtos"] },
];

const worst = (list: Status[]): Status =>
  list.includes("red") ? "red" : list.includes("yellow") ? "yellow" : list.includes("green") ? "green" : "gray";

function Overview({ report, search }: { report: BiReport; search: Record<string, unknown> }) {
  const byKey = new Map(report.dashboards.map((d) => [d.key, d]));
  const kpis = report.dashboards.flatMap((d) => d.kpis);
  const count = (s: Status) => kpis.filter((k) => k.status === s).length;
  const p = report.period;

  return (
    <>
      <div className="bi-hero">
        <AdminCard className="bi-health">
          <div className="bi-health-body">
            <HealthGauge score={report.health.score} status={report.health.status} />
            <div className="bi-health-text">
              <StatusBadge status={report.health.status} />
              <p>
                Período {fmtDay(p.from)} a {fmtDay(p.to)} ({p.days} dia(s)), comparado com {fmtDay(p.previousFrom)} a{" "}
                {fmtDay(p.previousTo)}.
              </p>
              <ul className="bi-counts" aria-label="KPIs por cor">
                <li>
                  <StatusBadge status="green" label={`${count("green")} verdes`} />
                </li>
                <li>
                  <StatusBadge status="yellow" label={`${count("yellow")} amarelos`} />
                </li>
                <li>
                  <StatusBadge status="red" label={`${count("red")} vermelhos`} />
                </li>
                <li>
                  <StatusBadge status="gray" label={`${count("gray")} sem dados`} />
                </li>
              </ul>
              <p className="bi-muted">
                Média ponderada das notas dos painéis (pesos configuráveis). Painéis sem dados não entram no cálculo.
              </p>
            </div>
          </div>
        </AdminCard>
        <AdminCard title="Respostas rápidas" description="O que os indicadores dizem agora.">
          <ul className="bi-answers">
            {QUESTIONS.map((q) => {
              const dashes = q.keys.map((k) => byKey.get(k)).filter((d): d is DashboardResult => !!d);
              const status = worst(dashes.map((d) => d.status));
              const main = dashes.find((d) => d.status === status) ?? dashes[0];
              return (
                <li key={q.question}>
                  <StatusBadge status={status} label={answerLabel(status)} />
                  <div>
                    <strong>{q.question}</strong>
                    <p className="bi-muted">{main?.diagnosis.headline ?? "Sem dados."}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </AdminCard>
      </div>

      {report.dataNotes.length > 0 && (
        <div className="admin-note" role="note">
          <Info aria-hidden="true" />
          <div>
            {report.dataNotes.map((n) => (
              <p key={n}>{n}</p>
            ))}
          </div>
        </div>
      )}

      <section aria-label="Painéis">
        <div className="bi-dash-grid">
          {report.dashboards.map((d) => {
            const bad = d.kpis.filter((k) => k.status === "red").length;
            const warn = d.kpis.filter((k) => k.status === "yellow").length;
            return (
              <Link
                key={d.key}
                to="/admin/bi/$painel"
                params={{ painel: d.key }}
                search={search}
                className={`bi-dash-card bi-border-${d.status}`}
              >
                <div className="bi-dash-top">
                  <strong>{d.name}</strong>
                  <StatusBadge status={d.status} />
                </div>
                <div className="bi-dash-score">
                  <span className={`bi-text-${d.status}`}>{scoreText(d.score)}</span>
                  <small>peso {d.weight}</small>
                </div>
                <p className="bi-muted">
                  {bad} vermelho(s) · {warn} amarelo(s) · {d.kpis.length} KPI(s)
                </p>
                <p className="bi-dash-headline">{d.diagnosis.headline}</p>
                <span className="bi-dash-open">
                  Abrir painel <ArrowRight aria-hidden="true" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      <AdminCard
        title="Prioridades da operação"
        description="Problemas identificados, evidência, prioridade e ação recomendada, do mais urgente ao menos urgente."
      >
        <RecommendationList items={report.recommendations} showDashboard limit={8} />
      </AdminCard>
    </>
  );
}

function answerLabel(status: Status) {
  if (status === "green") return "Saudável";
  if (status === "yellow") return "Atenção";
  if (status === "red") return "Problema";
  return "Sem dados";
}

function fmtDay(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
