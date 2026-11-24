import { createFileRoute } from "@tanstack/react-router";
import { catalogSyncProductSchema, catalogSyncRow } from "@/lib/catalog-sync.server";

export const Route = createFileRoute("/api/personalizarte/sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["GESTECH_PERSONALIZARTE_SYNC_SECRET"];
        if (!secret) {
          return Response.json({ error: "Sincronização não configurada." }, { status: 503 });
        }
        if (request.headers.get("x-gestech-sync-secret") !== secret) {
          return Response.json({ error: "Não autorizado." }, { status: 401 });
        }

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ error: "Corpo JSON inválido." }, { status: 400 });
        }

        const parsed = catalogSyncProductSchema.safeParse(body);
        if (!parsed.success) {
          return Response.json({ error: "Dados do produto inválidos." }, { status: 400 });
        }

        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { error } = await supabaseAdmin
            .from("products")
            .upsert(catalogSyncRow(parsed.data), { onConflict: "sku" });
          if (error) throw error;
        } catch (error) {
          console.error("[PersonalizArte sync] Não foi possível atualizar o catálogo.", error);
          return Response.json(
            { error: "Não foi possível atualizar o catálogo." },
            { status: 500 },
          );
        }

        return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
      },
    },
  },
});
