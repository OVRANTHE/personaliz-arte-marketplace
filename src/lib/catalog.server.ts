import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import type { Product } from './catalog';

export function publicCatalogClient() {
  const url=process.env['SUPABASE_URL']; const key=process.env['SUPABASE_PUBLISHABLE_KEY'];
  if(!url||!key) throw new Error('O catálogo está temporariamente indisponível.');
  return createClient<Database>(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>{const headers=new Headers(init?.headers);if(key.startsWith('sb_')&&headers.get('Authorization')===`Bearer ${key}`)headers.delete('Authorization');headers.set('apikey',key);return fetch(input,{...init,headers});}}});
}
export type ProductRow=Database['public']['Tables']['products']['Row'];
export function mapProduct(row:ProductRow,image=row.image):Product {
  const sku = (row as { sku?: string | null }).sku?.trim() || `PA-${row.id}`;
  return {id:row.id,sku,name:row.name,description:row.description,category:row.category,price:row.price,dimensions:row.dimensions,capacity:row.capacity,image,imagePath:row.image_path,imageNote:row.image_note,published:row.published,featured:row.featured};
}
export function browserStorageUrl(url:string) {
  const publicUrl=import.meta.env['VITE_SUPABASE_URL'];
  const marker='/storage/v1/'; const index=url.indexOf(marker);
  return publicUrl && index>=0 ? `${publicUrl}${url.slice(index)}` : url;
}
export async function checkMediaSignature(file:File) {
  const bytes=new Uint8Array(await file.slice(0,16).arrayBuffer());
  const text=new TextDecoder().decode(bytes);
  const valid=bytes[0]===0xff&&bytes[1]===0xd8 || bytes[0]===0x89&&text.slice(1,4)==='PNG' || text.startsWith('RIFF') || text.startsWith('OggS') || text.startsWith('ID3') || bytes[0]===0xff&&((bytes[1] ?? 0)&0xe0)===0xe0 || text.slice(4,8)==='ftyp' || bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3;
  if(!valid)throw new Error('O arquivo não é uma foto ou áudio válido.');
}