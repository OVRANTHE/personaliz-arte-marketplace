import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { Search, Users } from "lucide-react";
import {
  AdminCard,
  AdminPageHeader,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  Pager,
} from "@/components/admin/admin-ui";
import { adminListCustomers } from "@/lib/admin.functions";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/order-status";

const searchSchema = z.object({
  busca: z.string().max(100).optional().catch(undefined),
  pagina: z.coerce.number().int().min(1).optional().catch(undefined),
});

export const Route = createFileRoute("/admin/clientes/")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Clientes | Painel PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: CustomersPage,
});

function CustomersPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const fetchCustomers = useServerFn(adminListCustomers);
  const page = search.pagina ?? 1;
  const input = { page, ...(search.busca ? { search: search.busca } : {}) };
  const query = useQuery({
    queryKey: ["admin", "customers", input],
    queryFn: () => fetchCustomers({ data: input }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <AdminPageHeader
        title="Clientes"
        description={
          query.data ? `${query.data.total} cliente(s)` : "Clientes que compraram ou criaram conta"
        }
      />
      <AdminCard>
        <div className="admin-filters admin-filters-single">
          <label className="admin-search">
            <Search aria-hidden="true" />
            <input
              type="search"
              className="admin-input"
              placeholder="Nome, e-mail, telefone ou CPF"
              aria-label="Buscar clientes"
              defaultValue={search.busca ?? ""}
              maxLength={100}
              onChange={(e) =>
                void navigate({ search: { busca: e.target.value || undefined }, replace: true })
              }
            />
          </label>
        </div>
        {query.isPending ? (
          <LoadingBlock />
        ) : query.error ? (
          <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
        ) : query.data.rows.length === 0 ? (
          <EmptyState
            icon={Users}
            title={search.busca ? "Nenhum cliente encontrado." : "Nenhum cliente ainda."}
          />
        ) : (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>Telefone</th>
                    <th>Conta</th>
                    <th className="num">Pedidos</th>
                    <th className="num">Total comprado</th>
                    <th>Último pedido</th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.rows.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <Link to="/admin/clientes/$id" params={{ id: c.id }} className="admin-link">
                          {c.name || "Sem nome"}
                        </Link>
                        <small className="admin-sub">{c.email}</small>
                      </td>
                      <td className="nowrap">{c.phone || "—"}</td>
                      <td>
                        {c.hasAccount ? (
                          <span className="status-badge tone-success">Com conta</span>
                        ) : (
                          <span className="status-badge tone-muted">Convidado</span>
                        )}
                      </td>
                      <td className="num">{c.orders}</td>
                      <td className="num">{money(c.spent)}</td>
                      <td className="nowrap">
                        {c.lastOrderAt ? formatDateTime(c.lastOrderAt) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={page}
              total={query.data.total}
              pageSize={query.data.pageSize}
              label="cliente(s)"
              onPage={(p) => void navigate({ search: (prev) => ({ ...prev, pagina: p }) })}
            />
          </>
        )}
      </AdminCard>
    </>
  );
}
