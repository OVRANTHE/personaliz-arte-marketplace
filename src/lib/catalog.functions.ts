import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { personalizationSchema, validateMedia, MAX_REFERENCE_IMAGES } from "./product-schema";
import {
  publicCatalogClient,
  mapProduct,
  mapCategory,
  browserStorageUrl,
  checkMediaSignature,
  checkReferenceSignature,
  storageFileName,
  signStoragePaths,
  resolveStoredImage,
  type ProductRow,
} from "./catalog.server";
import { products as fallbackProducts, type Product, type StoreCategory } from "./catalog";
import { mergeCatalog, type GestechProduct } from "./catalog-merge";

// -----------------------------------------------------------------------------
// Leitura pública do catálogo (Supabase é a fonte única de preço e estoque).
// -----------------------------------------------------------------------------

async function hydrateProducts(
  rows: ProductRow[],
  client: ReturnType<typeof publicCatalogClient>,
): Promise<Product[]> {
  const { data: categoryRows } = await client.from("categories").select("id,slug");
  const slugById = new Map((categoryRows ?? []).map((c) => [c.id, c.slug]));
  const signed = await signStoragePaths(
    client,
    "product-photos",
    // gallery_paths pode vir nulo (ou ausente) em bancos antigos; sem esta
    // proteção o catálogo inteiro caía na contingência e os links de produto
    // passavam a dar 404.
    rows.flatMap((r) => [r.image_path, ...(r.gallery_paths ?? [])]),
  );
  return rows.map((row) => {
    const image = row.image_path ? (signed.get(row.image_path) ?? "") : row.image;
    const gallery = (row.gallery_paths ?? []).map((path) => signed.get(path) ?? "").filter(Boolean);
    return mapProduct(
      row,
      image,
      gallery,
      row.category_id ? slugById.get(row.category_id) : undefined,
    );
  });
}

