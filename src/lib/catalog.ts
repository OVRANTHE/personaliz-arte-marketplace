import board from '@/assets/tabua-real.png.asset.json';
import thermal from '@/assets/garrafa-termica-recebida.png.asset.json';
import { z } from 'zod';

export const categories = ['Tábuas', 'Copos térmicos'] as const;
export type Category = string;
export type Product = { id: number; name: string; description: string; price: number | null; category: string; image: string; dimensions: string; capacity: string; imageNote: string; imagePath?: string; published?: boolean; featured?: boolean; badge?: string };
export const categoryImages = [board.url, thermal.url];
export const fallbackImage = board.url;
export const products: Product[] = [
  { id:101, name:'Tábua personalizada', description:'Tábua de bambu para personalização.', price:null, category:'Tábuas', image:board.url, dimensions:'35,5 × 21,5 cm', capacity:'', imageNote:'Foto real enviada pela loja', featured:true },
  { id:102, name:'Copo térmico menor', description:'Copo térmico no modelo menor. Capacidade a confirmar com a loja.', price:null, category:'Copos térmicos', image:thermal.url, dimensions:'', capacity:'', imageNote:'Foto recebida: modelo a confirmar', featured:true },
  { id:103, name:'Copo térmico maior', description:'Copo térmico no modelo maior. Capacidade a confirmar com a loja.', price:null, category:'Copos térmicos', image:thermal.url, dimensions:'', capacity:'', imageNote:'Foto recebida: modelo a confirmar', featured:true },
];
export const pointSchema = z.object({ x:z.number().min(0).max(100), y:z.number().min(0).max(100) });
export type PersonalizationPoint = z.infer<typeof pointSchema>;
export const cartItemSchema = z.object({ productId:z.number().int().positive(), quantity:z.number().int().min(1).max(999), personalization:z.string().max(1500), point:pointSchema.optional(), customizationId:z.string().uuid().optional(), hasAudio:z.boolean().optional(), size:z.string().max(20).optional() });
export type CartItem = z.infer<typeof cartItemSchema>;
export const money = (amount:number) => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(amount);
export const productPrice = (price:number|null) => price === null ? 'Sob consulta' : money(price);
export const whatsappNumber = '5512991130311';
export function cartTotal(items:CartItem[], catalog:Product[]=products) { return items.reduce((sum,item)=>sum+(catalog.find(p=>p.id===item.productId)?.price ?? 0)*item.quantity,0); }
export function hasUnpricedItems(items:CartItem[], catalog:Product[]=products) { return items.some(i=>catalog.find(p=>p.id===i.productId)?.price == null); }
export function addCartItem(items:CartItem[], item:CartItem):CartItem[] {
  const match=items.findIndex(i=>i.productId===item.productId && i.personalization===item.personalization && i.size===item.size && JSON.stringify(i.point)===JSON.stringify(item.point) && i.customizationId===item.customizationId);
  return match<0 ? [...items,item] : items.map((i,index)=>index===match ? {...i,quantity:Math.min(999,i.quantity+item.quantity)}:i);
}
export function orderMessage(items:CartItem[], note='', catalog:Product[]=products, origin='https://personaliz-arte-marketplace.lovable.app') {
  const lines=items.map(item=>{const p=catalog.find(p=>p.id===item.productId);return p ? `- ${p.name} (${item.quantity}x)${item.personalization ? `\n  Personalização: ${item.personalization}`:''}${item.point ? `\n  Local na foto: ${item.point.x.toFixed(1)}% da esquerda, ${item.point.y.toFixed(1)}% do topo`:''}${item.customizationId ? `\n  Foto marcada${item.hasAudio ? ' e áudio':''}: ${origin}/personalizacao/${item.customizationId}`:''} — ${p.price === null ? 'Sob consulta':money(p.price*item.quantity)}`:'';}).filter(Boolean);
  return `Olá, gostaria de solicitar um orçamento/pedido:\n\n${lines.join('\n')}\n\n${hasUnpricedItems(items,catalog) ? 'Valor do pedido: a confirmar com a loja':`Total estimado: ${money(cartTotal(items,catalog))}`}${note.trim() ? `\n\nObservações: ${note.trim().slice(0,1500)}`:''}\n\nGostaria de combinar os detalhes da personalização e entrega.`;
}
export const whatsappUrl = (text:string) => `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(text)}`;
export function filterProducts(search:string, category:string, catalog:Product[]=products) {
  const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  return catalog.filter(p=>(category==='Todos'||p.category===category)&&normalize(`${p.name} ${p.description} ${p.category}`).includes(normalize(search)));
}
export function imagePoint(clientX:number,clientY:number,rect:{left:number;top:number;width:number;height:number}):PersonalizationPoint {
  return {x:Math.max(0,Math.min(100,(clientX-rect.left)/rect.width*100)),y:Math.max(0,Math.min(100,(clientY-rect.top)/rect.height*100))};
}