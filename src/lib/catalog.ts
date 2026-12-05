import { z } from "zod";

// Módulo seguro para o navegador: tipos, catálogo de contingência e regras
// puras de carrinho/apresentação. Nada aqui acessa banco ou segredos.

export const categories = ["Tábuas", "Copos e garrafas", "Churrasco"] as const;
export type Category = string;

export type StoreCategory = {
  id: number;
  name: string;
  slug: string;
  description: string;
  image: string;
  productCount: number;
};

export type Product = {
  id: number;
  sku?: string;
  slug?: string;
  name: string;
  description: string;
  price: number | null;
  compareAtPrice?: number | null;
  category: string;
  categoryId?: number | null;
  categorySlug?: string;
  image: string;
  gallery?: string[];
  dimensions: string;
  capacity: string;
  imageNote: string;
  imagePath?: string;
  published?: boolean;
  featured?: boolean;
  badge?: string;
  /** Saldo disponível para venda. Ausente quando o produto não controla estoque. */
  stock?: number;
  trackStock?: boolean;
  lowStockThreshold?: number;
  allowsPersonalization?: boolean;
  /** Especificações técnicas exibidas na página do produto. */
  specifications?: { label: string; value: string }[];
};

// Sem foto cadastrada, a vitrine mostra o aviso "Foto indisponível"
// (SafeImage) em vez de uma imagem genérica.
export const fallbackImage = "";

/** Catálogo de contingência exibido apenas se o banco estiver indisponível. */
export const products: Product[] = [
  {
    id: 101,
    sku: "PA-101",
    slug: "tabua-retangular-grande",
    name: "Tábua retangular grande",
    description: "Tábua de bambu para personalização.",
    price: 45,
    category: "Tábuas",
    image: "",
    dimensions: "44,5 × 29 × 1,5 cm",
    capacity: "",
    imageNote: "Foto aguardando envio",
    featured: true,
  },
  {
    id: 102,
    sku: "PA-102",
    slug: "garrafa-700-ml",
    name: "Garrafa 700 ml",
    description: "Garrafa com tampa e alça para personalização.",
    price: 35,
    category: "Copos e garrafas",
    image: "",
    dimensions: "",
    capacity: "700 ml",
    imageNote: "Foto aguardando envio",
    featured: true,
  },
  {
    id: 103,
    sku: "PA-103",
    slug: "copo-350-ml",
    name: "Copo 350 ml",
    description: "Copo de 350 ml para personalização.",
    price: 25,
    category: "Copos e garrafas",
    image: "",
    dimensions: "",
    capacity: "350 ml",
    imageNote: "Foto aguardando envio",
    featured: false,
  },
  {
    id: 104,
    sku: "PA-104",
    slug: "tabua-retangular-pequena",
    name: "Tábua retangular pequena",
    description: "Tábua retangular para personalização.",
    price: 35,
    category: "Tábuas",
    image: "",
    dimensions: "33,5 × 21,5 × 1,5 cm",
    capacity: "",
    imageNote: "Foto aguardando envio",
    featured: false,
  },
  {
    id: 105,
    sku: "PA-105",
    slug: "tabua-redonda",
    name: "Tábua redonda",
    description: "Tábua redonda para personalização.",
    price: 30,
    category: "Tábuas",
    image: "",
    dimensions: "24 × 24 cm",
    capacity: "",
    imageNote: "Foto aguardando envio",
    featured: false,
  },
  {
    id: 106,
    sku: "PA-106",
    slug: "faca-e-garfo-de-churrasco-caerus",
    name: "Faca e garfo de churrasco Caerus",
    description: "Conjunto de faca e garfo de churrasco Caerus.",
    price: 25,
    category: "Churrasco",
    image: "",
    dimensions: "",
    capacity: "",
    imageNote: "Foto aguardando envio",
    featured: false,
  },
  {
    id: 107,
    sku: "PA-107",
    slug: "copo-termico-473-ml",
    name: "Copo térmico 473 ml",
    description: "Copo térmico para personalização.",
    price: 25,
    category: "Copos e garrafas",
    image: "",
    dimensions: "",
    capacity: "473 ml",
    imageNote: "Foto aguardando envio",
    featured: false,
  },
];

export const pointSchema = z.object({
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
});
export type PersonalizationPoint = z.infer<typeof pointSchema>;

export const cartItemSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().int().min(1).max(999),
  personalization: z.string().max(1500),
  point: pointSchema.optional(),
  customizationId: z.string().uuid().optional(),
  hasAudio: z.boolean().optional(),
  hasReferences: z.boolean().optional(),
  size: z.string().max(20).optional(),
});
export type CartItem = z.infer<typeof cartItemSchema>;

