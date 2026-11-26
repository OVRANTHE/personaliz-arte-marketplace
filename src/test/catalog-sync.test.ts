import { describe, expect, it } from "vitest";
import { catalogSyncProductSchema, catalogSyncRow } from "@/lib/catalog-sync.server";

describe("sincronização do catálogo PersonalizArte", () => {
  it("salva no catálogo a URL da foto enviada pelo GestECH", () => {
    const product = catalogSyncProductSchema.parse({
      personalizarteId: 108,
      sku: "PA-108",
      name: "Caneca personalizada",
      imageUrl: "https://crm.example.com/api/personalizarte/products/image/photo.png",
    });

    expect(catalogSyncRow(product)).toMatchObject({
      id: 108,
      sku: "PA-108",
      image: "https://crm.example.com/api/personalizarte/products/image/photo.png",
      image_path: "",
      published: true,
    });
  });

  it("rejeita produtos sem identificador comercial", () => {
    expect(catalogSyncProductSchema.safeParse({ name: "Caneca" }).success).toBe(false);
  });
});
