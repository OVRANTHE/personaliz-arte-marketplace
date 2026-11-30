/**
 * Login local de desenvolvimento do painel administrativo.
 *
 * Esta conta vive apenas no código: não depende do Supabase Auth nem da role
 * `admin` no banco. É substituída pelo login real quando o projeto tiver um
 * administrador provisionado no ambiente de produção.
 */

export const LOCAL_ADMIN_EMAIL = "admin@personalizarte.com";
export const LOCAL_ADMIN_PASSWORD = "Admin@123456";
export const LOCAL_ADMIN_COOKIE = "pa_local_admin";
const LOCAL_ADMIN_SECRET = "personalizarte-local-admin-v1";
const MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

/** Hash determinístico e simples, suficiente para o modo de desenvolvimento. */
function hash(value: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b + code + i, 0x85ebca6b) >>> 0;
  }
  return `${a.toString(16).padStart(8, "0")}${b.toString(16).padStart(8, "0")}`;
}

export function createLocalAdminToken(now = Date.now()): string {
  const payload = `${LOCAL_ADMIN_EMAIL}|${now + MAX_AGE_SECONDS * 1000}`;
  return `${btoa(payload)}.${hash(`${payload}|${LOCAL_ADMIN_SECRET}`)}`;
}

export function verifyLocalAdminToken(
  token: string | null | undefined,
  now = Date.now(),
): string | null {
  if (!token) return null;
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;
  let payload: string;
  try {
    payload = atob(encoded);
  } catch {
    return null;
  }
  const separator = payload.lastIndexOf("|");
  const email = payload.slice(0, separator);
  const expires = Number(payload.slice(separator + 1));
  if (email !== LOCAL_ADMIN_EMAIL || !Number.isFinite(expires) || expires <= now) return null;
  if (signature !== hash(`${payload}|${LOCAL_ADMIN_SECRET}`)) return null;
  return email;
}

export function readLocalAdminCookie(cookieHeader: string | null | undefined): string | null {
  if (!cookieHeader) return null;
  const entry = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${LOCAL_ADMIN_COOKIE}=`));
  return verifyLocalAdminToken(entry ? decodeURIComponent(entry.slice(LOCAL_ADMIN_COOKIE.length + 1)) : null);
}

export function writeLocalAdminCookie(token: string): void {
  document.cookie = `${LOCAL_ADMIN_COOKIE}=${encodeURIComponent(token)}; path=/; max-age=${MAX_AGE_SECONDS}; SameSite=Lax`;
}

export function clearLocalAdminCookie(): void {
  document.cookie = `${LOCAL_ADMIN_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
}

export function localAdminCredentialsMatch(email: string, password: string): boolean {
  return email.trim().toLowerCase() === LOCAL_ADMIN_EMAIL.toLowerCase() && password === LOCAL_ADMIN_PASSWORD;
}
