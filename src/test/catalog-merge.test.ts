import { describe, expect, it } from "vitest";
import { mergeCatalog, type GestechProduct } from "@/lib/catalog-merge";
import type { Product } from "@/lib/catalog";

function storeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 101,
    sku: "PA-101",
    name: "Tábua retangular grande",
    description: "Tábua de bambu para personalização.",
    price: 45,
    category: "Tábuas",
    image: "",
    dimensions: "44,5 × 29 × 1,5 cm",
    capacity: "",
    imageNote: "Foto aguardando envio",
    published: true,
    featured: true,
    stock: 0,
    ...overrides,
  };
}

function gestechProduct(overrides: Partial<GestechProduct> = {}): GestechProduct {
  return {
    personalizarteId: 101,
    sku: "PA-101",
    name: "Tábua retangular grande",
    description: "",
    category: "",
    dimensions: "",
    capacity: "",
    imageUrl: "http://localhost:3001/api/personalizarte/products/image/tabua.jpg",
    price: 45,
    stock: 20,
    active: true,
    featured: false,
    ...overrides,
  };
}

describe("mesclagem do catálogo da loja com o GestECH", () => {
  it("usa a foto do CRM quando o produto da loja está sem imagem", () => {
    const merged = mergeCatalog([storeProduct()], [gestechProduct()]);

    expect(merged).toHaveLength(1);
    expect(merged[0]?.image).toBe(
      "http://localhost:3001/api/personalizarte/products/image/tabua.jpg",
    );
    expect(merged[0]?.imageNote).toBe("Foto gerenciada pelo GestECH");
  });

  it("faz o CRM prevalecer sobre nome, preço e foto já cadastrados na loja", () => {
    const merged = mergeCatalog(
      [storeProduct({ image: "https://cdn.example.com/antiga.png" })],
      [gestechProduct({ name: "Tábua retangular (nova)", price: 55 })],
    );

    expect(merged[0]).toMatchObject({
      name: "Tábua retangular (nova)",
      price: 55,
      image: "http://localhost:3001/api/personalizarte/products/image/tabua.jpg",
    });
  });

  it("mantém descrição, categoria e destaque da loja quando o CRM envia campos vazios", () => {
    const merged = mergeCatalog([storeProduct()], [gestechProduct()]);

    expect(merged[0]).toMatchObject({
      description: "Tábua de bambu para personalização.",
      category: "Tábuas",
      dimensions: "44,5 × 29 × 1,5 cm",
      featured: true,
    });
  });

  it("mostra no catálogo um produto novo que existe apenas no CRM", () => {
    const merged = mergeCatalog(
      [storeProduct()],
      [
        gestechProduct(),
        gestechProduct({
          personalizarteId: null,
          sku: "PA-108",
          name: "Caneca personalizada",
          description: "Caneca de cerâmica",
          category: "Canecas",
          imageUrl: "http://localhost:3001/api/personalizarte/products/image/caneca.jpg",
          price: 30,
          stock: 3,
        }),
      ],
    );

    expect(merged.find((p) => p.sku === "PA-108")).toMatchObject({
      name: "Caneca personalizada",
      image: "http://localhost:3001/api/personalizarte/products/image/caneca.jpg",
      price: 30,
      stock: 3,
      published: true,
    });
  });

  it("dá ao produto novo do CRM um id numérico positivo e estável", () => {
    const crm = [
      gestechProduct(),
      gestechProduct({ personalizarteId: null, sku: "PA-108", name: "Caneca personalizada" }),
    ];
    const first = mergeCatalog([storeProduct()], crm).find((p) => p.sku === "PA-108");
    const second = mergeCatalog([storeProduct()], crm).find((p) => p.sku === "PA-108");

    expect(first?.id).toBeGreaterThan(0);
    expect(Number.isInteger(first?.id)).toBe(true);
    expect(second?.id).toBe(first?.id);
    expect(first?.id).not.toBe(101);
  });

  it("oculta do catálogo um produto desativado no CRM", () => {
    const merged = mergeCatalog([storeProduct()], [gestechProduct({ active: false })]);

    expect(merged.some((p) => p.id === 101)).toBe(false);
  });

  it("preserva produtos que existem apenas na loja", () => {
    const onlyStore = storeProduct({
      id: 200,
      sku: "PA-200",
      name: "Produto da loja",
      image: "https://cdn.example.com/loja.png",
    });
    const merged = mergeCatalog([onlyStore], []);

    expect(merged).toEqual([onlyStore]);
  });
});
