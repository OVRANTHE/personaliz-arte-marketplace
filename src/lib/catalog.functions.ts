import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { productSchema, personalizationSchema, validateMedia } from './product-schema';
import { publicCatalogClient, mapProduct, browserStorageUrl, checkMediaSignature } from './catalog.server';
import { products as fallbackProducts } from './catalog';

export const listProducts=createServerFn({method:'GET'}).handler(async()=>{
  let client: ReturnType<typeof publicCatalogClient> | null = null;
  try {
    client = publicCatalogClient();
  } catch {
    // client unavailable
  }
  let gestechProducts: {personalizarteId:number|null;sku:string;name:string;description:string;category:string;dimensions:string;capacity:string;imageUrl:string;price:number|null;stock:number;active:boolean;featured:boolean}[] = [];
  try {
    const baseUrl=(process.env['GESTECH_STOCK_URL'] ?? 'http://127.0.0.1:3001').replace(/\/+$/, '');
    const response=await fetch(`${baseUrl}/api/personalizarte/products`,{cache:'no-store',signal:AbortSignal.timeout(3000)});
    if(response.ok){
      const synced=await response.json() as {products?:{personalizarteId:number|null;sku:string;name:string;description:string;category:string;dimensions:string;capacity:string;imageUrl:string;price:number|null;stock:number;active:boolean;featured:boolean}[]};
      if(synced.products?.length){
        gestechProducts = synced.products;
        if(client){
          try {
            const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
            await Promise.all(synced.products.map(async product=>{
              if(!product.personalizarteId) return;
              // Only update existing rows — never reinsert products that were deleted from Supabase
              const updateRow={
                name:product.name,
                description:product.description || `Produto personalizado ${product.name}.`,
                category:product.category || 'Personalizados',
                dimensions:product.dimensions || '',
                capacity:product.capacity || '',
                image_note:'Foto gerenciada pelo GestECH',
                price:product.price,
                published:product.active,
                featured:product.featured,
              };
              await supabaseAdmin.from('products').update(updateRow).eq('id', product.personalizarteId);
            }));
          } catch {
            // Supabase sync ignored if unavailable
          }
        }
      }
    }
  } catch {
    // If GestECH is offline, the existing Supabase catalog remains available.
  }
  let data: any[] | null = null;
  if (client) {
    try {
      const res = await client.from('products').select('*').eq('published',true).order('id');
      if (!res.error && res.data?.length) {
        data = res.data;
      }
    } catch {
      // Supabase query error ignored
    }
  }
  if (!data || !data.length) {
    try {
      const baseUrl=(process.env['GESTECH_STOCK_URL'] ?? 'http://127.0.0.1:3001').replace(/\/+$/, '');
      const response=await fetch(`${baseUrl}/api/personalizarte/products`,{cache:'no-store',signal:AbortSignal.timeout(3000)});
      if(response.ok){
        const synced=await response.json() as {products?:{personalizarteId:number|null;sku:string;name:string;description:string;category:string;dimensions:string;capacity:string;imageUrl:string;price:number|null;stock:number;active:boolean;featured:boolean}[]};
        if(synced.products?.length){
          return synced.products
            .filter(p => p.active)
            .map(p => ({
              id: p.personalizarteId ?? 100,
              ...(p.sku ? {sku: p.sku} : {}),
              name: p.name,
              description: p.description || '',
              category: p.category || 'Personalizados',
              price: p.price,
              image: p.imageUrl || '',
              dimensions: p.dimensions || '',
              capacity: p.capacity || '',
              imageNote: '',
              published: p.active,
              featured: p.featured,
              stock: p.stock
            }));
        }
      }
    } catch {
      // Gestech offline
    }
    return fallbackProducts;
  }
  const rows=await Promise.all((data ?? []).map(async row=>{
    const gestech = gestechProducts.find(p => p.personalizarteId === row.id);
    const rowWithSku = gestech?.sku ? { ...row, sku: gestech.sku } : row;
    if(!row.image_path||!client)return mapProduct(rowWithSku);
    const result=await client.storage.from('product-photos').createSignedUrl(row.image_path,3600);
    return mapProduct(rowWithSku,result.data ? browserStorageUrl(result.data.signedUrl) : '');
  }));
  try {
    const baseUrl=(process.env['GESTECH_STOCK_URL'] ?? 'http://127.0.0.1:3001').replace(/\/+$/, '');
    const ids=rows.map(product=>product.id).join(',');
    const response=await fetch(`${baseUrl}/api/personalizarte/stock?ids=${encodeURIComponent(ids)}`,{cache:'no-store',signal:AbortSignal.timeout(3000)});
    if(!response.ok)throw new Error('GestECH indisponível.');
    const stockData=await response.json() as {products?:{personalizarteId:number;stock:number}[]};
    const stockById=new Map((stockData.products ?? []).map(item=>[item.personalizarteId,item.stock]));
    return rows.map(product=>({...product,stock:stockById.get(product.id) ?? 0}));
  } catch {
    return rows.map(product=>({...product,stock:0}));
  }
});
export const adminCatalog=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const role=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});
  if(role.error||!role.data)return {allowed:false,products:[]};
  const {data,error}=await context.supabase.from('products').select('*').order('id');
  if(error)throw new Error('Não foi possível abrir os produtos.');
  const products=await Promise.all((data ?? []).map(async row=>{
    const signed=row.image_path ? await context.supabase.storage.from('product-photos').createSignedUrl(row.image_path,3600) : null;
    return mapProduct(row,signed?.data ? browserStorageUrl(signed.data.signedUrl):row.image);
  }));
  return {allowed:true,products};
});
export const deleteProduct=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>{
  const {id}=z.object({id:z.number().int().positive()}).parse(input);return {id};
}).handler(async({data,context})=>{
  const role=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});
  if(role.error||!role.data)throw new Error('Somente administradores podem excluir produtos.');
  // Fetch image_path before deleting so we can remove the stored photo
  const {data:row}=await context.supabase.from('products').select('image_path,sku').eq('id',data.id).single();
  const result=await context.supabase.from('products').delete().eq('id',data.id);
  if(result.error)throw new Error('Não foi possível excluir o produto.');
  if(row?.image_path)await context.supabase.storage.from('product-photos').remove([row.image_path]);
  // Notify GestECH to deactivate the product there too (best-effort)
  const baseUrl=(process.env['GESTECH_STOCK_URL'] ?? '').replace(/\/+$/, '');
  const syncSecret=process.env['GESTECH_PERSONALIZARTE_SYNC_SECRET'];
  if(baseUrl&&syncSecret&&row?.sku){
    void fetch(`${baseUrl}/api/personalizarte/products`,{
      method:'POST',
      headers:{'Content-Type':'application/json','x-gestech-sync-secret':syncSecret},
      body:JSON.stringify({sku:row.sku,active:false}),
      cache:'no-store',
      signal:AbortSignal.timeout(5000),
    }).catch(()=>{});
  }
  return {ok:true};
});
export const saveProduct=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:FormData)=>{
  const product=productSchema.parse(JSON.parse(String(input.get('product'))));
  const file=input.get('photo');if(file instanceof File && file.size)validateMedia(file,'photo');
  return {product,file:file instanceof File && file.size ? file : null};
}).handler(async({data,context})=>{
  const role=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});
  if(role.error||!role.data)throw new Error('Somente administradores podem alterar produtos.');
  const p=data.product;let imagePath:string|undefined;
  if(data.file){await checkMediaSignature(data.file);imagePath=`${crypto.randomUUID()}.${data.file.type==='image/png'?'png':data.file.type==='image/webp'?'webp':'jpg'}`;const upload=await context.supabase.storage.from('product-photos').upload(imagePath,data.file,{contentType:data.file.type,upsert:false});if(upload.error)throw new Error('Não foi possível salvar a foto.');}
  const sku=p.sku ?? (p.id ? `PA-${p.id}` : undefined);
  // Persistência de SKU é opcional: a coluna pode não existir no banco remoto.
  // O SKU efetivo é resolvido a partir do GestECH (ou derivado do id).
  const row={name:p.name,description:p.description,category:p.category,price:p.price,dimensions:p.dimensions,capacity:p.capacity,image_note:p.imageNote,published:p.published,featured:p.featured,...(imagePath ? {image_path:imagePath,image:''}:{})};
  if(!p.id&&!imagePath)throw new Error('Adicione uma foto real do produto.');
  const result=p.id ? await context.supabase.from('products').update(row).eq('id',p.id).select('id').single():await context.supabase.from('products').insert(row).select('id').single();
  if(result.error){if(imagePath)await context.supabase.storage.from('product-photos').remove([imagePath]);throw new Error('Não foi possível salvar o produto.');}
  const baseUrl=(process.env['GESTECH_STOCK_URL'] ?? '').replace(/\/+$/, '');
  const syncSecret=process.env['GESTECH_PERSONALIZARTE_SYNC_SECRET'];
  if(baseUrl&&syncSecret){
    const sku=p.sku ?? `PA-${result.data.id}`;
    void fetch(`${baseUrl}/api/personalizarte/products`,{
      method:'POST',
      headers:{'Content-Type':'application/json','x-gestech-sync-secret':syncSecret},
      body:JSON.stringify({personalizarteId:result.data.id,sku,name:p.name,description:p.description,category:p.category,dimensions:p.dimensions,capacity:p.capacity,price:p.price,active:p.published,featured:p.featured}),
      cache:'no-store',
      signal:AbortSignal.timeout(5000),
    }).catch(()=>{});
  }
  return result.data;
});