export const money = (amount: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(amount);
export const productPrice = (price: number | null) =>
  price === null ? "Sob consulta" : money(price);
export const whatsappNumber = "5512991130311";

/** Caminho público do produto: usa o slug e, na falta dele, o id. */
export const productSlug = (product: Pick<Product, "id" | "slug">) =>
  product.slug || String(product.id);

/** Quantidade máxima que pode ir ao carrinho. */
export function maxPurchasable(product: Product) {
  if (product.trackStock && typeof product.stock === "number")
    return Math.max(0, Math.min(999, product.stock));
  return 999;
}

/** Produto pode ser comprado online (tem preço e saldo). */
export function isPurchasable(product: Product) {
  return product.price !== null && maxPurchasable(product) > 0;
}

export function stockLabel(product: Product): {
  tone: "ok" | "low" | "out" | "none";
  text: string;
} {
  if (product.price === null) return { tone: "none", text: "Valor sob consulta" };
  if (!product.trackStock || typeof product.stock !== "number")
    return { tone: "ok", text: "Disponível sob encomenda" };
  if (product.stock <= 0) return { tone: "out", text: "Esgotado" };
  if (product.stock <= (product.lowStockThreshold ?? 3))
    return {
      tone: "low",
      text: `Últimas ${product.stock} unidade${product.stock === 1 ? "" : "s"}`,
    };
  return { tone: "ok", text: "Em estoque" };
}

export function cartTotal(items: CartItem[], catalog: Product[] = products) {
  return items.reduce(
    (sum, item) => sum + (catalog.find((p) => p.id === item.productId)?.price ?? 0) * item.quantity,
    0,
  );
}
export function hasUnpricedItems(items: CartItem[], catalog: Product[] = products) {
  return items.some((i) => catalog.find((p) => p.id === i.productId)?.price == null);
}
export function cartCount(items: CartItem[]) {
  return items.reduce((sum, item) => sum + item.quantity, 0);
}

export function addCartItem(items: CartItem[], item: CartItem): CartItem[] {
  const match = items.findIndex(
    (i) =>
      i.productId === item.productId &&
      i.personalization === item.personalization &&
      i.size === item.size &&
      JSON.stringify(i.point) === JSON.stringify(item.point) &&
      i.customizationId === item.customizationId,
  );
  return match < 0
    ? [...items, item]
    : items.map((i, index) =>
        index === match ? { ...i, quantity: Math.min(999, i.quantity + item.quantity) } : i,
      );
}

export function orderMessage(
  items: CartItem[],
  note = "",
  catalog: Product[] = products,
  origin = "https://personaliz-arte-marketplace.lovable.app",
) {
  const lines = items
    .map((item) => {
      const p = catalog.find((p) => p.id === item.productId);
      if (!p) return "";
      const extras = [
        item.hasAudio ? "áudio" : "",
        item.hasReferences ? "imagens de referência" : "",
      ]
        .filter(Boolean)
        .join(" e ");
      return `- ${p.name} (${item.quantity}x)${item.personalization ? `\n  Personalização: ${item.personalization}` : ""}${item.point ? `\n  Local na foto: ${item.point.x.toFixed(1)}% da esquerda, ${item.point.y.toFixed(1)}% do topo` : ""}${item.customizationId ? `\n  Foto marcada${extras ? ` e ${extras}` : ""}: ${origin}/personalizacao/${item.customizationId}` : ""} — ${p.price === null ? "Sob consulta" : money(p.price * item.quantity)}`;
    })
    .filter(Boolean);
  return `Olá, gostaria de solicitar um orçamento/pedido:\n\n${lines.join("\n")}\n\n${hasUnpricedItems(items, catalog) ? "Valor do pedido: a confirmar com a loja" : `Total estimado: ${money(cartTotal(items, catalog))}`}${note.trim() ? `\n\nObservações: ${note.trim().slice(0, 1500)}` : ""}\n\nGostaria de combinar os detalhes da personalização e entrega.`;
}

export const whatsappUrl = (text: string) =>
  `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(text)}`;

export const normalizeText = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// ---------------------------------------------------------------------------
// Busca e categorias inteligentes
// ---------------------------------------------------------------------------

const STOPWORDS = new Set([
  "a",
  "as",
  "o",
  "os",
  "e",
  "de",
  "da",
  "das",
  "do",
  "dos",
  "com",
  "para",
  "pra",
  "em",
  "um",
  "uma",
]);

/** Plural simples do português: "copos" → "copo", "botões" → "botao". */
const stem = (word: string) => {
  if (word.length > 4 && word.endsWith("oes")) return `${word.slice(0, -3)}ao`;
  if (word.length > 3 && word.endsWith("s")) return word.slice(0, -1);
  return word;
};

/** Palavras normalizadas (sem acento, minúsculas), separando "700ml" em "700 ml". */
const words = (text: string) =>
  normalizeText(text)
    .replace(/(\d)([a-z])/g, "$1 $2")
    .replace(/([a-z])(\d)/g, "$1 $2")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(stem);

const terms = (text: string) => words(text).filter((w) => !STOPWORDS.has(w));

/**
 * Palavras extras que puxam produtos para uma categoria, além das palavras do
 * próprio nome da categoria. Chave: nome da categoria sem acento e minúsculo.
 */
const CATEGORY_RELATED: Record<string, string[]> = {
  "copos e garrafas": ["caneca", "taca", "squeeze", "garrafinha"],
  churrasco: ["faca", "garfo", "espeto"],
};

function categoryTerms(category: string) {
  // Aceita o nome ("Copos e garrafas") ou o slug ("copos-e-garrafas").
  const key = normalizeText(category).replace(/-/g, " ").replace(/\s+/g, " ").trim();
  return [...new Set([...terms(category), ...(CATEGORY_RELATED[key] ?? [])])];
}

/**
 * O produto aparece na categoria se for dela ou se o nome dele tiver uma
 * palavra ligada à categoria (ex.: "Copo dose" em "Copos e garrafas").
 */
export function productInCategory(product: Product, category: string) {
  if (category === "Todos" || product.category === category || product.categorySlug === category)
    return true;
  const related = categoryTerms(category);
  if (related.length === 0) return false;
  return words(product.name).some((w) => related.some((t) => w.startsWith(t)));
}

/** Distância de edição limitada a 1 (troca, inclusão ou remoção de uma letra). */
function withinOneEdit(a: string, b: string) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (a.length < b.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

function fieldScore(token: string, fieldWords: string[], weight: number) {
  let best = 0;
  for (const w of fieldWords) {
    if (w === token) best = Math.max(best, weight + 1);
    else if (w.startsWith(token)) best = Math.max(best, weight);
    else if (token.length >= 5 && w.length >= 5 && withinOneEdit(w, token))
      best = Math.max(best, weight - 1);
  }
  return best;
}

/**
 * Relevância do produto para a busca: todas as palavras digitadas precisam
 * aparecer (nome, categoria, medida ou descrição); o nome pesa mais.
 * Retorna 0 quando o produto não combina.
 */
export function searchScore(product: Product, search: string) {
  const tokens = terms(search);
  if (tokens.length === 0) return 1;
  const name = words(product.name);
  const meta = words(`${product.category} ${product.capacity} ${product.dimensions}`);
  const description = words(product.description);
  let total = 0;
  for (const token of tokens) {
    const score = Math.max(
      fieldScore(token, name, 4),
      fieldScore(token, meta, 2),
      fieldScore(token, description, 1),
    );
    if (score === 0) return 0;
    total += score;
  }
  return total;
}

/** Filtra por categoria (inteligente) e busca; com busca, ordena por relevância. */
export function filterProducts(search: string, category: string, catalog: Product[] = products) {
  return catalog
    .filter((p) => productInCategory(p, category))
    .map((p, index) => ({ p, index, score: searchScore(p, search) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((r) => r.p);
}

export type ProductSort = "featured" | "lowest" | "highest" | "name";
export function sortProducts(list: Product[], sort: ProductSort) {
  const copy = [...list];
  if (sort === "lowest") copy.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
  if (sort === "highest") copy.sort((a, b) => (b.price ?? -Infinity) - (a.price ?? -Infinity));
  if (sort === "name") copy.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  if (sort === "featured")
    copy.sort((a, b) => Number(b.featured ?? false) - Number(a.featured ?? false));
  return copy;
}

export function imagePoint(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): PersonalizationPoint {
  return {
    x: Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)),
    y: Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100)),
  };
}

export const HERO_PRODUCT_LIMIT = 5;

/**
 * Produtos do carrossel do hero: primeiro os mais vendidos (na ordem do
 * ranking), depois os destaques e o resto do catálogo, só com foto e
 * disponíveis, até `limit`. `bestSeller` diz se veio do ranking de vendas.
 */
export function heroProducts(
  catalog: Product[],
  bestSellerIds: number[],
  limit = HERO_PRODUCT_LIMIT,
): { product: Product; bestSeller: boolean }[] {
  const usable = catalog.filter((p) => p.image && stockLabel(p).tone !== "out");
  const byId = new Map(usable.map((p) => [p.id, p]));
  const picked = new Map<number, boolean>();
  for (const id of bestSellerIds) if (byId.has(id)) picked.set(id, true);
  for (const p of usable) if (p.featured && !picked.has(p.id)) picked.set(p.id, false);
  for (const p of usable) if (!picked.has(p.id)) picked.set(p.id, false);
  return [...picked.entries()]
    .slice(0, limit)
    .map(([id, bestSeller]) => ({ product: byId.get(id)!, bestSeller }));
}
