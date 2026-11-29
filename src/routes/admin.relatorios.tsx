import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import {
  Ban,
  Download,
  Package,
  Percent,
  Receipt,
  ShoppingBag,
  Truck,
  UserPlus,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SalesCharts } from "@/components/admin/admin-charts";
import {
  AdminCard,
  AdminPageHeader,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  OrderStatusBadge,
  StatCard,
  downloadCsv,
  errorMessage,
} from "@/components/admin/admin-ui";
import { adminExportOrders, adminSalesReport } from "@/lib/admin.functions";
import { localDate, type SalesReport } from "@/lib/admin-schema";
import { money } from "@/lib/catalog";
import {
  orderStatusLabel,
  paymentMethodLabel,
  paymentStatusLabel,
  type PaymentMethod,
} from "@/lib/order-status";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const searchSchema = z.object({
  de: date.optional().catch(undefined),
  ate: date.optional().catch(undefined),
});

export const Route = createFileRoute("/admin/relatorios")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Relatórios | Painel PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: ReportsPage,
});

function presets() {
  const today = localDate();
  const [y, m] = today.split("-").map(Number) as [number, number];
  const pad = (n: number) => String(n).padStart(2, "0");
  const monthStart = `${y}-${pad(m)}-01`;
  const prevY = m === 1 ? y - 1 : y;
  const prevM = m === 1 ? 12 : m - 1;
  const prevEnd = new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10);
  return [
    { label: "7 dias", from: localDate(-6), to: today },
    { label: "30 dias", from: localDate(-29), to: today },
    { label: "90 dias", from: localDate(-89), to: today },
    { label: "Este mês", from: monthStart, to: today },
    { label: "Mês passado", from: `${prevY}-${pad(prevM)}-01`, to: prevEnd },
    { label: "12 meses", from: localDate(-364), to: today },
  ];
}

const integer = new Intl.NumberFormat("pt-BR");
const methodLabel = (m: string) =>
  m in paymentMethodLabel ? paymentMethodLabel[m as PaymentMethod] : "Não informado";
const brDate = (iso: string) => iso.split("-").reverse().join("/");

function ReportsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const fetchReport = useServerFn(adminSalesReport);
  const fetchExport = useServerFn(adminExportOrders);
  const from = search.de ?? localDate(-29);
  const to = search.ate ?? localDate();
  const [exporting, setExporting] = useState(false);
  const query = useQuery({
    queryKey: ["admin", "report", from, to],
    queryFn: () => fetchReport({ data: { from, to } }),
    placeholderData: keepPreviousData,
    enabled: from <= to,
  });

  async function exportCsv() {
    setExporting(true);
    try {
      const rows = await fetchExport({ data: { from, to } });
      downloadCsv(`pedidos-${from}-a-${to}.csv`, [
        [
          "Pedido",
          "Criado em",
          "Pago em",
          "Status",
          "Pagamento",
          "Método",
          "Entrega",
          "Cliente",
          "E-mail",
          "Telefone",
          "Subtotal",
          "Desconto",
          "Frete",
          "Total",
          "Cupom",
          "Rastreio",
        ],
        ...rows.map((o) => [
          o.number,
          new Date(o.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }),
          o.paid_at
            ? new Date(o.paid_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })
            : "",
          orderStatusLabel[o.status],
          paymentStatusLabel[o.payment_status],
          o.payment_method ? paymentMethodLabel[o.payment_method] : "",
          o.shipping_method === "pickup" ? "Retirada" : "Entrega",
          o.customer_name,
          o.customer_email,
          o.customer_phone,
          o.subtotal.toFixed(2).replace(".", ","),
          o.discount.toFixed(2).replace(".", ","),
          o.shipping.toFixed(2).replace(".", ","),
          o.total.toFixed(2).replace(".", ","),
          o.coupon_code ?? "",
          o.tracking_code,
        ]),
      ]);
      toast.success(`${rows.length} pedido(s) exportado(s).`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  const setRange = (de: string, ate: string) =>
    void navigate({ search: { de, ate }, replace: true });

  return (
    <>
      <AdminPageHeader
        title="Relatórios"
        description={`Vendas de ${brDate(from)} a ${brDate(to)} (horário de Brasília)`}
        actions={
          <Button
            variant="outline"
            disabled={exporting || from > to}
            onClick={() => void exportCsv()}
          >
            <Download />
            {exporting ? "Exportando…" : "Exportar pedidos (CSV)"}
          </Button>
        }
      />
      <AdminCard>
        <div className="admin-filters admin-filters-report">
          <div className="admin-chips" role="group" aria-label="Períodos">
            {presets().map((p) => (
              <Button
                key={p.label}
                size="sm"
                variant={p.from === from && p.to === to ? "default" : "outline"}
                onClick={() => setRange(p.from, p.to)}
              >
                {p.label}
              </Button>
            ))}
          </div>
          <input
            type="date"
            className="admin-input"
            aria-label="De"
            value={from}
            max={to}
            onChange={(e) => e.target.value && setRange(e.target.value, to)}
          />
          <input
            type="date"
            className="admin-input"
            aria-label="Até"
            value={to}
            min={from}
            onChange={(e) => e.target.value && setRange(from, e.target.value)}
          />
        </div>
      </AdminCard>
      {from > to ? (
        <ErrorBlock error={new Error("A data inicial precisa ser anterior à final.")} />
      ) : query.isPending ? (
        <LoadingBlock />
      ) : query.error && !query.data ? (
        <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data ? (
        <Report data={query.data} />
      ) : null}
    </>
  );
}

function Report({ data }: { data: SalesReport }) {
  const t = data.totals;
  const period = `${brDate(data.from)} a ${brDate(data.to)}`;
  return (
    <div className="admin-stack admin-report">
      <div className="admin-stats">
        <StatCard
          icon={Wallet}
          label="Faturamento"
          value={money(t.revenue)}
          hint={`${integer.format(t.sales)} venda(s) paga(s)`}
          tone="success"
        />
        <StatCard icon={Receipt} label="Ticket médio" value={money(t.averageTicket)} />
        <StatCard
          icon={ShoppingBag}
          label="Pedidos criados"
          value={integer.format(t.orders)}
          hint={t.orders ? `conversão ${Math.round((t.sales / t.orders) * 100)}%` : undefined}
        />
        <StatCard icon={Package} label="Itens vendidos" value={integer.format(t.items)} />
        <StatCard
          icon={Percent}
          label="Descontos"
          value={money(t.discount)}
          hint={`frete cobrado ${money(t.shipping)}`}
        />
        <StatCard
          icon={Ban}
          label="Cancelados/expirados"
          value={integer.format(t.cancelled)}
          hint={`${t.refunded} reembolsado(s)`}
          tone={t.cancelled ? "warning" : "default"}
        />
        <StatCard icon={UserPlus} label="Novos clientes" value={integer.format(t.newCustomers)} />
      </div>

      <SalesCharts series={data.byDay} period={period} />

      <div className="admin-grid-2">
        <AdminCard title="Produtos mais vendidos" description="Por faturamento no período">
          {data.topProducts.length === 0 ? (
            <EmptyState icon={Package} title="Nenhuma venda no período." />
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Produto</th>
                    <th className="num">Qtd.</th>
                    <th className="num">Receita</th>
                    <th className="num">%</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topProducts.map((p, i) => (
                    <tr key={`${p.productId ?? p.name}-${i}`}>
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
                          p.name
                        )}
                        <small className="admin-sub">{p.sku}</small>
                      </td>
                      <td className="num">{integer.format(p.quantity)}</td>
                      <td className="num">{money(p.revenue)}</td>
                      <td className="num">
                        {t.subtotal ? Math.round((p.revenue / t.subtotal) * 100) : 0}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>
        <div className="admin-stack">
          <AdminCard title="Vendas por categoria">
            {data.byCategory.length === 0 ? (
              <p className="muted">Sem vendas.</p>
            ) : (
              <Bars
                rows={data.byCategory.map((c) => ({
                  label: c.category,
                  value: c.revenue,
                  hint: `${c.quantity} un.`,
                }))}
              />
            )}
          </AdminCard>
          <AdminCard title="Formas de pagamento">
            {data.byPayment.length === 0 ? (
              <p className="muted">Sem vendas.</p>
            ) : (
              <Bars
                rows={data.byPayment.map((p) => ({
                  label: methodLabel(p.method),
                  value: p.revenue,
                  hint: `${p.count} venda(s)`,
                }))}
              />
            )}
          </AdminCard>
        </div>
      </div>

      <div className="admin-grid-2">
        <AdminCard title="Pedidos por status" description="Pedidos criados no período">
          {data.byStatus.length === 0 ? (
            <p className="muted">Nenhum pedido.</p>
          ) : (
            <ul className="admin-list">
              {data.byStatus.map((s) => (
                <li key={s.status}>
                  <OrderStatusBadge status={s.status} />
                  <div className="admin-list-end">
                    <span>{s.count} pedido(s)</span>
                    <small className="admin-sub">{money(s.total)}</small>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>
        <div className="admin-stack">
          <AdminCard title="Entrega">
            {data.byShipping.length === 0 ? (
              <p className="muted">Sem vendas.</p>
            ) : (
              <ul className="admin-list">
                {data.byShipping.map((s) => (
                  <li key={s.method}>
                    <span>
                      <Truck size={14} aria-hidden="true" />{" "}
                      {s.method === "pickup" ? "Retirada" : "Entrega"}
                    </span>
                    <div className="admin-list-end">
                      <span>{s.count} venda(s)</span>
                      <small className="admin-sub">frete {money(s.shipping)}</small>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </AdminCard>
          <AdminCard title="Cupons usados">
            {data.coupons.length === 0 ? (
              <p className="muted">Nenhum cupom usado nas vendas do período.</p>
            ) : (
              <ul className="admin-list">
                {data.coupons.map((c) => (
                  <li key={c.code}>
                    <strong className="admin-code">{c.code}</strong>
                    <div className="admin-list-end">
                      <span>
                        {c.uses} uso(s) · -{money(c.discount)}
                      </span>
                      <small className="admin-sub">vendas {money(c.revenue)}</small>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </AdminCard>
        </div>
      </div>
    </div>
  );
}

/** Barras horizontais simples (uma medida, rótulos diretos). */
function Bars({ rows }: { rows: { label: string; value: number; hint: string }[] }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="admin-bars">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="admin-bars-label">
            <span>{r.label}</span>
            <span>
              <strong>{money(r.value)}</strong> <small className="muted">{r.hint}</small>
            </span>
          </div>
          <div className="admin-bars-track">
            <span style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
