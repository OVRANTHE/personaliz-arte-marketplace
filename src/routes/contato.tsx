import { createFileRoute } from "@tanstack/react-router";
import { Storefront } from "@/components/storefront";
import { catalogQuery } from "@/lib/catalog-query";
export const Route = createFileRoute("/contato")({
  loader: ({ context }) => context.queryClient.ensureQueryData(catalogQuery),
  head: () => ({
    meta: [
      { title: "Fale com a PersonalizArte | Orçamentos pelo WhatsApp" },
      {
        name: "description",
        content:
          "Entre em contato com a PersonalizArte pelo WhatsApp (12) 99113-0311. Tire dúvidas e combine os detalhes do seu presente personalizado.",
      },
      { property: "og:title", content: "Fale com a PersonalizArte | Orçamentos pelo WhatsApp" },
      {
        property: "og:description",
        content: "Vamos criar algo especial juntos? Converse com nossa loja.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <Storefront page="contact" />,
});
