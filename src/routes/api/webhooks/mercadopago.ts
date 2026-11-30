import { createFileRoute } from "@tanstack/react-router";

// Notificações do Mercado Pago (tópico "payment"). É a ÚNICA fonte que confirma
// pagamento, reembolso e estorno de um pedido.
// 1. Valida a assinatura x-signature com MERCADOPAGO_WEBHOOK_SECRET.
// 2. Registra a notificação em payment_notifications (auditoria/conciliação).
// 3. Nunca confia no corpo: consulta o pagamento na API e só então atualiza o pedido.
// 4. Responde 200 para eventos irrelevantes e 500 em falha temporária (o
//    Mercado Pago reenvia).

export const Route = createFileRoute("/api/webhooks/mercadopago")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["MERCADOPAGO_WEBHOOK_SECRET"];
        if (!secret) {
          console.error("[webhook Mercado Pago] MERCADOPAGO_WEBHOOK_SECRET não configurado.");
          return Response.json({ error: "Webhook não configurado." }, { status: 503 });
        }

        const url = new URL(request.url);
        let body: { type?: unknown; action?: unknown; data?: { id?: unknown } } = {};
        try {
          body = (await request.json()) as typeof body;
        } catch {
          body = {};
        }

        const type =
          url.searchParams.get("type") ??
          url.searchParams.get("topic") ??
          (typeof body.type === "string" ? body.type : "");
        const action = typeof body.action === "string" ? body.action : "";
        const dataId =
          url.searchParams.get("data.id") ??
          url.searchParams.get("id") ??
          (typeof body.data?.id === "string" || typeof body.data?.id === "number"
            ? String(body.data.id)
            : null);
        const requestId = request.headers.get("x-request-id");

        const { verifyWebhookSignature } = await import("@/lib/payments/mercadopago.server");
        const { recordNotification, finishNotification, syncProviderPayment } =
          await import("@/lib/orders.server");
        const valid = await verifyWebhookSignature(
          { signature: request.headers.get("x-signature"), requestId, dataId },
          secret,
        );
        const notificationId = await recordNotification({
          topic: type,
          action,
          resourceId: dataId ?? "",
          requestId: requestId ?? "",
          signatureValid: valid,
        });
        if (!valid) {
          return Response.json({ error: "Assinatura inválida." }, { status: 401 });
        }

        if (type !== "payment" || !dataId || !/^\d{1,30}$/.test(dataId)) {
          await finishNotification(notificationId, "ignored", null);
          return Response.json({ ok: true, ignored: true });
        }

        try {
          const orderId = await syncProviderPayment(dataId);
          await finishNotification(
            notificationId,
            orderId ? "processed" : "order_not_found",
            orderId,
          );
          return Response.json(
            { ok: true, order: orderId },
            { headers: { "Cache-Control": "no-store" } },
          );
        } catch (error) {
          console.error("[webhook Mercado Pago] Falha ao sincronizar pagamento", dataId, error);
          await finishNotification(
            notificationId,
            `error: ${error instanceof Error ? error.message : "falha"}`,
            null,
          );
          return Response.json({ error: "Falha temporária." }, { status: 500 });
        }
      },
    },
  },
});
