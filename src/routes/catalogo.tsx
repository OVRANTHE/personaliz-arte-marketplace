import { createFileRoute } from "@tanstack/react-router";
import { Storefront } from "@/components/storefront";
import { catalogQuery } from "@/lib/catalog-query";

type CatalogSearch = { categoria?: string | undefined; busca?: string | undefined };

export const Route = createFileRoute("/catalogo")({
  loader: ({ context }) => context.queryClient.ensureQueryData(catalogQuery),
  validateSearch: (search: Record<string, unknown>): CatalogSearch => ({
    categoria:
      typeof search["categoria"] === "string" && search["categoria"].trim()
        ? search["categoria"].slice(0, 80)
        : "Todos",
    busca:
      typeof search["busca"] === "string" && search["busca"].trim()
        ? search["busca"].slice(0, 80)
        : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Catálogo de produtos personalizados | PersonalizArte" },
      {
        name: "description",
        content:
          "Tábuas, copos e garrafas personalizados. Personalize com texto, áudio ou imagem de referência e pague com PIX ou cartão.",
      },
      { property: "og:title", content: "Catálogo de produtos personalizados | PersonalizArte" },
      {
        property: "og:description",
        content: "Produtos reais com personalização na foto, mensagem de áudio e pagamento online.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Catalog,
});

function Catalog() {
  const { categoria, busca } = Route.useSearch();
  return (
    <Storefront page="catalog" initialCategory={categoria ?? "Todos"} initialSearch={busca ?? ""} />
  );
}
