import { useState, type ReactNode } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { money } from "@/lib/catalog";
import { AdminCard, shortDate } from "./admin-ui";

// Gráficos do painel (dashboard e relatórios): série única cada, cor da marca,
// tooltip ao passar o mouse e alternativa em tabela.

export type DaySeries = { day: string; revenue: number; sales: number; orders: number }[];

const integer = new Intl.NumberFormat("pt-BR");
const compactMoney = (v: number) =>
  v >= 1000
    ? `R$ ${new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(v)}`
    : `R$ ${Math.round(v)}`;
const tickInterval = (length: number) => (length <= 10 ? 0 : Math.ceil(length / 8) - 1);

const revenueConfig = {
  revenue: { label: "Faturamento", color: "var(--primary)" },
} satisfies ChartConfig;
const ordersConfig = {
  orders: { label: "Pedidos", color: "var(--chart-orders)" },
} satisfies ChartConfig;

export function ChartCard({
  title,
  description,
  table,
  children,
}: {
  title: string;
  description: string;
  table: ReactNode;
  children: ReactNode;
}) {
  const [showTable, setShowTable] = useState(false);
  return (
    <AdminCard
      title={title}
      description={description}
      actions={
        <Button
          variant="ghost"
          size="sm"
          aria-pressed={showTable}
          onClick={() => setShowTable((v) => !v)}
        >
          <Table2 />
          {showTable ? "Ver gráfico" : "Ver tabela"}
        </Button>
      }
    >
      {showTable ? table : children}
    </AdminCard>
  );
}

export function SeriesTable({
  series,
  valueLabel,
  value,
}: {
  series: DaySeries;
  valueLabel: string;
  value: (s: DaySeries[number]) => string;
}) {
  return (
    <div className="admin-table-wrap admin-series-table">
      <table className="admin-table">
        <thead>
          <tr>
            <th>Dia</th>
            <th className="num">{valueLabel}</th>
          </tr>
        </thead>
        <tbody>
          {[...series].reverse().map((s) => (
            <tr key={s.day}>
              <td>{shortDate(s.day)}</td>
              <td className="num">{value(s)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function RevenueChart({ series }: { series: DaySeries }) {
  return (
    <ChartContainer config={revenueConfig} className="admin-chart">
      <AreaChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="admin-revenue-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-revenue)" stopOpacity={0.22} />
            <stop offset="100%" stopColor="var(--color-revenue)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis
          dataKey="day"
          tickFormatter={shortDate}
          tickLine={false}
          axisLine={false}
          interval={tickInterval(series.length)}
          minTickGap={8}
        />
        <YAxis
          tickFormatter={compactMoney}
          tickLine={false}
          axisLine={false}
          width={64}
          allowDecimals={false}
        />
        <ChartTooltip
          cursor={{ strokeDasharray: "3 3" }}
          content={
            <ChartTooltipContent
              indicator="line"
              labelFormatter={(_, payload) => shortDate(String(payload[0]?.payload?.day ?? ""))}
              formatter={(value, _name, item) => (
                <div className="admin-tooltip-row">
                  <span>Faturamento</span>
                  <strong>{money(Number(value))}</strong>
                  <span>Vendas</span>
                  <strong>{integer.format((item.payload as { sales?: number }).sales ?? 0)}</strong>
                </div>
              )}
            />
          }
        />
        <Area
          dataKey="revenue"
          type="monotone"
          stroke="var(--color-revenue)"
          strokeWidth={2}
          fill="url(#admin-revenue-fill)"
          activeDot={{ r: 4 }}
        />
      </AreaChart>
    </ChartContainer>
  );
}

export function OrdersChart({ series }: { series: DaySeries }) {
  return (
    <ChartContainer config={ordersConfig} className="admin-chart">
      <BarChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap={2}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis
          dataKey="day"
          tickFormatter={shortDate}
          tickLine={false}
          axisLine={false}
          interval={tickInterval(series.length)}
          minTickGap={8}
        />
        <YAxis tickLine={false} axisLine={false} width={40} allowDecimals={false} />
        <ChartTooltip
          cursor={{ fill: "var(--muted)" }}
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => shortDate(String(payload[0]?.payload?.day ?? ""))}
              formatter={(value, _name, item) => (
                <div className="admin-tooltip-row">
                  <span>Pedidos</span>
                  <strong>{String(value)}</strong>
                  <span>Pagos</span>
                  <strong>{integer.format((item.payload as { sales?: number }).sales ?? 0)}</strong>
                </div>
              )}
            />
          }
        />
        <Bar dataKey="orders" fill="var(--color-orders)" radius={[4, 4, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ChartContainer>
  );
}

/** Par de gráficos Vendas + Pedidos com alternativa em tabela. */
export function SalesCharts({ series, period }: { series: DaySeries; period: string }) {
  return (
    <div className="admin-grid-2">
      <ChartCard
        title="Vendas"
        description={`Faturamento por dia (pedidos pagos) · ${period}`}
        table={
          <SeriesTable series={series} valueLabel="Faturamento" value={(s) => money(s.revenue)} />
        }
      >
        <RevenueChart series={series} />
      </ChartCard>
      <ChartCard
        title="Pedidos"
        description={`Pedidos criados por dia · ${period}`}
        table={
          <SeriesTable
            series={series}
            valueLabel="Pedidos"
            value={(s) => integer.format(s.orders)}
          />
        }
      >
        <OrdersChart series={series} />
      </ChartCard>
    </div>
  );
}
