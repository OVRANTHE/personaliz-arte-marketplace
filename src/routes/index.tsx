import { createFileRoute } from "@tanstack/react-router";
import { Storefront } from "@/components/storefront";
import { catalogQuery } from "@/lib/catalog-query";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(catalogQuery),
  head: () => ({
    meta: [
      { title: "PersonalizArte | Presentes únicos, feitos para você" },
      {
        name: "description",
        content:
          "Tábuas, copos e garrafas personalizados. Marque o local na foto, envie áudio ou imagens de referência e pague com PIX ou cartão.",
      },
      { property: "og:title", content: "PersonalizArte | Presentes únicos, feitos para você" },
      {
        property: "og:description",
        content:
          "Transforme fotos, nomes e histórias em presentes especiais. Explore o catálogo PersonalizArte.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <Storefront />,
});
