import React, { Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CheckoutPage } from "@/routes/checkout";
import { cartActions } from "@/lib/cart-store";

const { unpricedProduct, createOrder, payOrder, getOrder } = vi.hoisted(() => ({
  unpricedProduct: {
    id: 103,
    name: "Copo 350 ml",
    description: "",
    price: null,
    category: "Copos e garrafas",
    image: "",
    dimensions: "",
    capacity: "350 ml",
    imageNote: "",
    published: true,
  },
  createOrder: vi.fn(),
  payOrder: vi.fn(),
  getOrder: vi.fn(),
}));

vi.mock("@/lib/catalog-query", () => ({
  catalogQuery: {
    queryKey: ["public-products"],
    queryFn: async () => [unpricedProduct],
    staleTime: 0,
  },
}));

vi.mock("@/lib/checkout.functions", () => ({
  createStoreOrder: createOrder,
  payStoreOrder: payOrder,
  getStoreOrder: getOrder,
  // Bot do Telegram desligado: o botão de avisos não aparece.
  getStoreOrderTelegram: vi.fn(async () => ({ enabled: false, url: null, linked: false })),
}));

function renderCheckout() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const checkoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/checkout",
    component: CheckoutPage,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({ getParentRoute: () => rootRoute, path: "/", component: () => null }),
      createRoute({ getParentRoute: () => rootRoute, path: "/catalogo", component: () => null }),
      checkoutRoute,
    ]),
    history: createMemoryHistory({ initialEntries: ["/checkout"] }),
    context: { queryClient },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <Suspense fallback={<p>Carregando checkout...</p>}>
        <RouterProvider router={router} />
      </Suspense>
    </QueryClientProvider>,
  );
}

async function fillCustomerData() {
  await screen.findByLabelText(/Nome completo/);
  fireEvent.change(screen.getByLabelText(/Nome completo/), {
    target: { value: "Maria da Silva" },
  });
  fireEvent.change(screen.getByLabelText(/E-mail/), {
    target: { value: "maria@exemplo.com" },
  });
  fireEvent.change(screen.getByLabelText(/^Telefone/), {
    target: { value: "(12) 99113-0311" },
  });
  fireEvent.change(screen.getByLabelText(/CEP/), { target: { value: "12400-000" } });
  fireEvent.change(screen.getByLabelText(/Rua/), { target: { value: "Rua das Flores" } });
  fireEvent.change(screen.getByLabelText(/^Número/), { target: { value: "123" } });
  fireEvent.change(screen.getByLabelText(/Bairro/), { target: { value: "Centro" } });
  fireEvent.change(screen.getByLabelText(/Cidade/), { target: { value: "Pindamonhangaba" } });
  fireEvent.change(screen.getByLabelText(/UF/), { target: { value: "SP" } });
}

function stubStorage() {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
    clear: () => values.clear(),
  };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("sessionStorage", storage);
}

describe("Checkout com produto sem preço", () => {
  beforeEach(() => {
    stubStorage();
    localStorage.setItem(
      "personalizarte-cart",
      JSON.stringify([{ productId: 103, quantity: 1, personalization: "" }]),
    );
    localStorage.removeItem("personalizarte-last-order");
    createOrder.mockResolvedValue({
      orderId: "11111111-1111-4111-8111-111111111111",
      token: "22222222-2222-4222-8222-222222222222",
      number: "PA-0001",
      subtotal: 25,
      shipping: 19.9,
      total: 44.9,
      status: "pending",
      items: [{ sku: "PA-103", name: "Copo 350 ml", quantity: 1, unitPrice: 25 }],
    });
    payOrder.mockResolvedValue({ status: "paid" });
    getOrder.mockResolvedValue({ status: "paid" });
  });

  it("avança para o pagamento simulado em vez de bloquear o produto", async () => {
    renderCheckout();
    await fillCustomerData();

    fireEvent.click(screen.getByRole("button", { name: /Prosseguir para pagamento/ }));

    expect(await screen.findByText("Pagamento da encomenda")).toBeInTheDocument();
    expect(screen.queryByText(/sob consulta/)).not.toBeInTheDocument();
    expect(createOrder).toHaveBeenCalledTimes(1);
    expect(createOrder.mock.calls[0]?.[0]?.data.items[0].sku).toBe("PA-103");
  });

  it("esvazia o carrinho da loja depois do pagamento aprovado", async () => {
    // Como no site, a loja já carregou o carrinho na memória (ícone do carrinho).
    cartActions.setNote("");
    renderCheckout();
    await fillCustomerData();
    fireEvent.click(screen.getByRole("button", { name: /Prosseguir para pagamento/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Simular pagamento aprovado/ }));
    expect(await screen.findByText("Pedido confirmado!")).toBeInTheDocument();

    // Qualquer alteração seguinte no carrinho grava a cópia em memória da loja:
    // ela também precisa estar vazia, senão os itens comprados voltariam.
    cartActions.setNote("");
    expect(JSON.parse(localStorage.getItem("personalizarte-cart") ?? "null")).toEqual([]);
  });

  it("com um carrinho novo, abre uma nova compra em vez da confirmação anterior", async () => {
    sessionStorage.setItem(
      "personalizarte-last-order",
      JSON.stringify({
        orderId: "11111111-1111-4111-8111-111111111111",
        token: "22222222-2222-4222-8222-222222222222",
        number: "PA-0001",
        total: 44.9,
      }),
    );
    renderCheckout();

    expect(await screen.findByText("Finalizar compra")).toBeInTheDocument();
    expect(screen.queryByText("Pedido confirmado!")).not.toBeInTheDocument();
  });

  it("mostra um preço demonstrativo no total quando o produto não tem preço", async () => {
    renderCheckout();

    expect(await screen.findAllByText("R$ 44,90")).not.toHaveLength(0);
  });

  it("não menciona WhatsApp na página de checkout", async () => {
    renderCheckout();

    expect(await screen.findByText("Finalizar compra")).toBeInTheDocument();
    expect(screen.queryByText(/WhatsApp/)).not.toBeInTheDocument();
  });
});
