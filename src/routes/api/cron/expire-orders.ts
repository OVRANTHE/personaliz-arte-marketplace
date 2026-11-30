import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Libera o estoque de pedidos cujo prazo de pagamento terminou.
// Agende a cada 5 minutos (Lovable Cron ou pg_cron, ver migração 0004).

export const Route = createFileRoute("/api/cron/expire-orders")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        try {
          const { expirePendingOrders } = await import("@/lib/orders.server");
          const expired = await expirePendingOrders();
          return Response.json({ ok: true, expired }, { headers: { "Cache-Control": "no-store" } });
        } catch (error) {
          console.error("[cron] Falha ao expirar pedidos", error);
          return Response.json({ error: "Falha ao expirar pedidos." }, { status: 500 });
        }
      },
    },
  },
});
