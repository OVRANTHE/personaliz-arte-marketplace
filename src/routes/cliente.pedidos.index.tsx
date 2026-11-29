import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccountSection, OrderList, ordersQuery } from "@/components/account/account-ui";

export const Route = createFileRoute("/cliente/pedidos/")({
  head: () => ({
    meta: [
      { title: "Meus pedidos | PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: MyOrdersPage,
});

const filters = [
  { id: "todos", label: "Todos", match: () => true },
  {
    id: "andamento",
    label: "Em andamento",
    match: (s: string) =>
      ["pending_payment", "paid", "in_production", "ready_to_ship", "shipped"].includes(s),
  },
  { id: "concluidos", label: "Entregues", match: (s: string) => s === "delivered" },
  {
    id: "cancelados",
    label: "Cancelados",
    match: (s: string) => ["cancelled", "expired", "refunded"].includes(s),
  },
] as const;

function MyOrdersPage() {
  const orders = useQuery(ordersQuery);
  const [filter, setFilter] = useState<(typeof filters)[number]["id"]>("todos");
  const match = filters.find((f) => f.id === filter)?.match ?? (() => true);
  const list = (orders.data ?? []).filter((o) => match(o.status));

  return (
    <AccountSection title="Meus pedidos" description="Pedidos feitos com o e-mail da sua conta.">
      <div className="account-filters" role="group" aria-label="Filtrar pedidos">
        {filters.map((f) => (
          <Button
            key={f.id}
            size="sm"
            variant={f.id === filter ? "default" : "outline"}
            aria-pressed={f.id === filter}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </Button>
        ))}
      </div>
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
      ) : list.length === 0 ? (
        <div className="empty-results">
          <Package className="mx-auto text-muted-foreground" />
          <h3 className="font-semibold mt-4">
            {orders.data.length ? "Nenhum pedido neste filtro" : "Nenhum pedido ainda"}
          </h3>
          <p className="text-sm text-muted-foreground my-3">
            Quando você comprar, seus pedidos aparecem aqui.
          </p>
          <Button asChild>
            <Link to="/catalogo" search={{ categoria: "Todos" }}>
              Explorar produtos
            </Link>
          </Button>
        </div>
      ) : (
        <OrderList orders={list} />
      )}
    </AccountSection>
  );
}
