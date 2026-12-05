import { z } from "zod";
import type { OrderStatus, OrderSummary } from "./order-status";

// Pedidos da área do cliente, vindos do GestECH (onde o checkout grava os
// pedidos). Tipos e validação seguros para o navegador.

const statusSchema = z.enum([
  "pending_payment",
  "paid",
  "in_production",
  "ready_to_ship",
  "shipped",
  "delivered",
  "cancelled",
  "expired",
  "refunded",
]) satisfies z.ZodType<OrderStatus>;

export const storeOrderSummarySchema = z.object({
  id: z.string().uuid(),
  number: z.string(),
  status: statusSchema,
  total: z.number(),
  createdAt: z.string(),
  itemCount: z.number(),
  publicToken: z.string().uuid(),
}) satisfies z.ZodType<OrderSummary>;

export const storeOrderDetailSchema = z.object({
  id: z.string().uuid(),
  number: z.string(),
  status: statusSchema,
  subtotal: z.number(),
  shipping: z.number(),
  discount: z.number(),
  couponCode: z.string().nullable(),
  total: z.number(),
  createdAt: z.string(),
  paidAt: z.string().nullable(),
  shippedAt: z.string().nullable(),
  deliveredAt: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  paymentMethod: z.enum(["pix", "credit_card"]).nullable(),
  paymentProvider: z.string(),
  paymentReference: z.string().nullable(),
  customerName: z.string(),
  shippingAddress: z
    .object({
      street: z.string(),
      number: z.string(),
      complement: z.string(),
      neighborhood: z.string(),
      city: z.string(),
      state: z.string(),
      zipcode: z.string(),
    })
    .nullable(),
  trackingCode: z.string(),
  carrier: z.string(),
  publicToken: z.string().uuid(),
  items: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      quantity: z.number(),
      unitPrice: z.number(),
      total: z.number(),
      personalization: z.string(),
    }),
  ),
  events: z.array(z.object({ status: statusSchema, createdAt: z.string() })),
});

export type StoreOrderDetail = z.infer<typeof storeOrderDetailSchema>;