export const savePersonalization=createServerFn({method:'POST'}).inputValidator((input:FormData)=>{
  const details=personalizationSchema.parse(JSON.parse(String(input.get('details'))));
  const file=input.get('audio');if(file instanceof File && file.size)validateMedia(file,'audio');
  return {details,file:file instanceof File && file.size ? file:null};
}).handler(async({data})=>{
  const {details,file}=data;
  const client=publicCatalogClient();
  const product=await client.from('products').select('*').eq('id',details.productId).eq('published',true).single();
  if(product.error||!product.data)throw new Error('Esse produto não está disponível.');
  // This deliberate public write accepts only a bounded customization for a published
  // product. No caller-controlled storage path or privileged product fields are used.
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const id=crypto.randomUUID(); let audioPath:string|null=null;
  if(file){await checkMediaSignature(file);audioPath=`${id}/audio`;const upload=await supabaseAdmin.storage.from('personalization-audio').upload(audioPath,file,{contentType:file.type,upsert:false});if(upload.error)throw new Error('Não foi possível guardar o áudio. Tente novamente.');}
  let image=product.data.image;
  if(product.data.image_path){const signed=await client.storage.from('product-photos').createSignedUrl(product.data.image_path,3600);image=signed.data ? browserStorageUrl(signed.data.signedUrl):'';}
  // Store the stable product photo reference, not a short-lived signed URL.
  const result=await supabaseAdmin.from('personalizations').insert({id,product_id:details.productId,product_name:product.data.name,image:product.data.image_path ? `storage:${product.data.image_path}` : image,instructions:details.instructions,point_x:details.point?.x ?? null,point_y:details.point?.y ?? null,audio_path:audioPath});
  if(result.error){if(audioPath)await supabaseAdmin.storage.from('personalization-audio').remove([audioPath]);throw new Error('Não foi possível guardar a personalização.');}
  return {id};
});
export const readPersonalization=createServerFn({method:'GET'}).inputValidator((input:unknown)=>z.object({id:z.string().uuid()}).parse(input)).handler(async({data})=>{
  // The unguessable per-request UUID is a sharing capability. No list endpoint
  // exists and the table and audio bucket have no visitor access policies.
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const result=await supabaseAdmin.from('personalizations').select('product_name,image,instructions,point_x,point_y,audio_path').eq('id',data.id).single();
  if(result.error||!result.data)return null;
  const row=result.data;let image=row.image;
  if(image.startsWith('storage:')){const signed=await supabaseAdmin.storage.from('product-photos').createSignedUrl(image.slice(8),3600);image=signed.data ? browserStorageUrl(signed.data.signedUrl):'';}
  const audio=row.audio_path ? await supabaseAdmin.storage.from('personalization-audio').createSignedUrl(row.audio_path,3600):null;
  return {productName:row.product_name,image,instructions:row.instructions,point:row.point_x!==null&&row.point_y!==null ? {x:row.point_x,y:row.point_y}:null,audio:audio?.data ? browserStorageUrl(audio.data.signedUrl):null};
});