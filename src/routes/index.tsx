import { createFileRoute } from "@tanstack/react-router";
import { Storefront } from '@/components/storefront';

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    {title:'PersonalizArte | Presentes únicos, feitos para você'},
    {name:'description',content:'Canecas, camisetas, almofadas e presentes personalizados. Escolha seus favoritos e monte seu pedido pelo WhatsApp na PersonalizArte.'},
    {property:'og:title',content:'PersonalizArte | Presentes únicos, feitos para você'},
    {property:'og:description',content:'Transforme fotos, nomes e histórias em presentes especiais. Explore o catálogo PersonalizArte.'},
    {property:'og:type',content:'website'}, {name:'twitter:card',content:'summary_large_image'},
  ]}),
  component: () => <Storefront />,
});
