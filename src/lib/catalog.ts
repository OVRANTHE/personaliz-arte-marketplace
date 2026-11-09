import mug from '@/assets/mug.jpg';
import shirt from '@/assets/shirt.jpg';
import cushion from '@/assets/cushion.jpg';
import tile from '@/assets/tile.jpg';
import bottle from '@/assets/bottle.jpg';
import gift from '@/assets/gift.jpg';

export const categories = ['Canecas', 'Camisetas', 'Almofadas', 'Azulejos', 'Presentes Personalizados'] as const;
export type Category = typeof categories[number];
export type Product = { id: number; name: string; description: string; price: number; category: Category; image: string; featured?: boolean; badge?: string };
export const categoryImages = [mug, shirt, cushion, tile, gift];
export const fallbackImage = gift;
export const products: Product[] = [
  {id:1,name:'Caneca Personalizada',description:'Sua ideia favorita em uma caneca de 325 ml.',price:35.90,category:'Canecas',image:mug,featured:true,badge:'Mais vendido'},
  {id:2,name:'Camiseta Personalizada',description:'Algodão macio e uma estampa que é a sua cara.',price:59.90,category:'Camisetas',image:shirt,featured:true},
  {id:3,name:'Almofada Personalizada',description:'Carinho e boas lembranças em cada detalhe.',price:49.90,category:'Almofadas',image:cushion,featured:true,badge:'Para presentear'},
  {id:4,name:'Azulejo Decorativo',description:'Transforme uma lembrança em decoração.',price:39.90,category:'Azulejos',image:tile,featured:true},
  {id:5,name:'Caneca com Foto',description:'Foto especial em cerâmica branca de 325 ml.',price:39.90,category:'Canecas',image:mug},
  {id:6,name:'Caneca com Nome',description:'Um nome, uma frase e um presente único.',price:35.90,category:'Canecas',image:mug},
  {id:7,name:'Caneca para Empresas',description:'Sua marca presente na rotina dos clientes.',price:32.90,category:'Canecas',image:mug},
  {id:8,name:'Kit Duas Canecas',description:'Duas canecas combinando para compartilhar.',price:65.90,category:'Canecas',image:mug},
  {id:9,name:'Camiseta com Foto',description:'Sua foto favorita em tecido confortável.',price:64.90,category:'Camisetas',image:shirt},
  {id:10,name:'Camiseta com Frase',description:'Aquela frase que combina com você.',price:59.90,category:'Camisetas',image:shirt},
  {id:11,name:'Camiseta de Aniversário',description:'Uma estampa especial para celebrar.',price:59.90,category:'Camisetas',image:shirt},
  {id:12,name:'Camiseta Corporativa',description:'Identidade e conforto para sua equipe.',price:54.90,category:'Camisetas',image:shirt},
  {id:13,name:'Almofada com Foto',description:'Foto personalizada em almofada de 40 × 40 cm.',price:54.90,category:'Almofadas',image:cushion},
  {id:14,name:'Almofada com Nome',description:'Nome e arte em uma peça cheia de afeto.',price:49.90,category:'Almofadas',image:cushion},
  {id:15,name:'Almofada Dia dos Namorados',description:'Um presente para guardar bem pertinho.',price:54.90,category:'Almofadas',image:cushion},
  {id:16,name:'Azulejo com Foto',description:'Sua fotografia em cerâmica de 20 × 20 cm.',price:44.90,category:'Azulejos',image:tile},
  {id:17,name:'Azulejo com Frase',description:'Palavras que inspiram o seu cantinho.',price:39.90,category:'Azulejos',image:tile},
  {id:18,name:'Azulejo de Família',description:'Uma homenagem especial para sua família.',price:44.90,category:'Azulejos',image:tile},
  {id:19,name:'Garrafa Personalizada',description:'Garrafa de 500 ml com sua arte favorita.',price:69.90,category:'Presentes Personalizados',image:bottle,badge:'Novidade'},
  {id:20,name:'Kit Presente com Caneca',description:'Caneca, chocolates e embalagem de presente.',price:89.90,category:'Presentes Personalizados',image:gift},
  {id:21,name:'Kit Presente de Aniversário',description:'Um conjunto especial para celebrar alguém.',price:99.90,category:'Presentes Personalizados',image:gift},
  {id:22,name:'Kit Boas-vindas Corporativo',description:'Uma lembrança personalizada para sua equipe.',price:119.90,category:'Presentes Personalizados',image:gift},
];
export type CartItem = { productId: number; quantity: number; personalization: string; size?: string | undefined };
export const money = (amount: number) => new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'}).format(amount);
export const whatsappNumber = '5512991130311';
export function cartTotal(items: CartItem[]) { return items.reduce((sum,item)=>sum+(products.find(p=>p.id===item.productId)?.price ?? 0)*item.quantity,0); }
export function addCartItem(items: CartItem[], item: CartItem): CartItem[] {
  const match = items.findIndex(i=>i.productId===item.productId && i.personalization===item.personalization && i.size===item.size);
  return match < 0 ? [...items,item] : items.map((i,index)=>index===match ? {...i,quantity:i.quantity+item.quantity}:i);
}
export function orderMessage(items: CartItem[], note='') {
  const lines=items.map(item=>{const p=products.find(p=>p.id===item.productId);return p ? `- ${p.name} (${item.quantity}x)${item.size ? ` — Tamanho: ${item.size}`:''}${item.personalization ? `\n  Personalização: ${item.personalization}`:''} — ${money(p.price*item.quantity)}`:'';}).filter(Boolean);
  return `Olá, gostaria de solicitar um orçamento/pedido:\n\n${lines.join('\n')}\n\nTotal: ${money(cartTotal(items))}${note.trim() ? `\n\nObservações: ${note.trim()}`:''}\n\nGostaria de combinar os detalhes da personalização e entrega.`;
}
export const whatsappUrl = (text: string) => `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(text)}`;
export function filterProducts(search: string, category: string) {
  const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  return products.filter(p=>(category==='Todos' || p.category===category) && normalize(`${p.name} ${p.description} ${p.category}`).includes(normalize(search)));
}