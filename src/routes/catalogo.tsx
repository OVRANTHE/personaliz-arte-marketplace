import { createFileRoute } from '@tanstack/react-router';
import { Storefront } from '@/components/storefront';
import { catalogQuery } from '@/lib/catalog-query';
export const Route = createFileRoute('/catalogo')({
 loader:({context})=>context.queryClient.ensureQueryData(catalogQuery),
 validateSearch: (search:Record<string,unknown>):{categoria?:string}=>({categoria:typeof search['categoria']==='string'?search['categoria']:'Todos'}),
 head:()=>({meta:[{title:'Catálogo de produtos reais | PersonalizArte'},{name:'description',content:'Explore tábuas e copos térmicos personalizados da loja. Marque o local na foto e solicite um orçamento pelo WhatsApp.'},{property:'og:title',content:'Catálogo de produtos reais | PersonalizArte'},{property:'og:description',content:'Produtos reais com personalização na foto e mensagem de áudio.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),
 component:Catalog,
});
function Catalog(){const {categoria}=Route.useSearch();return <Storefront page="catalog" initialCategory={categoria ?? 'Todos'}/>;}