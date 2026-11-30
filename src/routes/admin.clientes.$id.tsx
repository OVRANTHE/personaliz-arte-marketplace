import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AdminCard,
  AdminPageHeader,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  OrderStatusBadge,
  StatCard,
} from "@/components/admin/admin-ui";
import { adminGetCustomer } from "@/lib/admin.functions";
import { money } from "@/lib/catalog";
import { formatCpf, formatPhone, formatZipcode } from "@/lib/checkout-schema";
import { formatDateTime } from "@/lib/order-status";
import { CalendarDays, Receipt, Wallet } from "lucide-react";

export const Route = createFileRoute("/admin/clientes/$id")({
  head: () => ({
    meta: [
      { title: "Cliente | Painel PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: CustomerPage,
});

function CustomerPage() {
  const { id } = Route.useParams();
  const fetchCustomer = useServerFn(adminGetCustomer);
  const valid = /^[0-9a-f-]{36}$/i.test(id);
  const query = useQuery({
    queryKey: ["admin", "customer", id],
    queryFn: () => fetchCustomer({ data: { id } }),
    enabled: valid,
  });
  const back = (
    <Button variant="ghost" size="sm" asChild>
      <Link to="/admin/clientes">
        <ArrowLeft />
        Clientes
      </Link>
    </Button>
  );

  if (!valid)
    return (
      <>
        <AdminPageHeader title="Cliente" actions={back} />
        <ErrorBlock error={new Error("Endereço inválido.")} />
      </>
    );
  if (query.isPending) return <LoadingBlock />;
  if (query.error)
    return (
      <>
        <AdminPageHeader title="Cliente" actions={back} />
        <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
      </>
    );
  const c = query.data;

  return (
    <>
      <AdminPageHeader
        title={c.name || c.email}
        description={
          <>
            Cliente desde {formatDateTime(c.createdAt)} ·{" "}
            {c.hasAccount ? "com conta na loja" : "compra como convidado"}
          </>
        }
        actions={back}
      />
      <div className="admin-stack">
        <div className="admin-stats">
          <StatCard icon={Receipt} label="Pedidos" value={c.orders} />
          <StatCard
            icon={Wallet}
            label="Total comprado"
            value={money(c.spent)}
            hint="pedidos pagos e em andamento"
            tone="success"
          />
          <StatCard
            icon={CalendarDays}
            label="Último pedido"
            value={c.lastOrderAt ? formatDateTime(c.lastOrderAt) : "—"}
          />
        </div>
        <div className="admin-grid-2">
          <AdminCard title="Dados de contato">
            <div className="admin-kv">
              <a href={`mailto:${c.email}`} className="admin-link">
                {c.email}
              </a>
              {c.phone && (
                <a
                  href={`https://wa.me/55${c.phone.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noreferrer"
                  className="admin-link"
                >
                  {formatPhone(c.phone)}
                </a>
              )}
              {c.document && <span>CPF {formatCpf(c.document)}</span>}
              <span className="muted">
                {c.marketingOptIn ? "Aceita receber novidades" : "Não optou por receber novidades"}
              </span>
            </div>
          </AdminCard>
          <AdminCard title="Endereços salvos">
            {c.addresses.length === 0 ? (
              <EmptyState icon={MapPin} title="Nenhum endereço salvo." />
            ) : (
              <ul className="admin-list">
                {c.addresses.map((a) => (
                  <li key={a.id}>
                    <div>
                      <strong>
                        {a.label || a.recipient}
                        {a.isDefault && (
                          <span className="status-badge tone-info admin-inline-badge">Padrão</span>
                        )}
                      </strong>
                      <small className="admin-sub">
                        {a.street}, {a.number}
                        {a.complement ? ` – ${a.complement}` : ""} · {a.neighborhood} · {a.city}/
                        {a.state} · CEP {formatZipcode(a.zipcode)}
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </AdminCard>
        </div>
        <AdminCard title="Pedidos">
          {c.recentOrders.length === 0 ? (
            <EmptyState icon={Receipt} title="Nenhum pedido." />
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Pedido</th>
                    <th>Data</th>
                    <th>Status</th>
                    <th className="num">Itens</th>
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {c.recentOrders.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <Link to="/admin/pedidos/$id" params={{ id: o.id }} className="admin-link">
                          {o.number}
                        </Link>
                      </td>
                      <td>{formatDateTime(o.createdAt)}</td>
                      <td>
                        <OrderStatusBadge status={o.status} />
                      </td>
                      <td className="num">{o.itemCount}</td>
                      <td className="num">{money(o.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>
      </div>
    </>
  );
}