async function fetchGestechProducts(): Promise<GestechProduct[]> {
  try {
    const baseUrl = (process.env["GESTECH_STOCK_URL"] ?? "http://127.0.0.1:3001").replace(
      /\/+$/,
      "",
    );
    const response = await fetch(`${baseUrl}/api/personalizarte/products`, {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return [];
    const synced = (await response.json()) as { products?: GestechProduct[] };
    return synced.products ?? [];
  } catch {
    return [];
  }
}

export const listProducts = createServerFn({ method: "GET" }).handler(
  async (): Promise<Product[]> => {
    let gestechProducts: GestechProduct[] = [];
    try {
      gestechProducts = await fetchGestechProducts();
      // Best-effort sync of GestECH fields into Supabase when IDs are linked.
      // Sem a chave de serviço do Supabase a sincronização é pulada (evita o
      // aviso "Missing Supabase environment variable(s)" a cada visita).
      if (gestechProducts.length && process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
        try {
          const client = publicCatalogClient();
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          await Promise.all(
            gestechProducts.map(async (product) => {
              if (!product.personalizarteId) return;
              await supabaseAdmin
                .from("products")
                .update({
                  name: product.name,
                  description: product.description || `Produto personalizado ${product.name}.`,
                  category: product.category || "Personalizados",
                  dimensions: product.dimensions || "",
                  capacity: product.capacity || "",
                  image_note: "Foto gerenciada pelo GestECH",
                  price: product.price,
                  published: product.active,
                  featured: product.featured,
                })
                .eq("id", product.personalizarteId);
            }),
          );
          // ignore supabaseAdmin sync errors; catalog read below still works
          void client;
        } catch {
          // ignore sync errors
        }
      }
    } catch {
      gestechProducts = [];
    }

    try {
      const client = publicCatalogClient();
      const { data, error } = await client
        .from("products")
        .select("*")
        .eq("published", true)
        .order("featured", { ascending: false })
        .order("id");
      if (error) throw error;
      const storeProducts = data?.length ? await hydrateProducts(data, client) : [];
      const rows = mergeCatalog(storeProducts, gestechProducts);
      if (!rows.length) return fallbackProducts;
      // Apply GestECH stock for rows not coming from GestECH as source-of-truth in merge? merge already sets stock.
      // For store-only rows, try GestECH stock endpoint by id.
      const isFromCrm = (product: { id: number; sku?: string }) => (p: GestechProduct) =>
        p.personalizarteId === product.id || (!!product.sku && p.sku === product.sku);
      try {
        const baseUrl = (process.env["GESTECH_STOCK_URL"] ?? "http://127.0.0.1:3001").replace(
          /\/+$/,
          "",
        );
        const ids = rows.map((p) => p.id).join(",");
        const response = await fetch(
          `${baseUrl}/api/personalizarte/stock?ids=${encodeURIComponent(ids)}`,
          {
            cache: "no-store",
            signal: AbortSignal.timeout(3000),
          },
        );
        if (!response.ok) throw new Error("stock unavailable");
        const stockData = (await response.json()) as {
          products?: { personalizarteId: number; stock: number }[];
        };
        const stockById = new Map(
          (stockData.products ?? []).map((item) => [item.personalizarteId, item.stock]),
        );
        return rows.map((product) =>
          gestechProducts.some(isFromCrm(product))
            ? product
            : { ...product, stock: stockById.get(product.id) ?? product.stock ?? 0 },
        );
      } catch {
        return rows.map((product) =>
          gestechProducts.some(isFromCrm(product))
            ? product
            : { ...product, stock: product.stock ?? 0 },
        );
      }
    } catch (error) {
      console.error("[catálogo] Usando catálogo de contingência.", error);
      if (gestechProducts.length) return mergeCatalog([], gestechProducts);
      return fallbackProducts;
    }
  },
);

export const listCategories = createServerFn({ method: "GET" }).handler(
  async (): Promise<StoreCategory[]> => {
    try {
      const client = publicCatalogClient();
      const [{ data: rows, error }, { data: counts }] = await Promise.all([
        client.from("categories").select("*").eq("active", true).order("position").order("name"),
        client.from("products").select("category_id,image_path,image").eq("published", true),
      ]);
      if (error) throw error;
      const byCategory = new Map<number, { count: number; imagePath: string; image: string }>();
      for (const p of counts ?? []) {
        if (!p.category_id) continue;
        const current = byCategory.get(p.category_id) ?? { count: 0, imagePath: "", image: "" };
        current.count += 1;
        if (!current.imagePath && !current.image) {
          current.imagePath = p.image_path;
          current.image = p.image;
        }
        byCategory.set(p.category_id, current);
      }
      const signed = await signStoragePaths(client, "product-photos", [
        ...(rows ?? []).map((r) => r.image_path),
        ...[...byCategory.values()].map((v) => v.imagePath),
      ]);
      return (rows ?? [])
        .map((row) => {
          const info = byCategory.get(row.id);
          const image =
            (row.image_path && signed.get(row.image_path)) ||
            (info?.imagePath ? (signed.get(info.imagePath) ?? "") : (info?.image ?? ""));
          return mapCategory(row, image, info?.count ?? 0);
        })
        .filter((c) => c.productCount > 0);
    } catch (error) {
      console.error("[catálogo] Categorias indisponíveis.", error);
      const names = [...new Set(fallbackProducts.map((p) => p.category))];
      return names.map((name, index) => ({
        id: -(index + 1),
        name,
        slug: name
          .normalize("NFD")
          .replace(/[̀-ͯ]/g, "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, ""),
        description: "",
        image: fallbackProducts.find((p) => p.category === name && p.image)?.image ?? "",
        productCount: fallbackProducts.filter((p) => p.category === name).length,
      }));
    }
  },
);

export const getProduct = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) =>
    z.object({ slug: z.string().trim().min(1).max(120) }).parse(input),
  )
  .handler(async ({ data }): Promise<Product | null> => {
    // Mesmo critério da vitrine: quando a listagem usa o catálogo de
    // contingência, os links dos cards apontam para os slugs dele. Sem esta
    // busca, "Personalizar e comprar" abria uma página 404.
    const slug = data.slug.toLowerCase();
    const fromFallback = () =>
      fallbackProducts.find(
        (p) => p.slug === slug || String(p.id) === slug || `produto-${p.id}` === slug,
      ) ?? null;
    // Produtos que só existem no GestECH aparecem na vitrine (via
    // mergeCatalog) e precisam abrir aqui também.
    const fromGestech = async () => {
      const crm = await fetchGestechProducts();
      if (!crm.length) return null;
      const merged = mergeCatalog([], crm);
      return (
        merged.find(
          (p) => p.slug === slug || String(p.id) === slug || p.sku?.toLowerCase() === slug,
        ) ?? null
      );
    };
    try {
      const client = publicCatalogClient();
      const numericId = /^\d+$/.test(slug) ? Number(slug) : null;
      const query = client.from("products").select("*").eq("published", true);
      const { data: row, error } =
        numericId !== null
          ? await query.eq("id", numericId).maybeSingle()
          : await query.eq("slug", slug).maybeSingle();
      if (error) throw error;
      if (!row) return (await fromGestech()) ?? fromFallback();
      const [product] = await hydrateProducts([row], client);
      if (!product) return (await fromGestech()) ?? fromFallback();
      // Mesma mesclagem da vitrine: o card usa a foto/preço do GestECH, então
      // a página do produto precisa usar os mesmos dados (senão a foto do
      // card some ao abrir o produto).
      const crm = await fetchGestechProducts();
      if (!crm.length) return product;
      return mergeCatalog([product], crm).find((p) => p.id === product.id) ?? product;
    } catch (error) {
      console.error("[catálogo] Produto indisponível no banco; usando contingência.", error);
      return (await fromGestech()) ?? fromFallback();
    }
  });

// -----------------------------------------------------------------------------
// Personalização: texto, ponto na foto, áudio e imagens de referência.
// -----------------------------------------------------------------------------

export const savePersonalization = createServerFn({ method: "POST" })
  .inputValidator((input: FormData) => {
    const details = personalizationSchema.parse(JSON.parse(String(input.get("details"))));
    const audio = input.get("audio");
    if (audio instanceof File && audio.size) validateMedia(audio, "audio");
    const references = input
      .getAll("references")
      .filter((f): f is File => f instanceof File && f.size > 0);
    if (references.length > MAX_REFERENCE_IMAGES)
      throw new Error(`Envie no máximo ${MAX_REFERENCE_IMAGES} arquivos.`);
    references.forEach((file) => validateMedia(file, "reference"));
    return { details, audio: audio instanceof File && audio.size ? audio : null, references };
  })
  .handler(async ({ data }) => {
    const { details, audio, references } = data;
    const product = await findProductById(details.productId);
    if (!product) throw new Error("Esse produto não está disponível.");
    if (product.allowsPersonalization === false)
      throw new Error("Este produto não aceita personalização.");
    if (audio) await checkMediaSignature(audio);
    for (const file of references) await checkReferenceSignature(file);

    // 1º destino: o GestECH (CRM), onde a equipe analisa o pedido. Os anexos
    // aparecem direto na tela do pedido, sem depender do Supabase Storage.
    try {
      const id = await savePersonalizationToGestech(product, details, audio, references);
      return { id, hasAudio: !!audio, references: references.length };
    } catch (error) {
      console.warn("[personalização] GestECH indisponível; tentando o Supabase.", error);
    }
    return savePersonalizationToSupabase(details, audio, references);
  });

async function findProductById(id: number): Promise<Product | null> {
  const crm = await fetchGestechProducts();
  try {
    const client = publicCatalogClient();
    const { data: row } = await client
      .from("products")
      .select("*")
      .eq("id", id)
      .eq("published", true)
      .maybeSingle();
    if (row) {
      const [product] = await hydrateProducts([row], client);
      if (product) {
        return crm.length
          ? (mergeCatalog([product], crm).find((p) => p.id === product.id) ?? product)
          : product;
      }
    }
  } catch {
    // Supabase fora do ar: segue para o catálogo do GestECH/contingência.
  }
  if (crm.length) {
    const fromCrm = mergeCatalog([], crm).find((p) => p.id === id);
    if (fromCrm) return fromCrm;
  }
  return fallbackProducts.find((p) => p.id === id) ?? null;
}

async function savePersonalizationToGestech(
  product: Product,
  details: z.infer<typeof personalizationSchema>,
  audio: File | null,
  references: File[],
): Promise<string> {
  const baseUrl = (process.env["GESTECH_STORE_URL"] ?? "http://127.0.0.1:3001").replace(/\/+$/, "");
  const form = new FormData();
  form.set(
    "details",
    JSON.stringify({
      productId: String(product.id),
      sku: product.sku ?? "",
      productName: product.name,
      image: product.image,
      instructions: details.instructions,
      ...(details.point ? { point: details.point } : {}),
    }),
  );
  if (audio) form.set("audio", audio);
  references.forEach((file) => form.append("references", file));
  const response = await fetch(`${baseUrl}/api/store/personalizations`, {
    method: "POST",
    body: form,
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
  const payload = (await response.json().catch(() => null)) as {
    id?: string;
    error?: string;
  } | null;
  if (!response.ok || !payload?.id) {
    throw new Error(payload?.error ?? `GestECH respondeu ${response.status}.`);
  }
  return payload.id;
}

async function savePersonalizationToSupabase(
  details: z.infer<typeof personalizationSchema>,
  audio: File | null,
  references: File[],
) {
  const client = publicCatalogClient();
  // select("*"): bancos ainda sem a coluna allows_personalization (migrations
  // antigas) não podem derrubar a compra; ausente = aceita personalização.
  const product = await client
    .from("products")
    .select("*")
    .eq("id", details.productId)
    .eq("published", true)
    .maybeSingle();
  if (product.error || !product.data) throw new Error("Esse produto não está disponível.");
  if ((product.data as { allows_personalization?: boolean }).allows_personalization === false)
    throw new Error("Este produto não aceita personalização.");
  // Escrita pública deliberada: aceita somente uma personalização limitada para
  // um produto publicado. Nenhum caminho de arquivo é controlado pelo visitante.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const id = crypto.randomUUID();
  const uploaded: { bucket: string; path: string }[] = [];
  const rollback = async () => {
    for (const bucket of new Set(uploaded.map((u) => u.bucket))) {
      await supabaseAdmin.storage
        .from(bucket)
        .remove(uploaded.filter((u) => u.bucket === bucket).map((u) => u.path));
    }
  };
  let audioPath: string | null = null;
  const referencePaths: string[] = [];
  try {
    if (audio) {
      // assinatura já validada no handler
      audioPath = `${id}/audio`;
      const upload = await supabaseAdmin.storage
        .from("personalization-audio")
        .upload(audioPath, audio, { contentType: audio.type, upsert: false });
      if (upload.error) throw new Error("Não foi possível guardar o áudio. Tente novamente.");
      uploaded.push({ bucket: "personalization-audio", path: audioPath });
    }
    for (const [index, file] of references.entries()) {
      const extension = await checkReferenceSignature(file);
      const path = `${id}/${index + 1}-${storageFileName(file.name, extension)}`;
      const upload = await supabaseAdmin.storage
        .from("personalization-references")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (upload.error)
        throw new Error("Não foi possível guardar os arquivos anexados. Tente novamente.");
      uploaded.push({ bucket: "personalization-references", path });
      referencePaths.push(path);
    }
    // Guarda a referência estável da foto do produto, não um link temporário.
    const image = product.data.image_path
      ? `storage:${product.data.image_path}`
      : product.data.image;
    const result = await supabaseAdmin.from("personalizations").insert({
      id,
      product_id: details.productId,
      product_name: product.data.name,
      image,
      instructions: details.instructions,
      point_x: details.point?.x ?? null,
      point_y: details.point?.y ?? null,
      audio_path: audioPath,
      reference_paths: referencePaths,
    });
    if (result.error) throw new Error("Não foi possível guardar a personalização.");
  } catch (error) {
    await rollback();
    throw error instanceof Error ? error : new Error("Não foi possível guardar a personalização.");
  }
  return { id, hasAudio: !!audioPath, references: referencePaths.length };
}

export const readPersonalization = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    // O UUID imprevisível é a capacidade de compartilhamento. Não existe rota de
    // listagem e a tabela e os buckets não têm políticas de acesso a visitantes.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin
      .from("personalizations")
      .select("product_name,image,instructions,point_x,point_y,audio_path,reference_paths")
      .eq("id", data.id)
      .single();
    if (result.error || !result.data) return null;
    const row = result.data;
    const image = await resolveStoredImage(supabaseAdmin, row.image);
    const audio = row.audio_path
      ? await supabaseAdmin.storage
          .from("personalization-audio")
          .createSignedUrl(row.audio_path, 3600)
      : null;
    const refs = await signStoragePaths(
      supabaseAdmin,
      "personalization-references",
      row.reference_paths,
    );
    return {
      productName: row.product_name,
      image,
      instructions: row.instructions,
      point:
        row.point_x !== null && row.point_y !== null
          ? { x: Number(row.point_x), y: Number(row.point_y) }
          : null,
      audio: audio?.data ? browserStorageUrl(audio.data.signedUrl) : null,
      references: row.reference_paths
        .map((path) => ({
          url: refs.get(path) ?? "",
          name: (path.split("/").pop() ?? path).replace(/^\d+-/, ""),
          kind: /\.pdf$/i.test(path) ? ("pdf" as const) : ("image" as const),
        }))
        .filter((r) => r.url),
    };
  });

export type StoreInfo = {
  productionDays: number | null;
  maxInstallments: number | null;
  shippingFlatRate: number | null;
  freeShippingMin: number | null;
  pickupEnabled: boolean | null;
  pickupInstructions: string | null;
  reservationMinutes: number | null;
};

const unknownStoreInfo: StoreInfo = {
  productionDays: null,
  maxInstallments: null,
  shippingFlatRate: null,
  freeShippingMin: null,
  pickupEnabled: null,
  pickupInstructions: null,
  reservationMinutes: null,
};

/**
 * Informações públicas da loja (prazo, frete, parcelas) exibidas na vitrine e
 * na página do produto. Vêm da configuração (store_settings); null quando não
 * configuradas, para nunca mostrar um prazo, frete ou parcelamento inventado.
 */
export const getStoreInfo = createServerFn({ method: "GET" }).handler(
  async (): Promise<StoreInfo> => {
    try {
      const { data, error } = await publicCatalogClient()
        .from("store_settings")
        .select(
          "production_days, max_installments, shipping_flat_rate, free_shipping_min, pickup_enabled, pickup_instructions, reservation_minutes",
        )
        .limit(1)
        .maybeSingle();
      if (error || !data) return unknownStoreInfo;
      return {
        productionDays: data.production_days,
        maxInstallments: data.max_installments,
        shippingFlatRate: data.shipping_flat_rate,
        freeShippingMin: data.free_shipping_min,
        pickupEnabled: data.pickup_enabled,
        pickupInstructions: data.pickup_instructions?.trim() || null,
        reservationMinutes: data.reservation_minutes,
      };
    } catch {
      return unknownStoreInfo;
    }
  },
);

/** Pedidos que contam como venda: pagos e em andamento ou entregues. */
const SOLD_STATUSES = ["paid", "in_production", "ready_to_ship", "shipped", "delivered"] as const;

/**
 * IDs dos produtos mais vendidos (por quantidade em pedidos pagos), do mais
 * vendido para o menos. Só devolve IDs: nenhum dado de pedido sai do servidor.
 * Sem a chave de serviço do Supabase, devolve lista vazia e a vitrine usa os
 * destaques no lugar.
 */
export const getBestSellerIds = createServerFn({ method: "GET" }).handler(
  async (): Promise<number[]> => {
    if (!process.env["SUPABASE_SERVICE_ROLE_KEY"]) return [];
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data, error } = await supabaseAdmin
        .from("order_items")
        .select("product_id, quantity, orders!inner(status)")
        .in("orders.status", [...SOLD_STATUSES])
        .not("product_id", "is", null)
        .limit(5000);
      if (error || !data) return [];
      const sold = new Map<number, number>();
      for (const item of data) {
        if (item.product_id == null) continue;
        sold.set(item.product_id, (sold.get(item.product_id) ?? 0) + item.quantity);
      }
      return [...sold.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 20)
        .map(([id]) => id);
    } catch {
      return [];
    }
  },
);
