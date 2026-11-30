import { createFileRoute } from "@tanstack/react-router";
import { Storefront } from "@/components/storefront";
import { catalogQuery } from "@/lib/catalog-query";
export const Route = createFileRoute("/sobre")({
  loader: ({ context }) => context.queryClient.ensureQueryData(catalogQuery),
  head: () => ({
    meta: [
      { title: "Sobre a PersonalizArte | Presentes com significado" },
      {
        name: "description",
        content:
          "Conheça a PersonalizArte. Transformamos ideias, fotos e histórias em presentes personalizados cheios de carinho.",
      },
      { property: "og:title", content: "Sobre a PersonalizArte | Presentes com significado" },
      {
        property: "og:description",
        content: "Mais do que presentes, um jeito de demonstrar carinho.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <Storefront page="about" />,
});
