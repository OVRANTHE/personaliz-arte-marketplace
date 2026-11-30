import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { trackEventSchema } from "./bi/types";

// Função pública e isolada do painel (não importa nada do admin), usada pela
// loja para registrar o funil do BI.

const BOT = /bot|crawl|spider|slurp|preview|lighthouse|headless/i;

/**
 * Registro anônimo de navegação (funil). Sem dados pessoais: só um id de
 * sessão aleatório, o tipo do evento e o caminho. Gravado com a service role;
 * falhas nunca atrapalham a loja.
 */
export const trackEvent = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => trackEventSchema.parse(input))
  .handler(async ({ data }) => {
    try {
      if (BOT.test(getRequest()?.headers.get("user-agent") ?? "")) return { ok: true };
      const path = data.path.startsWith("/") ? data.path.split("?")[0]!.slice(0, 300) : "";
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("analytics_events").insert({
        session_id: data.sessionId,
        event: data.event,
        path,
        product_id: data.productId,
      });
    } catch {
      // Captura é best-effort.
    }
    return { ok: true };
  });
