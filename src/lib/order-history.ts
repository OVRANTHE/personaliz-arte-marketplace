import { z } from "zod";

// Pedidos feitos neste navegador (inclusive como convidado), para o cliente
// reabrir o acompanhamento sem precisar procurar o link.

const KEY = "personalizarte-orders";
const entrySchema = z.object({
  id: z.string().uuid(),
  token: z.string().uuid(),
  number: z.string().max(30),
  createdAt: z.string(),
});
export type LocalOrder = z.infer<typeof entrySchema>;

export function readLocalOrders(): LocalOrder[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((entry: unknown) => {
      const result = entrySchema.safeParse(entry);
      return result.success ? [result.data] : [];
    });
  } catch {
    return [];
  }
}

export function rememberOrder(order: Omit<LocalOrder, "createdAt">) {
  try {
    const list = [
      { ...order, createdAt: new Date().toISOString() },
      ...readLocalOrders().filter((o) => o.id !== order.id),
    ].slice(0, 20);
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Sem armazenamento local o link do pedido continua no e-mail/WhatsApp.
  }
}
