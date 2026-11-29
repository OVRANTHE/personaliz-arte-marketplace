import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  CalendarDays,
  Clock,
  DollarSign,
  PackageX,
  Receipt,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SalesCharts } from "@/components/admin/admin-charts";
import {
  AdminCard,
  AdminPageHeader,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  StatCard,
} from "@/components/admin/admin-ui";
import { adminDashboard } from "@/lib/admin.functions";
import type { DashboardData } from "@/lib/admin-schema";
import { money } from "@/lib/catalog";
import {
  formatDateTime,
  orderStatusLabel,
  orderStatusTone,
  type OrderStatus,
} from "@/lib/order-status";

export const Route = createFileRoute("/admin/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard | Painel PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: DashboardPage,
});

const periods = [7, 30, 90] as const;
type Period = (typeof periods)[number];

const integer = new Intl.NumberFormat("pt-BR");

function DashboardPage() {
  const [days, setDays] = useState<Period>(30);
  const fetchDashboard = useServerFn(adminDashboard);
  const query = useQuery({
    queryKey: ["admin", "dashboard", days],
    queryFn: () => fetchDashboard({ data: { days } }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

  return (
    <>
      <AdminPageHeader
        title="Dashboard"
        description={
          query.data
            ? `Atualizado em ${formatDateTime(query.data.generatedAt)}`
            : "Visão geral da loja"
        }
        actions={
          <>
            <div className="admin-segmented" role="group" aria-label="Período">
              {periods.map((p) => (
                <Button
                  key={p}
                  size="sm"
                  variant={p === days ? "default" : "ghost"}
                  aria-pressed={p === days}
                  onClick={() => setDays(p)}
                >
                  {p} dias
                </Button>
              ))}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
              aria-label="Atualizar dados"
            >
              <RefreshCw className={query.isFetching ? "animate-spin" : ""} />
            </Button>
          </>
        }
      />
      {query.isPending ? (
        <LoadingBlock />
      ) : query.error && !query.data ? (
        <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data ? (
        <Dashboard data={query.data} />
      ) : null}
    </>
  );
}

function Dashboard({ data }: { data: DashboardData }) {
  const t = data.totals;
  return (
    <div className="admin-stack">
      <div className="admin-stats">
        <StatCard
          icon={ShoppingBag}
          label="Total de vendas"
          value={integer.format(t.salesCount)}
          hint={`${money(t.salesRevenue)} desde o início`}
        />
        <StatCard
          icon={DollarSign}
          label="Faturamento do mês"
          value={money(t.monthRevenue)}
          hint={`${integer.format(t.monthSales)} venda(s) no mês`}
          tone="success"
        />
        <StatCard
          icon={CalendarDays}
          label="Pedidos do dia"
          value={integer.format(t.ordersToday)}
          hint={`${money(t.revenueToday)} pagos hoje`}
        />
        <StatCard
          icon={Clock}
          label="Pedidos pendentes"
          value={integer.format(t.pendingPayment)}
          hint={`aguardando pagamento · ${integer.format(t.toFulfill)} a produzir/enviar`}
          tone={t.pendingPayment > 0 ? "warning" : "default"}
        />
        <StatCard
          icon={Receipt}
          label={`Ticket médio · ${data.periodDays} dias`}
          value={money(t.averageTicket)}
          hint={`${integer.format(t.periodSales)} venda(s) · ${money(t.periodRevenue)}`}
        />
        <StatCard
          icon={PackageX}
          label="Estoque baixo"
          value={integer.format(t.lowStockCount)}
          hint={`${integer.format(t.productsActive)} produto(s) ativo(s)`}
          tone={t.lowStockCount > 0 ? "danger" : "default"}
        />
      </div>

      <SalesCharts series={data.series} period={`últimos ${data.periodDays} dias`} />

      <div className="admin-grid-2">
        <AdminCard
          title="Produtos mais vendidos"
          description={`Por quantidade · últimos ${data.periodDays} dias`}
        >
          {data.topProducts.length === 0 ? (
            <EmptyState icon={TrendingUp} title="Nenhuma venda no período." />
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Produto</th>
                    <th className="num">Qtd.</th>
                    <th className="num">Receita</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topProducts.map((p, i) => (
                    <tr key={`${p.productId ?? p.name}-${i}`}>
                      <td className="muted">{i + 1}</td>
                      <td>
                        {p.productId ? (
                          <Link
                            to="/admin/produtos/$id"
                            params={{ id: String(p.productId) }}
                            className="admin-link"
                          >
                            {p.name}
                          </Link>
                        ) : (
                          <span>
                            {p.name} <small className="muted">(excluído)</small>
                          </span>
                        )}
                        {p.sku && <small className="admin-sub">{p.sku}</small>}
                      </td>
                      <td className="num">{integer.format(p.quantity)}</td>
                      <td className="num">{money(p.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>

        <AdminCard
          title="Produtos com estoque baixo"
          description="Produtos com controle de estoque no limite ou abaixo dele"
          actions={
            <Button variant="ghost" size="sm" asChild>
              <Link to="/admin/produtos" search={{ estoque: "baixo" }}>
                Ver todos
              </Link>
            </Button>
          }
        >
          {data.lowStock.length === 0 ? (
            <EmptyState icon={PackageX} title="Nenhum produto com estoque baixo." />
          ) : (
            <ul className="admin-list">
              {data.lowStock.map((p) => (
                <li key={p.id}>
                  <div>
                    <Link
                      to="/admin/produtos/$id"
                      params={{ id: String(p.id) }}
                      className="admin-link"
                    >
                      {p.name}
                    </Link>
                    <small className="admin-sub">
                      {p.sku ?? `PA-${p.id}`} · alerta em {p.lowStockThreshold}
                      {p.published ? "" : " · inativo"}
                    </small>
                  </div>
                  <span className={`status-badge ${p.stock <= 0 ? "tone-danger" : "tone-warning"}`}>
                    {p.stock <= 0 ? "Esgotado" : `${p.stock} un.`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>
      </div>

      <div className="admin-grid-2">
        <AdminCard
          title="Clientes recentes"
          description={`${integer.format(t.customers)} cliente(s) cadastrados`}
          actions={
            <Button variant="ghost" size="sm" asChild>
              <Link to="/admin/clientes">Ver todos</Link>
            </Button>
          }
        >
          {data.recentCustomers.length === 0 ? (
            <EmptyState icon={Users} title="Nenhum cliente ainda." />
          ) : (
            <ul className="admin-list">
              {data.recentCustomers.map((c) => (
                <li key={c.id}>
                  <div>
                    <Link to="/admin/clientes/$id" params={{ id: c.id }} className="admin-link">
                      {c.name || "Sem nome"}
                    </Link>
                    <small className="admin-sub">
                      {c.email} · desde {formatDateTime(c.createdAt)}
                    </small>
                  </div>
                  <div className="admin-list-end">
                    <span>{money(c.spent)}</span>
                    <small className="admin-sub">{c.orders} pedido(s)</small>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>

        <AdminCard
          title="Pedidos recentes"
          description={<StatusSummary data={data} />}
          actions={
            <Button variant="ghost" size="sm" asChild>
              <Link to="/admin/pedidos">Ver todos</Link>
            </Button>
          }
        >
          {data.recentOrders.length === 0 ? (
            <EmptyState icon={Receipt} title="Nenhum pedido ainda." />
          ) : (
            <ul className="admin-list">
              {data.recentOrders.map((o) => (
                <li key={o.id}>
                  <div>
                    <Link to="/admin/pedidos/$id" params={{ id: o.id }} className="admin-link">
                      {o.number}
                    </Link>
                    <small className="admin-sub">
                      {o.customerName} · {formatDateTime(o.createdAt)}
                    </small>
                  </div>
                  <div className="admin-list-end">
                    <span>{money(o.total)}</span>
                    <span className={`status-badge tone-${orderStatusTone[o.status]}`}>
                      {orderStatusLabel[o.status]}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>
      </div>

      {t.lowStockCount > 0 && (
        <p className="admin-note">
          <AlertTriangle aria-hidden="true" />
          Há {t.lowStockCount} produto(s) com estoque baixo. Reponha o estoque na página de cada
          produto.
        </p>
      )}
    </div>
  );
}

function StatusSummary({ data }: { data: DashboardData }) {
  const entries = (Object.entries(data.statusBreakdown) as [OrderStatus, number][]).filter(
    ([, n]) => n > 0,
  );
  if (!entries.length) return <>Nenhum pedido nos últimos {data.periodDays} dias</>;
  return (
    <>
      {data.periodDays} dias:{" "}
      {entries.map(([s, n]) => `${n} ${orderStatusLabel[s].toLowerCase()}`).join(" · ")}
    </>
  );
}
