import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

// O catálogo remoto não faz parte desta regra; só a consulta da rota de produto.
vi.mock("@/lib/catalog.functions", () => ({
  listProducts: async () => [],
  getProduct: async ({ data }: { data: { slug: string } }) => ({
    id: 101,
    slug: data.slug,
    name: "Tábua real",
    image: "/catalogo/tabua-retangular-44cm.jpg",
    price: 100,
  }),
}));

describe("consulta do produto usada pela loja", () => {
  it("busca o produto pelo slug da rota", async () => {
    const { productQuery } = await import("@/lib/catalog-query");

    await expect(new QueryClient().fetchQuery(productQuery("tabua-real"))).resolves.toMatchObject({
      slug: "tabua-real",
    });
  });
});
