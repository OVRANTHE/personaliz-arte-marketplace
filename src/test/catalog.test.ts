import { describe,it,expect } from 'vitest';
import { products,categories,addCartItem,cartTotal,orderMessage,whatsappUrl,filterProducts } from '@/lib/catalog';
describe('Catálogo e pedido pelo WhatsApp',()=>{
 it('contém pelo menos 20 produtos completos',()=>{expect(products.length).toBeGreaterThanOrEqual(20);expect(products.every(p=>p.name && p.description && p.image && p.price>0)).toBe(true);});
 it('inclui as cinco categorias solicitadas',()=>{expect([...categories]).toEqual(['Canecas','Camisetas','Almofadas','Azulejos','Presentes Personalizados']);});
 it('pesquisa sem acentos e respeita categoria',()=>{expect(filterProducts('azulejo','Azulejos').map(p=>p.id)).toEqual([4,16,17,18]);expect(filterProducts('caneca','Camisetas')).toEqual([]);});
 it('soma itens iguais e mantém personalizações diferentes',()=>{const a={productId:1,quantity:1,personalization:'Ana'};let items=addCartItem([a],a);expect(items[0]?.quantity).toBe(2);items=addCartItem(items,{...a,personalization:'Bia'});expect(items).toHaveLength(2);});
 it('calcula duas canecas e uma camiseta e inclui pedido na mensagem',()=>{const items=[{productId:1,quantity:2,personalization:'Ana'},{productId:2,quantity:1,personalization:'',size:'M'}];expect(cartTotal(items)).toBeCloseTo(131.70);const text=orderMessage(items);expect(text).toContain('Caneca Personalizada (2x)');expect(text).toContain('Camiseta Personalizada (1x)');expect(text).toContain('131,70');expect(text).toContain('Tamanho: M');});
 it('envia para o WhatsApp informado pela loja',()=>{expect(whatsappUrl('Olá')).toBe('https://wa.me/5512991130311?text=Ol%C3%A1');});
});