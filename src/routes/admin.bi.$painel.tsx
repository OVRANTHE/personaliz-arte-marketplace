import { useState } from "react";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AdminCard, AdminPageHeader, ErrorBlock, LoadingBlock } from "@/components/admin/admin-ui";
import { BiFiltersBar, biSearchSchema, filtersFrom, useBiReport } from "@/components/admin/bi-filters";
import {
  BiChart,
  DiagnosisPanel,
  DrillTableView,
  KpiCard,
  RecommendationList,
  scoreText,
  StatusBadge,
} from "@/components/admin/bi-ui";
import { DASHBOARD_KEYS, type BiReport, type DashboardKey } from "@/lib/bi/types";
import { formatDateTime } from "@/lib/order-status";

const TITLES: Record<DashboardKey, string> = {
  vendas: "Vendas",
  financeiro: "Financeiro",
  estoque: "Estoque",
  produtos: "Produtos",
  clientes: "Clientes",
  funil: "Funil",
  producao: "Produção",
  atendimento: "Atendimento",
};
const WITH_CATEGORY = new Set<DashboardKey>(["estoque", "produtos"]);

export const Route = createFileRoute("/admin/bi/$painel")({
  validateSearch: biSearchSchema,
  beforeLoad: ({ params }) => {
    if (!(DASHBOARD_KEYS as readonly string[]).includes(params.painel)) throw notFound();
  },
  head: ({ params }) => ({
    meta: [
      { title: `BI ${TITLES[params.painel as DashboardKey] ?? ""} | Painel PersonalizArte` },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: DashboardPage,
});

function DashboardPage() {
  const { painel } = Route.useParams();
  const key = painel as DashboardKey;
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/admin/bi/$painel" });
  const filters = filtersFrom(WITH_CATEGORY.has(key) ? search : { ...search, categoria: undefined }, key);
  const [refresh, setRefresh] = useState<number | null>(null);
  const query = useBiReport(filters, refresh);
  const dashboard = query.data?.dashboards.find((d) => d.key === key);
  if (dashboard && dashboard.refreshMs !== refresh) setRefresh(dashboard.refreshMs);

  return (
    <>
      <AdminPageHeader
        title={`Painel de ${TITLES[key]}`}
        description={
          query.data ? `Dados reais · atualizado em ${formatDateTime(query.data.generatedAt)}` : "Carregando indicadores…"
        }
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link to="/admin/bi" search={search}>
              <ArrowLeft />
              Health Score
            </Link>
          </Button>
        }
      />
      <nav className="bi-tabs" aria-label="Painéis de BI">
        {DASHBOARD_KEYS.map((k) => {
          const d = query.data?.dashboards.find((x) => x.key === k);
          return (
            <Link
              key={k}
              to="/admin/bi/$painel"
              params={{ painel: k }}
              search={search}
              className="bi-tab"
              activeProps={{ className: "bi-tab is-active", "aria-current": "page" }}
            >
              <span className={`bi-dot bi-bg-${d?.status ?? "gray"}`} aria-hidden="true" />
              {TITLES[k]}
            </Link>
          );
        })}
      </nav>
      <div className="admin-stack">
        <BiFiltersBar
          filters={filters}
          onChange={(next) => void navigate({ search: next, replace: true })}
          categories={query.data?.categories ?? []}
          showCategory={WITH_CATEGORY.has(key)}
          fetching={query.isFetching}
          onRefresh={() => void query.refetch()}
        />
        {query.isPending ? (
          <LoadingBlock label="Calculando indicadores…" />
        ) : query.error && !query.data ? (
          <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
        ) : query.data && dashboard ? (
          <Dashboard report={query.data} dashboardKey={key} />
        ) : null}
      </div>
    </>
  );
}

function Dashboard({ report, dashboardKey }: { report: BiReport; dashboardKey: DashboardKey }) {
  const d = report.dashboards.find((x) => x.key === dashboardKey)!;
  const [focus, setFocus] = useState<string | null>(null);
  const drill = focus ? [...d.drill].sort((a, b) => (a.id === focus ? -1 : b.id === focus ? 1 : 0)) : d.drill;

  function openDrill(id: string) {
    setFocus(id);
    requestAnimationFrame(() =>
      document.getElementById(`drill-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  }

  return (
    <>
      <div className="bi-dash-summary">
        <StatusBadge status={d.status} />
        <span>
          Nota do painel: <strong className={`bi-text-${d.status}`}>{scoreText(d.score)}</strong> / 100
        </span>
        <span className="bi-muted">Peso no Health Score: {d.weight}</span>
        <span className="bi-muted">
          Comparação: {report.period.previousFrom.split("-").reverse().join("/")} a{" "}
          {report.period.previousTo.split("-").reverse().join("/")}
        </span>
      </div>

      <div className="bi-kpi-grid">
        {d.kpis.map((k) => (
          <KpiCard key={k.key} kpi={k} onDrill={openDrill} />
        ))}
      </div>

      <div className="bi-two">
        <DiagnosisPanel diagnosis={d.diagnosis} />
        <AdminCard title="Recomendações automáticas" description="Para cada KPI em amarelo ou vermelho.">
          <RecommendationList items={d.recommendations} />
        </AdminCard>
      </div>

      {d.charts.length > 0 && (
        <div className="bi-chart-grid">
          {d.charts.map((c) => (
            <BiChart key={c.id} chart={c} />
          ))}
        </div>
      )}

      <section aria-label="Drill-down" className="admin-stack">
        {drill.map((t) => (
          <div key={t.id} id={`drill-${t.id}`} className={focus === t.id ? "bi-focus" : ""}>
            <DrillTableView table={t} />
          </div>
        ))}
      </section>

      {dashboardKey === "atendimento" && (
        <div className="admin-note" role="note">
          <Info aria-hidden="true" />
          <p>
            Os atendimentos são registrados em{" "}
            <Link to="/admin/atendimentos" className="admin-link">
              Atendimentos
            </Link>
            : abertura, primeira resposta, resolução e nota do cliente.
          </p>
        </div>
      )}
    </>
  );
}
