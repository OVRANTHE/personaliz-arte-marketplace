import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { publicCatalogClient } from "./catalog.server";
import { localAdminFromRequest } from "./local-admin-auth.server";

// ID estável apenas para o modo local; nenhuma permissão do banco depende dele.
const LOCAL_ADMIN_ID = "00000000-0000-0000-0000-000000000001";

function authenticatedClient(token: string) {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Supabase não configurado.");
  return createClient<Database>(url, key, {
    global: {
      fetch: (input, init) => {
        const headers = new Headers(
          typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
        );
        new Headers(init?.headers).forEach((value, name) => headers.set(name, value));
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) {
          headers.delete("Authorization");
        }
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
      headers: { Authorization: `Bearer ${token}` },
    },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Aceita o login local por cookie e, na ausência dele, mantém o caminho
 * original com token do Supabase para administradores já provisionados.
 */
export const adminAccess = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const localAdminEmail = localAdminFromRequest();
  if (localAdminEmail) {
    const claims: Record<string, unknown> = { email: localAdminEmail, sub: LOCAL_ADMIN_ID };
    return next({
      context: {
        supabase: publicCatalogClient(),
        userId: LOCAL_ADMIN_ID,
        claims,
        localAdminEmail: localAdminEmail as string | null,
      },
    });
  }

  const request = getRequest();
  const header = request?.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (token.split(".").length !== 3) throw new Error("Entre na administração para continuar.");

  const supabase = authenticatedClient(token);
  const { data, error } = await supabase.auth.getClaims(token);
  if (error || !data?.claims?.sub) throw new Error("Sessão inválida. Entre novamente.");

  const claims: Record<string, unknown> = { ...data.claims };
  return next({
    context: {
      supabase,
      userId: data.claims.sub,
      claims,
      localAdminEmail: null as string | null,
    },
  });
});
