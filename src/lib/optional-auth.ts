import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { publicCatalogClient } from "./catalog.server";

/**
 * Identifica o usuário quando há sessão, sem exigir login (checkout de
 * convidado). O token chega pelo attachSupabaseAuth registrado em src/start.ts.
 */
export const optionalSupabaseAuth = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    let userId: string | null = null;
    try {
      const header = getRequest()?.headers.get("authorization") ?? "";
      const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
      if (token.split(".").length === 3) {
        const { data, error } = await publicCatalogClient().auth.getClaims(token);
        const sub = data?.claims?.sub;
        if (!error && typeof sub === "string" && sub) userId = sub;
      }
    } catch {
      userId = null;
    }
    return next({ context: { userId } });
  },
);
