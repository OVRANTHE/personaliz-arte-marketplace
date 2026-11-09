import { createFileRoute } from '@tanstack/react-router';
import { Storefront } from '@/components/storefront';
export const Route = createFileRoute('/catalogo')({
 validateSearch: (search:Record<string,unknown>):{categoria?:string}=>({categoria:typeof search['categoria']==='string'?search['categoria']:'Todos'}),
 head:()=>({meta:[{title:'Catálogo de presentes personalizados | PersonalizArte'},{name:'description',content:'Explore canecas, camisetas, almofadas, azulejos e kits personalizados. Monte seu pedido e solicite um orçamento pelo WhatsApp.'},{property:'og:title',content:'Catálogo de presentes personalizados | PersonalizArte'},{property:'og:description',content:'Escolha seu presente e adicione seu toque pessoal com a PersonalizArte.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),
 component:Catalog,
});
function Catalog(){const {categoria}=Route.useSearch();return <Storefront page="catalog" initialCategory={categoria ?? 'Todos'}/>;}