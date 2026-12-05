import type { Product } from "./catalog";

export type GestechProduct = {
  personalizarteId: number | null;
  sku: string;
  name: string;
  description: string;
  category: string;
  dimensions: string;
  capacity: string;
  imageUrl: string;
  price: number | null;
  stock: number;
  active: boolean;
  featured: boolean;
};

const normalizeSku = (sku: string) => sku.trim().toUpperCase();

/** Stable numeric id for a CRM product that has no PersonalizArte id yet. */
function idForSku(sku: string, usedIds: Set<number>): number {
  let hash = 2166136261;
  for (const character of normalizeSku(sku)) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  let id = 10_000 + ((hash >>> 0) % 900_000_000);
  while (usedIds.has(id)) id = id >= 999_999_999 ? 10_000 : id + 1;
  usedIds.add(id);
  return id;
}

export function mergeCatalog(store: Product[], gestech: GestechProduct[]): Product[] {
  const usedIds = new Set(store.map((product) => product.id));
  const byId = new Map<number, GestechProduct>();
  const bySku = new Map<string, GestechProduct>();
  for (const product of gestech) {
    if (product.personalizarteId && !byId.has(product.personalizarteId)) {
      byId.set(product.personalizarteId, product);
    }
    const sku = normalizeSku(product.sku);
    if (sku && !bySku.has(sku)) bySku.set(sku, product);
  }

  const matchedIds = new Set<number>();
  const matchedSkus = new Set<string>();
  const merged: Product[] = [];

  for (const product of store) {
    const fromCrm =
      byId.get(product.id) ?? (product.sku ? bySku.get(normalizeSku(product.sku)) : undefined);
    if (!fromCrm) {
      merged.push(product);
      continue;
    }
    matchedIds.add(fromCrm.personalizarteId ?? -1);
    matchedSkus.add(normalizeSku(fromCrm.sku));
    if (!fromCrm.active) continue;
    const photo = fromCrm.imageUrl.trim();
    merged.push({
      ...product,
      name: fromCrm.name.trim() || product.name,
      description: fromCrm.description.trim() || product.description,
      category: fromCrm.category.trim() || product.category,
      dimensions: fromCrm.dimensions.trim() || product.dimensions,
      capacity: fromCrm.capacity.trim() || product.capacity,
      price: fromCrm.price,
      image: photo || product.image,
      imageNote: photo ? "Foto gerenciada pelo GestECH" : product.imageNote,
      // O saldo do GestECH é a fonte de verdade: liga o controle de estoque
      // para que a vitrine limite a quantidade e mostre "Esgotado"/"Últimas".
      stock: fromCrm.stock,
      trackStock: true,
      published: true,
    });
  }

  for (const fromCrm of gestech) {
    if (!fromCrm.active) continue;
    const sku = normalizeSku(fromCrm.sku);
    if (matchedSkus.has(sku)) continue;
    matchedSkus.add(sku);
    if (fromCrm.personalizarteId && matchedIds.has(fromCrm.personalizarteId)) continue;
    // Usa o id da loja quando o CRM já o conhece: mantém a URL do produto e o
    // checkout (que valida pelo id) coerentes mesmo sem o banco da loja.
    const linkedId = fromCrm.personalizarteId;
    const id =
      linkedId && !usedIds.has(linkedId)
        ? (usedIds.add(linkedId), linkedId)
        : idForSku(fromCrm.sku, usedIds);
    merged.push({
      id,
      sku: fromCrm.sku,
      name: fromCrm.name,
      description: fromCrm.description,
      category: fromCrm.category.trim() || "Personalizados",
      price: fromCrm.price,
      image: fromCrm.imageUrl,
      dimensions: fromCrm.dimensions,
      capacity: fromCrm.capacity,
      imageNote: "Foto gerenciada pelo GestECH",
      published: true,
      featured: false,
      stock: fromCrm.stock,
      trackStock: true,
    });
  }

  return merged;
}
