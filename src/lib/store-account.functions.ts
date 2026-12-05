import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { storeOrderDetailSchema, storeOrderSummarySchema } from "./store-account";

// Área do cliente: pedidos ficam no GestECH. A loja só repassa o token da
// conta (enviado pelo attachSupabaseAuth); o GestECH confirma a sessão no
// Supabase e devolve apenas os pedidos do e-mail confirmado da conta.

const storeBaseUrl = () =>
  (process.env["GESTECH_STORE_URL"] ?? "http://127.0.0.1:3001").replace(/\/+$/, "");

function bearer() {
  const header = getRequest()?.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) throw new Error("Entre na sua conta para ver seus pedidos.");
  return header;
}

async function fromGestech(path: string, fallback: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${storeBaseUrl()}${path}`, {
      headers: { Authorization: bearer() },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Entre")) throw error;
    throw new Error("O sistema da loja não respondeu. Tente novamente em instantes.");
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = z.object({ error: z.string() }).safeParse(payload);
    throw new Error(message.success ? message.data.error : fallback);
  }
  return payload;
}

export const myStoreOrders = createServerFn({ method: "GET" }).handler(async () => {
  const payload = await fromGestech(
    "/api/store/customer/orders",
    "Não foi possível carregar seus pedidos.",
  );
  const parsed = z.object({ orders: z.array(storeOrderSummarySchema) }).safeParse(payload);
  if (!parsed.success) throw new Error("Não foi possível carregar seus pedidos.");
  return parsed.data.orders;
});

export const myStoreOrder = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const payload = await fromGestech(
      `/api/store/customer/orders/${data.id}`,
      "Não foi possível abrir o pedido.",
    );
    const parsed = storeOrderDetailSchema.safeParse(payload);
    if (!parsed.success) throw new Error("Não foi possível abrir o pedido.");
    return parsed.data;
  });
