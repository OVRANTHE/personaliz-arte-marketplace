import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "@/routeTree.gen";
import { profileSchema, savedAddressSchema } from "@/lib/account-schema";
import { imageLibrary, suggestedImages } from "@/lib/image-library";
import { validateMedia } from "@/lib/product-schema";
import {
  adminCategorySchema,
  couponSchema,
  orderTransitions,
  adminProductSchema,
  discountPercent,
  moveItem,
  parseIntInput,
  parseMoneyInput,
  stockState,
} from "@/lib/admin-schema";

const base = {
  name: "Tábua retangular",
  sku: "PA-200",
  description: "Tábua de bambu",
  categoryId: 1,
  price: 45,
  compareAtPrice: null,
  costPrice: 20,
  dimensions: "",
  capacity: "",
  weightGrams: null,
  imageNote: "",
  specifications: [{ label: "Material", value: "Bambu" }],
  published: true,
  featured: false,
  allowsPersonalization: true,
  trackStock: true,
  lowStockThreshold: 3,
};

describe("painel administrativo", () => {
  it("converte valores digitados em reais", () => {
    expect(parseMoneyInput("45,90")).toBe(45.9);
    expect(parseMoneyInput("1.234,56")).toBe(1234.56);
    expect(parseMoneyInput("R$ 10.5")).toBe(10.5);
    expect(parseMoneyInput("")).toBeNull();
    expect(() => parseMoneyInput("abc")).toThrow();
    expect(parseIntInput("12")).toBe(12);
    expect(() => parseIntInput("1.5")).toThrow();
  });

  it("valida promoção: preço original maior que o promocional", () => {
    expect(adminProductSchema.safeParse(base).success).toBe(true);
    expect(adminProductSchema.safeParse({ ...base, compareAtPrice: 60 }).success).toBe(true);
    expect(adminProductSchema.safeParse({ ...base, compareAtPrice: 40 }).success).toBe(false);
    expect(adminProductSchema.safeParse({ ...base, price: null, compareAtPrice: 60 }).success).toBe(
      false,
    );
    expect(adminProductSchema.safeParse({ ...base, categoryId: 0 }).success).toBe(false);
    expect(adminProductSchema.safeParse({ ...base, price: -1 }).success).toBe(false);
    expect(discountPercent(45, 60)).toBe(25);
    expect(discountPercent(45, null)).toBe(0);
  });

  it("classifica o estoque", () => {
    expect(stockState({ trackStock: false, stock: 0, lowStockThreshold: 3 })).toBe("untracked");
    expect(stockState({ trackStock: true, stock: 0, lowStockThreshold: 3 })).toBe("out");
    expect(stockState({ trackStock: true, stock: 3, lowStockThreshold: 3 })).toBe("low");
    expect(stockState({ trackStock: true, stock: 4, lowStockThreshold: 3 })).toBe("ok");
  });

  it("reordena listas sem sair dos limites", () => {
    expect(moveItem([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(moveItem([1, 2, 3], 2, -1)).toEqual([1, 3, 2]);
    const list = [1, 2, 3];
    expect(moveItem(list, 0, -1)).toBe(list);
  });

  it("valida categorias", () => {
    expect(
      adminCategorySchema.safeParse({ name: "Tábuas", slug: "", description: "", active: true })
        .success,
    ).toBe(true);
    expect(
      adminCategorySchema.safeParse({ name: "", slug: "", description: "", active: true }).success,
    ).toBe(false);
  });

  it("registra as rotas do painel", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/admin").at(-1)?.routeId).toBe("/admin/");
    expect(router.matchRoutes("/admin/produtos").at(-1)?.routeId).toBe("/admin/produtos/");
    expect(router.matchRoutes("/admin/produtos/novo").at(-1)?.routeId).toBe("/admin/produtos/$id");
    expect(router.matchRoutes("/admin/categorias").at(-1)?.routeId).toBe("/admin/categorias");
  });

  it("registra as rotas administrativas e da área do cliente", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const id = "6f1c2b1e-8f3a-4c1d-9a7e-2b5d3c4e5f60";
    const expected: Record<string, string> = {
      "/admin/dashboard": "/admin/dashboard",
      "/admin/pedidos": "/admin/pedidos/",
      [`/admin/pedidos/${id}`]: "/admin/pedidos/$id",
      "/admin/estoque": "/admin/estoque",
      "/admin/clientes": "/admin/clientes/",
      [`/admin/clientes/${id}`]: "/admin/clientes/$id",
      "/admin/cupons": "/admin/cupons",
      "/admin/relatorios": "/admin/relatorios",
      "/admin/configuracoes": "/admin/configuracoes",
      "/cliente": "/cliente/",
      "/cliente/minha-conta": "/cliente/minha-conta",
      "/conta": "/conta/",
      "/conta/pedidos": "/conta/$",
      "/admin/login": "/admin_/login",
      [`/cliente/comprovante/${id}`]: "/cliente/comprovante/$id",
      "/cliente/perfil": "/cliente/perfil",
      "/cliente/pedidos": "/cliente/pedidos/",
      [`/cliente/pedidos/${id}`]: "/cliente/pedidos/$id",
      "/cliente/enderecos": "/cliente/enderecos",
    };
    for (const [path, routeId] of Object.entries(expected)) {
      expect(router.matchRoutes(path).at(-1)?.routeId, path).toBe(routeId);
    }
  });

  it("espelha as transições de status do banco", () => {
    // "Pago" e "Reembolsado" chegam só pelo webhook do Mercado Pago.
    expect(orderTransitions.pending_payment).toEqual(["cancelled"]);
    expect(orderTransitions.paid).toContain("ready_to_ship");
    expect(Object.values(orderTransitions).flat()).not.toContain("paid");
    expect(Object.values(orderTransitions).flat()).not.toContain("refunded");
    expect(orderTransitions.delivered).toEqual([]);
    expect(orderTransitions.cancelled).toEqual([]);
  });

  it("valida cupons", () => {
    const coupon = {
      code: "bemvindo10",
      description: "",
      type: "percent" as const,
      value: 10,
      minSubtotal: 50,
      maxDiscount: null,
      usageLimit: null,
      perCustomerLimit: 1,
      startsAt: null,
      endsAt: null,
      active: true,
    };
    const parsed = couponSchema.safeParse(coupon);
    expect(parsed.success && parsed.data.code).toBe("BEMVINDO10");
    expect(couponSchema.safeParse({ ...coupon, value: 150 }).success).toBe(false);
    expect(couponSchema.safeParse({ ...coupon, type: "fixed", value: 0 }).success).toBe(false);
    expect(couponSchema.safeParse({ ...coupon, code: "x" }).success).toBe(false);
  });

  it("valida perfil e endereço do cliente", () => {
    expect(
      profileSchema.safeParse({
        name: "Maria Silva",
        phone: "(12) 99113-0311",
        document: "529.982.247-25",
        marketingOptIn: false,
      }).success,
    ).toBe(true);
    expect(
      profileSchema.safeParse({
        name: "Maria",
        phone: "",
        document: "111.111.111-11",
        marketingOptIn: false,
      }).success,
    ).toBe(false);
    const address = {
      label: "Casa",
      recipient: "Maria Silva",
      zipcode: "12400-000",
      street: "Rua A",
      number: "10",
      complement: "",
      neighborhood: "Centro",
      city: "Pindamonhangaba",
      state: "sp",
      isDefault: true,
    };
    const parsed = savedAddressSchema.safeParse(address);
    expect(parsed.success && parsed.data.zipcode).toBe("12400000");
    expect(parsed.success && parsed.data.state).toBe("SP");
    expect(savedAddressSchema.safeParse({ ...address, state: "XX" }).success).toBe(false);
  });

  it("aceita anexos de imagem e PDF do cliente", () => {
    const pdf = new File(["%PDF-1.4"], "logo.pdf", { type: "application/pdf" });
    const png = new File(["x"], "arte.png", { type: "image/png" });
    const exe = new File(["x"], "virus.exe", { type: "application/x-msdownload" });
    expect(() => validateMedia(pdf, "reference")).not.toThrow();
    expect(() => validateMedia(png, "reference")).not.toThrow();
    expect(() => validateMedia(exe, "reference")).toThrow();
    expect(() => validateMedia(pdf, "photo")).toThrow();
  });

  it("mapeia as fotos da pasta para os produtos", () => {
    expect(imageLibrary).toHaveLength(10);
    expect(suggestedImages("TAB-RET-G")[0]?.file).toBe("tabua-retangular-44cm.jpg");
    expect(suggestedImages("COP-TER-473").map((i) => i.file)).toEqual([
      "copos-termicos-473ml.jpg",
      "copo-termico-gravado.jpg",
    ]);
    for (const sku of [
      "TAB-RET-G",
      "TAB-RET-P",
      "TAB-RED",
      "GAR-700",
      "COP-350",
      "COP-TER-473",
      "CHU-FGC",
    ]) {
      expect(suggestedImages(sku)[0]?.main, sku).toBe(true);
    }
  });
});
