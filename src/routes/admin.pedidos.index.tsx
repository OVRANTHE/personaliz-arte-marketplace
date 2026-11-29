import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { Paperclip, Receipt, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AdminCard,
  AdminPageHeader,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  OrderStatusBadge,
  Pager,
  PaymentStatusBadge,
} from "@/components/admin/admin-ui";
import { adminListOrders } from "@/lib/admin.functions";
import { money } from "@/lib/catalog";
import {
  formatDateTime,
  orderStatusLabel,
  paymentMethodLabel,
  type OrderStatus,
} from "@/lib/order-status";

const statuses = Object.keys(orderStatusLabel) as OrderStatus[];

const searchSchema = z.object({
  status: z
    .enum(statuses as [OrderStatus, ...OrderStatus[]])
    .optional()
    .catch(undefined),
  busca: z.string().max(100).optional().catch(undefined),
  de: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .catch(undefined),
  ate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .catch(undefined),
  pagina: z.coerce.number().int().min(1).optional().catch(undefined),
});

export const Route = createFileRoute("/admin/pedidos/")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Pedidos | Painel PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: OrdersPage,
});

const quick: { status: OrderStatus; label: string }[] = [
  { status: "pending_payment", label: "Aguardando pagamento" },
  { status: "paid", label: "Pagos (a produzir)" },
  { status: "in_production", label: "Em produção" },
  { status: "ready_to_ship", label: "Em separação" },
  { status: "shipped", label: "Enviados" },
];

function OrdersPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const fetchOrders = useServerFn(adminListOrders);
  const page = search.pagina ?? 1;
  const input = {
    page,
    ...(search.status ? { status: search.status } : {}),
    ...(search.busca ? { search: search.busca } : {}),
    ...(search.de ? { from: search.de } : {}),
    ...(search.ate ? { to: search.ate } : {}),
  };
  const query = useQuery({
    queryKey: ["admin", "orders", input],
    queryFn: () => fetchOrders({ data: input }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

  const update = (patch: Partial<z.infer<typeof searchSchema>>) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch, pagina: undefined }), replace: true });
  const hasFilters = Boolean(search.status || search.busca || search.de || search.ate);

  return (
    <>
      <AdminPageHeader
        title="Pedidos"
        description={
          query.data
            ? `${query.data.total} pedido(s) encontrados`
            : "Acompanhe e atualize os pedidos da loja"
        }
      />

      {query.data && (
        <div className="admin-chips" role="group" aria-label="Atalhos de status">
          {quick.map((q) => (
            <Button
              key={q.status}
              size="sm"
              variant={search.status === q.status ? "default" : "outline"}
              aria-pressed={search.status === q.status}
              onClick={() => update({ status: search.status === q.status ? undefined : q.status })}
            >
              {q.label} <span className="admin-chip-count">{query.data.open[q.status] ?? 0}</span>
            </Button>
          ))}
        </div>
      )}

      <AdminCard>
        <div className="admin-filters admin-filters-orders">
          <label className="admin-search">
            <Search aria-hidden="true" />
            <input
              type="search"
              className="admin-input"
              placeholder="Número, nome, e-mail ou telefone"
              aria-label="Buscar pedidos"
              defaultValue={search.busca ?? ""}
              maxLength={100}
              onChange={(e) => update({ busca: e.target.value || undefined })}
            />
          </label>
          <select
            className="admin-input"
            aria-label="Status"
            value={search.status ?? ""}
            onChange={(e) =>
              update({ status: (e.target.value || undefined) as OrderStatus | undefined })
            }
          >
            <option value="">Todos os status</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {orderStatusLabel[s]}
              </option>
            ))}
          </select>
          <input
            type="date"
            className="admin-input"
            aria-label="De"
            value={search.de ?? ""}
            onChange={(e) => update({ de: e.target.value || undefined })}
          />
          <input
            type="date"
            className="admin-input"
            aria-label="Até"
            value={search.ate ?? ""}
            onChange={(e) => update({ ate: e.target.value || undefined })}
          />
          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void navigate({ search: {}, replace: true })}
            >
              Limpar filtros
            </Button>
          )}
        </div>

        {query.isPending ? (
          <LoadingBlock />
        ) : query.error ? (
          <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
        ) : query.data.rows.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title={hasFilters ? "Nenhum pedido com esses filtros." : "Nenhum pedido ainda."}
          />
        ) : (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Pedido</th>
                    <th>Cliente</th>
                    <th>Data</th>
                    <th>Status</th>
                    <th>Pagamento</th>
                    <th className="num">Itens</th>
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.rows.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <Link to="/admin/pedidos/$id" params={{ id: o.id }} className="admin-link">
                          {o.number}
                        </Link>
                        {o.hasAttachments && (
                          <small className="admin-sub">
                            <Paperclip size={12} aria-hidden="true" />
                            com personalização
                          </small>
                        )}
                      </td>
                      <td>
                        {o.customerName}
                        <small className="admin-sub">{o.customerEmail}</small>
                      </td>
                      <td className="nowrap">{formatDateTime(o.createdAt)}</td>
                      <td>
                        <OrderStatusBadge status={o.status} />
                      </td>
                      <td>
                        <PaymentStatusBadge status={o.paymentStatus} />
                        {o.paymentMethod && (
                          <small className="admin-sub">
                            {paymentMethodLabel[o.paymentMethod]} ·{" "}
                            {o.shippingMethod === "pickup" ? "Retirada" : "Entrega"}
                          </small>
                        )}
                      </td>
                      <td className="num">{o.itemCount}</td>
                      <td className="num">{money(o.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={page}
              total={query.data.total}
              pageSize={query.data.pageSize}
              label="pedido(s)"
              onPage={(p) => void navigate({ search: (prev) => ({ ...prev, pagina: p }) })}
            />
          </>
        )}
      </AdminCard>
    </>
  );
}
