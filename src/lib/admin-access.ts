import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { ADMIN_AUTH_HEADER, adminAccessToken } from "./admin-auth-client";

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
 * Autenticação do painel. No navegador, anexa o token da sessão do PAINEL
 * (nunca o da área do cliente). No servidor, valida esse token e entrega um
 * cliente Supabase com ele, para que a RLS (has_role) continue valendo.
 */
export const adminAccess = createMiddleware({ type: "function" })
  .client(async ({ next }) => {
    const token = await adminAccessToken();
    return next({ headers: token ? { [ADMIN_AUTH_HEADER]: `Bearer ${token}` } : {} });
  })
  .server(async ({ next }) => {
    const header = getRequest()?.headers.get(ADMIN_AUTH_HEADER) ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (token.split(".").length !== 3) throw new Error("Entre na administração para continuar.");

    const supabase = authenticatedClient(token);
    const { data, error } = await supabase.auth.getClaims(token);
    if (error || !data?.claims?.sub) throw new Error("Sessão inválida. Entre novamente.");

    const claims: Record<string, unknown> = { ...data.claims };
    return next({ context: { supabase, userId: data.claims.sub, claims } });
  });
