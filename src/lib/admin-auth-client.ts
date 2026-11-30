import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

// Sessão EXCLUSIVA do painel administrativo.
//
// O painel usa um cliente Supabase próprio, com chave de armazenamento
// diferente da área do cliente. Assim, entrar ou sair em /admin/login não
// altera a sessão de /cliente (e vice-versa), mesmo no mesmo navegador.
// O token desta sessão viaja no cabeçalho ADMIN_AUTH_HEADER, que só as server
// functions do painel leem; a permissão "admin" continua conferida no banco.

export const ADMIN_AUTH_HEADER = "x-admin-authorization";
const STORAGE_KEY = "pa-admin-auth";

function createAdminAuthClient() {
  const url = import.meta.env["VITE_SUPABASE_URL"] || process.env["SUPABASE_URL"];
  const key =
    import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] || process.env["SUPABASE_PUBLISHABLE_KEY"];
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
    },
    auth: {
      storageKey: STORAGE_KEY,
      storage: typeof window === "undefined" ? undefined : window.localStorage,
      persistSession: typeof window !== "undefined",
      autoRefreshToken: typeof window !== "undefined",
      // Links de e-mail (confirmação/recuperação) pertencem à área do cliente.
      detectSessionInUrl: false,
    },
  });
}

let instance: ReturnType<typeof createAdminAuthClient> | undefined;

/** Cliente Supabase do painel (criado sob demanda, só usado no navegador). */
export function adminAuth() {
  if (!instance) instance = createAdminAuthClient();
  return instance;
}

/** Token atual da sessão do painel, ou null. */
export async function adminAccessToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  try {
    const { data } = await adminAuth().auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

/** Remove o cookie do antigo login local (versões anteriores do painel). */
export function clearLegacyAdminCookie() {
  if (typeof document === "undefined") return;
  document.cookie = "pa_local_admin=; path=/; max-age=0; SameSite=Lax";
}
