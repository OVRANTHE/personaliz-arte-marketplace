import { getRequest } from "@tanstack/react-start/server";
import { readLocalAdminCookie } from "./local-admin-auth";

/** Verifica o cookie do administrador local em server functions. */
export function localAdminFromRequest(): string | null {
  const request = getRequest();
  return readLocalAdminCookie(request?.headers.get("cookie"));
}
