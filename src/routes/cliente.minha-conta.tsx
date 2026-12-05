import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, MapPin, Package, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AccountSection,
  OrderList,
  ordersQuery,
  profileQuery,
} from "@/components/account/account-ui";
import { formatDateTime } from "@/lib/order-status";
import { readLocalOrders, type LocalOrder } from "@/lib/order-history";

export const Route = createFileRoute("/cliente/minha-conta")({ component: AccountHome });

function AccountHome() {
  const profile = useQuery(profileQuery);
  const orders = useQuery(ordersQuery);
  const [localOrders, setLocalOrders] = useState<LocalOrder[]>([]);
  useEffect(() => setLocalOrders(readLocalOrders()), []);

  const accountIds = new Set((orders.data ?? []).map((o) => o.id));
  const deviceOnly = localOrders.filter((o) => !accountIds.has(o.id));
  const active = (orders.data ?? []).filter((o) =>
    ["pending_payment", "paid", "in_production", "ready_to_ship", "shipped"].includes(o.status),
  );
  const p = profile.data;
  const missing = p
    ? [
        !p.name && "nome",
        !p.phone && "telefone",
        !p.document && "CPF",
        p.addresses.length === 0 && "endereço",
      ].filter(Boolean)
    : [];

  return (
    <div className="account-stack">
      {p && !p.emailConfirmed && (
        <p className="account-alert">
          Confirme seu e-mail pelo link que enviamos para ver seus pedidos e salvar seus dados.
        </p>
      )}
      <div className="account-cards">
        <Link to="/cliente/pedidos" className="account-card">
          <Package aria-hidden="true" />
          <strong>{orders.data ? orders.data.length : "…"}</strong>
          <span>pedido(s) · {active.length} em andamento</span>
        </Link>
        <Link to="/cliente/perfil" className="account-card">
          <UserRound aria-hidden="true" />
          <strong>{p?.name || "Meu perfil"}</strong>
          <span>
            {!p
              ? "E-mail e senha de acesso"
              : missing.length
                ? `Complete: ${missing.join(", ")}`
                : "Dados completos"}
          </span>
        </Link>
        {p && (
          <Link to="/cliente/enderecos" className="account-card">
            <MapPin aria-hidden="true" />
            <strong>{p.addresses.length}</strong>
            <span>endereço(s) salvo(s)</span>
          </Link>
        )}
      </div>

      <AccountSection
        title="Pedidos em andamento"
        description="Pagamento, produção e entrega."
        actions={
          <Button variant="outline" asChild>
            <Link to="/cliente/pedidos">Ver todos</Link>
          </Button>
        }
      >
        {orders.isPending ? (
          <p role="status" className="text-muted-foreground">
            Carregando pedidos…
          </p>
        ) : orders.isError ? (
          <div role="alert">
            <p className="form-error">Não foi possível carregar seus pedidos.</p>
            <Button variant="outline" onClick={() => void orders.refetch()}>
              Tentar novamente
            </Button>
          </div>
        ) : active.length === 0 ? (
          <div className="empty-results">
            <Package className="mx-auto text-muted-foreground" />
            <h3 className="font-semibold mt-4">Nenhum pedido em andamento</h3>
            <Button asChild className="mt-3">
              <Link to="/catalogo" search={{ categoria: "Todos" }}>
                Explorar produtos
              </Link>
            </Button>
          </div>
        ) : (
          <OrderList orders={active.slice(0, 5)} />
        )}
      </AccountSection>

      {deviceOnly.length > 0 && (
        <AccountSection
          title="Pedidos feitos neste navegador"
          description="Feitos sem login ou com outro e-mail."
        >
          <ul className="account-orders">
            {deviceOnly.map((order) => (
              <li key={order.id}>
                <Link to="/pedido/$id" params={{ id: order.id }} search={{ token: order.token }}>
                  <div>
                    <strong>{order.number}</strong>
                    <span>{formatDateTime(order.createdAt)}</span>
                  </div>
                  <span className="status-badge tone-muted">Ver status</span>
                  <ChevronRight size={16} />
                </Link>
              </li>
            ))}
          </ul>
        </AccountSection>
      )}
    </div>
  );
}
