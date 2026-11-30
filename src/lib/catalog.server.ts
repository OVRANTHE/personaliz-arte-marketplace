import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { Product, StoreCategory } from "./catalog";

export function publicCatalogClient() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("O catálogo está temporariamente indisponível.");
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`)
          headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
}

/** Qualquer cliente Supabase (público, autenticado ou service role) com acesso ao Storage. */
type StorageCapable = { storage: SupabaseClient["storage"] };

export type ProductRow = Database["public"]["Tables"]["products"]["Row"];
export type CategoryRow = Database["public"]["Tables"]["categories"]["Row"];

function readSpecifications(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) =>
    item &&
    typeof item === "object" &&
    typeof (item as { label?: unknown }).label === "string" &&
    typeof (item as { value?: unknown }).value === "string"
      ? [{ label: (item as { label: string }).label, value: (item as { value: string }).value }]
      : [],
  );
}

/** Converte a linha do banco no tipo do catálogo. `image` já deve ser uma URL utilizável. */
export function mapProduct(
  row: ProductRow,
  image = row.image,
  gallery: string[] = [],
  categorySlug?: string,
): Product {
  const sku = row.sku?.trim() || `PA-${row.id}`;
  return {
    id: row.id,
    sku,
    slug: row.slug,
    name: row.name,
    description: row.description,
    category: row.category,
    categoryId: row.category_id,
    ...(categorySlug ? { categorySlug } : {}),
    price: row.price === null ? null : Number(row.price),
    compareAtPrice: row.compare_at_price === null ? null : Number(row.compare_at_price),
    dimensions: row.dimensions,
    capacity: row.capacity,
    image,
    gallery,
    imagePath: row.image_path,
    imageNote: row.image_note,
    published: row.published,
    featured: row.featured,
    trackStock: row.track_stock,
    lowStockThreshold: row.low_stock_threshold,
    allowsPersonalization: row.allows_personalization,
    specifications: readSpecifications(row.specifications),
    ...(row.track_stock ? { stock: row.stock } : {}),
  };
}

export function mapCategory(row: CategoryRow, image: string, productCount: number): StoreCategory {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    image,
    productCount,
  };
}

export function browserStorageUrl(url: string) {
  const publicUrl = import.meta.env["VITE_SUPABASE_URL"];
  const marker = "/storage/v1/";
  const index = url.indexOf(marker);
  return publicUrl && index >= 0 ? `${publicUrl}${url.slice(index)}` : url;
}

/**
 * Gera links assinados em lote para um bucket privado.
 * Retorna um mapa caminho → URL acessível pelo navegador (vazio se falhar).
 */
export async function signStoragePaths(
  client: StorageCapable,
  bucket: string,
  paths: string[],
  expiresIn = 3600,
) {
  const unique = [...new Set(paths.filter(Boolean))];
  const result = new Map<string, string>();
  if (!unique.length) return result;
  const { data, error } = await client.storage.from(bucket).createSignedUrls(unique, expiresIn);
  if (error || !data) return result;
  for (const entry of data) {
    if (entry.path && entry.signedUrl) result.set(entry.path, browserStorageUrl(entry.signedUrl));
  }
  return result;
}

/** Resolve uma imagem gravada como "storage:<caminho>" (snapshot de pedido/personalização). */
export async function resolveStoredImage(client: StorageCapable, image: string) {
  if (!image.startsWith("storage:")) return image;
  const signed = await client.storage.from("product-photos").createSignedUrl(image.slice(8), 3600);
  return signed.data ? browserStorageUrl(signed.data.signedUrl) : "";
}

export async function checkMediaSignature(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const text = new TextDecoder().decode(bytes);
  const valid =
    (bytes[0] === 0xff && bytes[1] === 0xd8) ||
    (bytes[0] === 0x89 && text.slice(1, 4) === "PNG") ||
    text.startsWith("RIFF") ||
    text.startsWith("OggS") ||
    text.startsWith("ID3") ||
    (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0) ||
    text.slice(4, 8) === "ftyp" ||
    (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3);
  if (!valid) throw new Error("O arquivo não é uma foto ou áudio válido.");
}

/** Verificação estrita para imagens (JPEG, PNG ou WebP). */
export async function checkImageSignature(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const text = new TextDecoder().decode(bytes);
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes[0] === 0x89 && text.slice(1, 4) === "PNG";
  const webp = text.startsWith("RIFF") && text.slice(8, 12) === "WEBP";
  if (!jpeg && !png && !webp) throw new Error("A imagem precisa ser JPG, PNG ou WebP.");
  return jpeg ? "jpg" : png ? "png" : "webp";
}

/** Anexo do cliente: imagem (JPG, PNG, WebP) ou PDF. Retorna a extensão. */
export async function checkReferenceSignature(file: File) {
  const head = new TextDecoder().decode(new Uint8Array(await file.slice(0, 5).arrayBuffer()));
  if (head === "%PDF-") return "pdf";
  return checkImageSignature(file);
}

/** Nome de arquivo seguro para o Storage, preservando o nome original legível. */
export function storageFileName(original: string, extension: string) {
  const base = original
    .replace(/\.[^.]*$/, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${base || "arquivo"}.${extension}`;
}
