import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { checkoutSchema } from "./checkout-schema";

const storeBaseUrl = () =>
  (process.env["GESTECH_STORE_URL"] ?? "http://127.0.0.1:3001").replace(
    /\/+$/,
    "",
  );

export const createStoreOrder = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => checkoutSchema.parse(input))
  .handler(async ({ data }) => {
    const response = await fetch(`${storeBaseUrl()}/api/store/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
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
