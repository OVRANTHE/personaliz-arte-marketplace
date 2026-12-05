import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { storeCheckoutSchema } from "./checkout-schema";

const storeBaseUrl = () =>
  (process.env["GESTECH_STORE_URL"] ?? "http://127.0.0.1:3001").replace(
    /\/+$/,
    "",
  );

export const createStoreOrder = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => storeCheckoutSchema.parse(input))
  .handler(async ({ data }) => {
    // Se o cliente estiver logado, repassa o token da conta: o GestECH confirma
    // a sessão e só mostra pedido não pago no CRM quando há conta. Pedido de
    // visitante que não pagou fica oculto (checkout abandonado).
    const authorization = getRequest()?.headers.get("authorization") ?? "";
    const response = await fetch(`${storeBaseUrl()}/api/store/checkout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(authorization.startsWith("Bearer ") ? { Authorization: authorization } : {}),
      },
      body: JSON.stringify(data),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const errorPayload = z
        .object({ error: z.string().optional() })
        .safeParse(payload);
      throw new Error(
        errorPayload.data?.error ?? "Não foi possível criar o pedido.",
      );
    }
    const order = z
      .object({
        order_id: z.string().uuid(),
        public_token: z.string().uuid(),
        order_number: z.string(),
        status: z.literal("pending"),
        subtotal: z.number(),
        shipping: z.number(),
        total: z.number(),
        items: z.array(
          z.object({
            sku: z.string(),
            name: z.string(),
            quantity: z.number(),
            unit_price: z.number(),
          }),
        ),
      })
      .parse(payload);
    return {
      orderId: order.order_id,
      token: order.public_token,
      number: order.order_number,
      status: order.status,
      subtotal: order.subtotal,
      shipping: order.shipping,
      total: order.total,
      items: order.items.map((item) => ({
        sku: item.sku,
        name: item.name,
        quantity: item.quantity,
        unitPrice: item.unit_price,
      })),
    };
  });

export const payStoreOrder = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        orderId: z.string().uuid(),
        token: z.string().uuid(),
        method: z.enum(["pix", "credit_card"]),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const response = await fetch(
      `${storeBaseUrl()}/api/store/orders/${data.orderId}/pay`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: data.token, method: data.method }),
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      },
    );
    const payload = (await response.json().catch(() => ({}))) as {
      error?: string;
      status?: "paid";
      paidAt?: string;
      total?: number;
      alreadyPaid?: boolean;
    };
    if (!response.ok) {
      throw new Error(payload.error ?? "Pagamento não aprovado.");
    }
    return payload as {
      status: "paid";
      paidAt: string;
      total: number;
      alreadyPaid?: boolean;
    };
  });

/**
 * Avisos pelo Telegram (feitos pelo GestECH): link do bot para o pedido e se
 * o cliente já ativou. Se o GestECH não tiver bot configurado ou não
 * responder, devolve "desligado" e a loja só esconde o botão.
 */
export const getStoreOrderTelegram = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) =>
    z.object({ orderId: z.string().uuid(), token: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data }) => {
    const off = { enabled: false, url: null as string | null, linked: false };
    try {
      const response = await fetch(
        `${storeBaseUrl()}/api/store/orders/${data.orderId}/telegram?token=${data.token}`,
        { cache: "no-store", signal: AbortSignal.timeout(8000) },
      );
      if (!response.ok) return off;
      const parsed = z
        .object({
          enabled: z.boolean(),
          url: z
            .string()
            .regex(/^https:\/\/t\.me\/\w{5,32}\?start=[0-9a-f]{64}$/)
            .nullable(),
          linked: z.boolean(),
        })
        .safeParse(await response.json());
      return parsed.success ? parsed.data : off;
    } catch {
      return off;
    }
  });

export const getStoreOrder = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) =>
    z
      .object({ orderId: z.string().uuid(), token: z.string().uuid() })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const response = await fetch(
      `${storeBaseUrl()}/api/store/orders/${data.orderId}?token=${data.token}`,
      { cache: "no-store", signal: AbortSignal.timeout(8000) },
    );
    const payload = (await response.json().catch(() => ({}))) as {
      error?: string;
      id?: string;
      number?: string;
      status?: "pending" | "paid";
      subtotal?: number;
      shipping?: number;
      total?: number;
      createdAt?: string;
      paidAt?: string | null;
      items?: Array<{
        sku: string;
        name: string;
        quantity: number;
        unitPrice: number;
      }>;
    };
    if (!response.ok) {
      throw new Error(payload.error ?? "Pedido não encontrado.");
    }
    return payload as {
      id: string;
      number: string;
      status: "pending" | "paid";
      subtotal: number;
      shipping: number;
      total: number;
      createdAt: string;
      paidAt: string | null;
      items: Array<{
        sku: string;
        name: string;
        quantity: number;
        unitPrice: number;
      }>;
    };
  });
