import { describe, expect, it } from "vitest";
import {
  createLocalAdminToken,
  LOCAL_ADMIN_COOKIE,
  LOCAL_ADMIN_EMAIL,
  LOCAL_ADMIN_PASSWORD,
  localAdminCredentialsMatch,
  readLocalAdminCookie,
  verifyLocalAdminToken,
} from "@/lib/local-admin-auth";

describe("login local do administrador", () => {
  it("aceita as credenciais definidas no código", () => {
    expect(localAdminCredentialsMatch(LOCAL_ADMIN_EMAIL, LOCAL_ADMIN_PASSWORD)).toBe(true);
    expect(localAdminCredentialsMatch(LOCAL_ADMIN_EMAIL, "errada")).toBe(false);
    expect(localAdminCredentialsMatch("outro@email.com", LOCAL_ADMIN_PASSWORD)).toBe(false);
  });

  it("gera e valida um token com e-mail do administrador", () => {
    const now = 1_700_000_000_000;
    const token = createLocalAdminToken(now);
    expect(verifyLocalAdminToken(token, now)).toBe(LOCAL_ADMIN_EMAIL);
  });

  it("rejeita token alterado, vazio ou expirado", () => {
    const now = 1_700_000_000_000;
    const token = createLocalAdminToken(now);
    expect(verifyLocalAdminToken(`${token}x`, now)).toBeNull();
    expect(verifyLocalAdminToken("", now)).toBeNull();
    expect(verifyLocalAdminToken(token, now + 8 * 24 * 60 * 60 * 1000)).toBeNull();
  });

  it("lê o cookie do administrador no cabeçalho da requisição", () => {
    const token = createLocalAdminToken();
    const header = `foo=bar; ${LOCAL_ADMIN_COOKIE}=${encodeURIComponent(token)}; other=1`;
    expect(readLocalAdminCookie(header)).toBe(LOCAL_ADMIN_EMAIL);
    expect(readLocalAdminCookie("foo=bar")).toBeNull();
  });
});
