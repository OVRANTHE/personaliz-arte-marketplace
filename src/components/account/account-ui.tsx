import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { queryOptions } from "@tanstack/react-query";
import { accountProfile } from "@/lib/account.functions";
import { myStoreOrders } from "@/lib/store-account.functions";
import { money } from "@/lib/catalog";
import {
  formatDateTime,
  orderStatusLabel,
  orderStatusTone,
  type OrderSummary,
} from "@/lib/order-status";

// Peças compartilhadas da área do cliente.

export const profileQuery = queryOptions({
  queryKey: ["account", "profile"],
  queryFn: () => accountProfile(),
  retry: false,
});
// Pedidos vêm do GestECH, onde o checkout da loja grava as compras.
export const ordersQuery = queryOptions({
  queryKey: ["account", "orders"],
  queryFn: () => myStoreOrders(),
  retry: false,
  refetchInterval: 30_000,
});

export function OrderList({ orders }: { orders: OrderSummary[] }) {
  return (
    <ul className="account-orders">
      {orders.map((order) => (
        <li key={order.id}>
          <Link to="/cliente/pedidos/$id" params={{ id: order.id }}>
            <div>
              <strong>{order.number}</strong>
              <span>
                {formatDateTime(order.createdAt)} · {order.itemCount}{" "}
                {order.itemCount === 1 ? "item" : "itens"}
              </span>
            </div>
            <span className={`status-badge tone-${orderStatusTone[order.status]}`}>
              {orderStatusLabel[order.status]}
            </span>
            <strong>{money(order.total)}</strong>
            <ChevronRight size={16} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function AccountSection({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="account-section">
      <div className="section-heading">
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}
