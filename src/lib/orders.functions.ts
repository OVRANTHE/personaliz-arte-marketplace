import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { optionalSupabaseAuth } from "./optional-auth";
import { checkoutSchema, quoteSchema } from "./checkout-schema";

// Funções de servidor da loja. Os módulos *.server são carregados sob demanda
// dentro dos handlers para nunca entrarem no pacote do navegador.

function publicError(error: unknown, fallback: string): never {
  if (error instanceof Error && "expose" in error) throw new Error(error.message);
  console.error("[loja]", error);
  throw new Error(fallback);
}

const orderAccessSchema = z.object({
  orderId: z.string().uuid(),
  token: z.string().uuid().optional(),
});

export const getPaymentConfig = createServerFn({ method: "GET" }).handler(async () => {
  const rawKey: unknown =
    process.env["MERCADOPAGO_PUBLIC_KEY"] ?? import.meta.env["VITE_MERCADOPAGO_PUBLIC_KEY"] ?? "";
  const publicKey = typeof rawKey === "string" ? rawKey : "";
  let maxInstallments = 3;
  try {
    const { publicCatalogClient } = await import("./catalog.server");
    const { data } = await publicCatalogClient()
      .from("store_settings")
      .select("max_installments")
      .eq("id", 1)
      .maybeSingle();
    if (data) maxInstallments = data.max_installments;
  } catch {
    // Mantém o padrão se as configurações não puderem ser lidas.
  }
  return {
    publicKey,
    enabled: Boolean(process.env["MERCADOPAGO_ACCESS_TOKEN"]) && Boolean(publicKey),
    maxInstallments,
  };
});

export const quoteCheckout = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => quoteSchema.parse(input))
  .handler(async ({ data }) => {
    try {
      const { quoteCart } = await import("./orders.server");
      return await quoteCart(data);
    } catch (error) {
      publicError(error, "Não foi possível calcular o frete agora.");
    }
  });

export const createOrder = createServerFn({ method: "POST" })
  .middleware([optionalSupabaseAuth])
  .inputValidator((input: unknown) => checkoutSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { placeOrder } = await import("./orders.server");
      return await placeOrder(data, context.userId);
    } catch (error) {
      publicError(error, "Não foi possível criar o pedido. Tente novamente.");
    }
  });

export const getOrder = createServerFn({ method: "GET" })
  .middleware([optionalSupabaseAuth])
  .inputValidator((input: unknown) => orderAccessSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { getOrderView } = await import("./orders.server");
      return await getOrderView(data.orderId, { token: data.token, userId: context.userId });
    } catch (error) {
      publicError(error, "Não foi possível abrir o pedido.");
    }
  });

export const startPix = createServerFn({ method: "POST" })
  .middleware([optionalSupabaseAuth])
  .inputValidator((input: unknown) => orderAccessSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { startPixPayment } = await import("./orders.server");
      return await startPixPayment(data.orderId, { token: data.token, userId: context.userId });
    } catch (error) {
      publicError(error, "Não foi possível gerar o PIX agora.");
    }
  });

const cardSchema = z.object({
  token: z.string().trim().min(8).max(200),
  installments: z.number().int().min(1).max(12),
  paymentMethodId: z.string().trim().min(2).max(40),
  issuerId: z.string().trim().max(40).optional(),
  payerEmail: z.string().trim().email().max(160),
  identificationType: z.string().trim().max(10).optional(),
  identificationNumber: z
    .string()
    .trim()
    .regex(/^\d{11,14}$/)
    .optional(),
});

export const payCard = createServerFn({ method: "POST" })
  .middleware([optionalSupabaseAuth])
  .inputValidator((input: unknown) => orderAccessSchema.extend({ card: cardSchema }).parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { payWithCard } = await import("./orders.server");
      return await payWithCard(
        data.orderId,
        { token: data.token, userId: context.userId },
        data.card,
      );
    } catch (error) {
      publicError(error, "Não foi possível processar o cartão agora.");
    }
  });

export const cancelOrder = createServerFn({ method: "POST" })
  .middleware([optionalSupabaseAuth])
  .inputValidator((input: unknown) => orderAccessSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { cancelPendingOrder } = await import("./orders.server");
      await cancelPendingOrder(data.orderId, { token: data.token, userId: context.userId });
      return { ok: true };
    } catch (error) {
      publicError(error, "Não foi possível cancelar o pedido.");
    }
  });

export const myOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    try {
      const { listCustomerOrders } = await import("./orders.server");
      return await listCustomerOrders(context.userId);
    } catch (error) {
      publicError(error, "Não foi possível carregar seus pedidos.");
    }
  });
