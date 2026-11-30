import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  checkImageSignature,
  signStoragePaths,
  type CategoryRow,
  type ProductRow,
} from "./catalog.server";
import {
  MAX_PRODUCT_IMAGES,
  type AdminCategory,
  type AdminCategoryInput,
  type AdminImage,
  type AdminProduct,
  type AdminProductInput,
  type AdminStockType,
  type DashboardData,
  type StockMovementView,
} from "./admin-schema";
import type { OrderStatus } from "./order-status";

// Serviço do painel administrativo. Recebe o cliente Supabase autenticado com o
// token do administrador: toda escrita passa pela RLS (has_role) e as regras de
// estoque pelas funções do banco (admin_adjust_stock ...).

export type Db = SupabaseClient<Database>;
const BUCKET = "product-photos";

/** Erro com mensagem que pode ser mostrada ao administrador. */
export class AdminError extends Error {
  readonly expose = true;
}

export type DbError = { code?: string; message?: string; details?: string } | null;

export function dbFail(error: DbError, fallback: string): never {
  if ((error?.code === "P0001" || error?.code === "42501") && error.message)
    throw new AdminError(error.message);
  if (error) console.error("[admin]", error);
  throw new AdminError(fallback);
}

// -----------------------------------------------------------------------------
// Acesso
// -----------------------------------------------------------------------------

export async function isAdmin(db: Db, userId: string) {
  // O login local do painel não depende da role no banco.
  const { localAdminFromRequest } = await import("./local-admin-auth.server");
  if (localAdminFromRequest()) return true;
  const role = await db.rpc("has_role", { _user_id: userId, _role: "admin" });
  return !role.error && role.data === true;
}

// -----------------------------------------------------------------------------
// Dashboard
// -----------------------------------------------------------------------------

const num = z.coerce.number();
const dashboardResult = z.object({
  period_days: num,
  generated_at: z.string(),
  totals: z.object({
    sales_count: num,
    sales_revenue: num,
    period_revenue: num,
    period_sales: num,
    month_revenue: num,
    month_sales: num,
    average_ticket: num,
    orders_today: num,
    revenue_today: num,
    pending_payment: num,
    to_fulfill: num,
    customers: num,
    products_active: num,
    low_stock_count: num,
  }),
  series: z.array(z.object({ day: z.string(), revenue: num, sales: num, orders: num })),
  status_breakdown: z.record(num),
  top_products: z.array(
    z.object({
      product_id: z.number().nullable(),
      name: z.string(),
      sku: z.string().nullable(),
      quantity: num,
      revenue: num,
    }),
  ),
  low_stock: z.array(
    z.object({
      id: z.number(),
      name: z.string(),
      sku: z.string().nullable(),
      stock: num,
      low_stock_threshold: num,
      published: z.boolean(),
    }),
  ),
  recent_customers: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      email: z.string(),
      created_at: z.string(),
      orders: num,
      spent: num,
    }),
  ),
  recent_orders: z.array(
    z.object({
      id: z.string(),
      number: z.string(),
      customer_name: z.string(),
      status: z.string(),
      total: num,
      created_at: z.string(),
    }),
  ),
});

export async function loadDashboard(db: Db, days: number): Promise<DashboardData> {
  const { data, error } = await db.rpc("admin_dashboard", { _days: days });
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") {
      throw new AdminError(
        "O dashboard precisa da migração database/migrations/0005_admin_panel.sql. Aplique-a no banco.",
      );
    }
    dbFail(error, "Não foi possível carregar o dashboard.");
  }
  const r = dashboardResult.parse(data);
  const t = r.totals;
  return {
    periodDays: r.period_days,
    generatedAt: r.generated_at,
    totals: {
      salesCount: t.sales_count,
      salesRevenue: t.sales_revenue,
      periodRevenue: t.period_revenue,
      periodSales: t.period_sales,
      monthRevenue: t.month_revenue,
      monthSales: t.month_sales,
      averageTicket: t.average_ticket,
      ordersToday: t.orders_today,
      revenueToday: t.revenue_today,
      pendingPayment: t.pending_payment,
      toFulfill: t.to_fulfill,
      customers: t.customers,
      productsActive: t.products_active,
      lowStockCount: t.low_stock_count,
    },
    series: r.series.map((s) => ({
      day: s.day.slice(0, 10),
      revenue: s.revenue,
      sales: s.sales,
      orders: s.orders,
    })),
    statusBreakdown: r.status_breakdown as Partial<Record<OrderStatus, number>>,
    topProducts: r.top_products.map((p) => ({
      productId: p.product_id,
      name: p.name,
      sku: p.sku ?? "",
      quantity: p.quantity,
      revenue: p.revenue,
    })),
    lowStock: r.low_stock.map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      stock: p.stock,
      lowStockThreshold: p.low_stock_threshold,
      published: p.published,
    })),
    recentCustomers: r.recent_customers.map((c) => ({
      id: c.id,
      name: c.name,
      email: c.email,
      createdAt: c.created_at,
      orders: c.orders,
      spent: c.spent,
    })),
    recentOrders: r.recent_orders.map((o) => ({
      id: o.id,
      number: o.number,
      customerName: o.customer_name,
      status: o.status as OrderStatus,
      total: o.total,
      createdAt: o.created_at,
    })),
  };
}

// -----------------------------------------------------------------------------
// Produtos
// -----------------------------------------------------------------------------

function productPaths(row: Pick<ProductRow, "image_path" | "gallery_paths">) {
  return [row.image_path, ...row.gallery_paths].filter(Boolean);
}

function parseSpecifications(value: unknown) {
  const parsed = z.array(z.object({ label: z.string(), value: z.string() })).safeParse(value);
  return parsed.success ? parsed.data : [];
}

function toAdminProduct(row: ProductRow, signed: Map<string, string>): AdminProduct {
  const images: AdminImage[] = productPaths(row).map((path) => ({
    path,
    url: signed.get(path) ?? "",
  }));
  return {
    id: row.id,
    sku: row.sku ?? "",
    slug: row.slug,
    name: row.name,
    description: row.description,
    categoryId: row.category_id,
    category: row.category,
    price: row.price === null ? null : Number(row.price),
    compareAtPrice: row.compare_at_price === null ? null : Number(row.compare_at_price),
    costPrice: row.cost_price === null ? null : Number(row.cost_price),
    dimensions: row.dimensions,
    capacity: row.capacity,
    weightGrams: row.weight_grams,
    imageNote: row.image_note,
    specifications: parseSpecifications(row.specifications),
    published: row.published,
    featured: row.featured,
    allowsPersonalization: row.allows_personalization,
    trackStock: row.track_stock,
    stock: row.stock,
    lowStockThreshold: row.low_stock_threshold,
    images,
    legacyImage: row.image_path ? "" : row.image,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listAdminProducts(db: Db): Promise<AdminProduct[]> {
  const { data, error } = await db.from("products").select("*").order("id", { ascending: false });
  if (error) dbFail(error, "Não foi possível carregar os produtos.");
  const rows = data ?? [];
  const signed = await signStoragePaths(
    db,
    BUCKET,
    rows.flatMap((r) => productPaths(r)),
  );
  return rows.map((row) => toAdminProduct(row, signed));
}

async function fetchProduct(db: Db, id: number) {
  const { data, error } = await db.from("products").select("*").eq("id", id).maybeSingle();
  if (error) dbFail(error, "Não foi possível abrir o produto.");
  if (!data) throw new AdminError("Produto não encontrado.");
  return data;
}

export async function getAdminProduct(
  db: Db,
  id: number,
): Promise<{ product: AdminProduct; movements: StockMovementView[] }> {
  const row = await fetchProduct(db, id);
  const [signed, movements] = await Promise.all([
    signStoragePaths(db, BUCKET, productPaths(row)),
    db
      .from("stock_movements")
      .select("id,type,quantity,balance_after,reason,created_at,orders(number)")
      .eq("product_id", id)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);
  if (movements.error) console.error("[admin] movimentações", movements.error);
  return {
    product: toAdminProduct(row, signed),
    movements: (movements.data ?? []).map((m) => ({
      id: m.id,
      type: m.type,
      quantity: m.quantity,
      balanceAfter: m.balance_after,
      reason: m.reason,
      orderNumber: m.orders?.number ?? null,
      createdAt: m.created_at,
    })),
  };
}

function uniqueViolation(error: DbError) {
  const text = `${error?.message ?? ""} ${error?.details ?? ""}`;
  if (text.includes("sku")) return "Já existe um produto com este SKU.";
  if (text.includes("slug")) return "Já existe um produto com este endereço (slug).";
  if (text.includes("name")) return "Já existe uma categoria com este nome.";
  return "Registro duplicado.";
}

export async function saveAdminProduct(db: Db, p: AdminProductInput) {
  const { data: category, error: categoryError } = await db
    .from("categories")
    .select("id,name")
    .eq("id", p.categoryId)
    .maybeSingle();
  if (categoryError) dbFail(categoryError, "Não foi possível conferir a categoria.");
  if (!category) throw new AdminError("Categoria não encontrada.");

  const row = {
    name: p.name,
    description: p.description,
    category_id: category.id,
    category: category.name,
    sku: p.sku || null,
    price: p.price,
    compare_at_price: p.compareAtPrice,
    cost_price: p.costPrice,
    dimensions: p.dimensions,
    capacity: p.capacity,
    weight_grams: p.weightGrams,
    image_note: p.imageNote,
    specifications: p.specifications,
    published: p.published,
    featured: p.featured,
    allows_personalization: p.allowsPersonalization,
    track_stock: p.trackStock,
    low_stock_threshold: p.lowStockThreshold,
    // Vazio: o gatilho products_before_write gera o slug a partir do nome.
    slug: p.slug ?? "",
  };

  const result = p.id
    ? await db.from("products").update(row).eq("id", p.id).select("*").single()
    : await db.from("products").insert(row).select("*").single();
  if (result.error) {
    if (result.error.code === "23505") throw new AdminError(uniqueViolation(result.error));
    if (result.error.code === "23514")
      throw new AdminError(
        "Algum campo está fora do formato aceito (confira o slug e os valores).",
      );
    dbFail(result.error, "Não foi possível salvar o produto.");
  }
  const saved = result.data;

  // Estoque inicial passa pela função atômica para gerar a movimentação.
  if (!p.id && p.trackStock && p.initialStock && p.initialStock > 0) {
    const stock = await db.rpc("admin_adjust_stock", {
      _product_id: saved.id,
      _type: "entrada",
      _quantity: p.initialStock,
      _reason: "Estoque inicial no cadastro",
    });
    if (stock.error) console.error("[admin] estoque inicial", stock.error);
  }

  notifyGestech({
    personalizarteId: saved.id,
    sku: saved.sku ?? `PA-${saved.id}`,
    name: saved.name,
    description: saved.description,
    category: saved.category,
    dimensions: saved.dimensions,
    capacity: saved.capacity,
    price: saved.price,
    active: saved.published,
    featured: saved.featured,
  });
  return { id: saved.id, slug: saved.slug };
}

export async function setProductPublished(db: Db, id: number, published: boolean) {
  const { data, error } = await db
    .from("products")
    .update({ published })
    .eq("id", id)
    .select("id,sku,published")
    .maybeSingle();
  if (error) dbFail(error, "Não foi possível alterar o produto.");
  if (!data) throw new AdminError("Produto não encontrado.");
  if (data.sku) notifyGestech({ sku: data.sku, active: data.published });
  return { id: data.id, published: data.published };
}

export async function deleteAdminProduct(db: Db, id: number) {
  const row = await fetchProduct(db, id);
  const result = await db.from("products").delete().eq("id", id);
  if (result.error) {
    if (result.error.code === "23503") {
      throw new AdminError(
        "Este produto tem personalizações de clientes vinculadas. Desative-o em vez de excluir.",
      );
    }
    dbFail(result.error, "Não foi possível excluir o produto. Desative-o em vez de excluir.");
  }
  const paths = productPaths(row);
  if (paths.length) await db.storage.from(BUCKET).remove(paths);
  if (row.sku) notifyGestech({ sku: row.sku, active: false });
  return { ok: true };
}

export async function uploadProductImage(
  db: Db,
  productId: number,
  file: File,
): Promise<AdminImage[]> {
  const row = await fetchProduct(db, productId);
  const current = productPaths(row);
  if (current.length >= MAX_PRODUCT_IMAGES)
    throw new AdminError(
      `O produto já tem ${MAX_PRODUCT_IMAGES} imagens. Remova uma antes de enviar outra.`,
    );
  const ext = await checkImageSignature(file);
  const path = `produtos/${productId}/${crypto.randomUUID()}.${ext}`;
  const upload = await db.storage
    .from(BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (upload.error) {
    console.error("[admin] upload", upload.error);
    throw new AdminError("Não foi possível enviar a imagem.");
  }
  const update = row.image_path
    ? { gallery_paths: [...row.gallery_paths, path] }
    : { image_path: path, image: "" };
  const { data, error } = await db
    .from("products")
    .update(update)
    .eq("id", productId)
    .select("*")
    .single();
  if (error) {
    await db.storage.from(BUCKET).remove([path]);
    dbFail(error, "Não foi possível salvar a imagem no produto.");
  }
  const signed = await signStoragePaths(db, BUCKET, productPaths(data));
  return productPaths(data).map((p) => ({ path: p, url: signed.get(p) ?? "" }));
}

/** Reordena, define a principal (primeira) e remove imagens. Só aceita caminhos que já são do produto. */
export async function updateProductImages(
  db: Db,
  productId: number,
  paths: string[],
): Promise<AdminImage[]> {
  const row = await fetchProduct(db, productId);
  const current = productPaths(row);
  const wanted = [...new Set(paths)];
  if (wanted.length !== paths.length) throw new AdminError("Lista de imagens com itens repetidos.");
  if (wanted.some((p) => !current.includes(p)))
    throw new AdminError("A lista de imagens mudou. Recarregue a página.");
  const removed = current.filter((p) => !wanted.includes(p));
  const [main, ...gallery] = wanted;
  const { data, error } = await db
    .from("products")
    .update({ image_path: main ?? "", gallery_paths: gallery, ...(main ? { image: "" } : {}) })
    .eq("id", productId)
    .select("*")
    .single();
  if (error) dbFail(error, "Não foi possível atualizar as imagens.");
  if (removed.length) await db.storage.from(BUCKET).remove(removed);
  const signed = await signStoragePaths(db, BUCKET, productPaths(data));
  return productPaths(data).map((p) => ({ path: p, url: signed.get(p) ?? "" }));
}

export async function adjustStock(
  db: Db,
  input: { productId: number; type: AdminStockType; quantity: number; reason: string },
) {
  const { data, error } = await db.rpc("admin_adjust_stock", {
    _product_id: input.productId,
    _type: input.type,
    _quantity: input.quantity,
    _reason: input.reason,
  });
  if (error) dbFail(error, "Não foi possível movimentar o estoque.");
  return { stock: data };
}

// -----------------------------------------------------------------------------
// Categorias
// -----------------------------------------------------------------------------

function toAdminCategory(row: CategoryRow, image: string, productCount: number): AdminCategory {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    image,
    imagePath: row.image_path,
    position: row.position,
    active: row.active,
    productCount,
  };
}

export async function listAdminCategories(db: Db): Promise<AdminCategory[]> {
  const [{ data: rows, error }, { data: products, error: productsError }] = await Promise.all([
    db.from("categories").select("*").order("position").order("name"),
    db.from("products").select("category_id"),
  ]);
  if (error) dbFail(error, "Não foi possível carregar as categorias.");
  if (productsError) console.error("[admin] contagem de produtos", productsError);
  const counts = new Map<number, number>();
  for (const p of products ?? [])
    if (p.category_id) counts.set(p.category_id, (counts.get(p.category_id) ?? 0) + 1);
  const signed = await signStoragePaths(
    db,
    BUCKET,
    (rows ?? []).map((r) => r.image_path),
  );
  return (rows ?? []).map((r) =>
    toAdminCategory(r, r.image_path ? (signed.get(r.image_path) ?? "") : "", counts.get(r.id) ?? 0),
  );
}

export async function saveAdminCategory(db: Db, c: AdminCategoryInput, file: File | null) {
  let current: CategoryRow | null = null;
  if (c.id) {
    const { data, error } = await db.from("categories").select("*").eq("id", c.id).maybeSingle();
    if (error) dbFail(error, "Não foi possível abrir a categoria.");
    if (!data) throw new AdminError("Categoria não encontrada.");
    current = data;
  }

  let imagePath: string | undefined;
  if (file) {
    const ext = await checkImageSignature(file);
    imagePath = `categorias/${crypto.randomUUID()}.${ext}`;
    const upload = await db.storage
      .from(BUCKET)
      .upload(imagePath, file, { contentType: file.type, upsert: false });
    if (upload.error) {
      console.error("[admin] upload categoria", upload.error);
      throw new AdminError("Não foi possível enviar a imagem da categoria.");
    }
  } else if (c.removeImage) {
    imagePath = "";
  }

  let position: number | undefined;
  if (!current) {
    const { data: last } = await db
      .from("categories")
      .select("position")
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    position = (last?.position ?? 0) + 1;
  }

  const row = {
    name: c.name,
    slug: c.slug, // vazio: o gatilho gera um slug único a partir do nome
    description: c.description,
    active: c.active,
    ...(imagePath !== undefined ? { image_path: imagePath } : {}),
    ...(position !== undefined ? { position } : {}),
  };
  const result = current
    ? await db.from("categories").update(row).eq("id", current.id).select("id").single()
    : await db.from("categories").insert(row).select("id").single();
  if (result.error) {
    if (imagePath) await db.storage.from(BUCKET).remove([imagePath]);
    if (result.error.code === "23505")
      throw new AdminError(
        uniqueViolation(result.error).replace(
          "produto com este endereço",
          "categoria com este endereço",
        ),
      );
    if (result.error.code === "23514")
      throw new AdminError("Confira o nome, o slug e a descrição da categoria.");
    dbFail(result.error, "Não foi possível salvar a categoria.");
  }
  // Remove a imagem anterior somente depois de gravar a nova referência.
  if (imagePath !== undefined && current?.image_path && current.image_path !== imagePath) {
    await db.storage.from(BUCKET).remove([current.image_path]);
  }
  return { id: result.data.id };
}

export async function setCategoryActive(db: Db, id: number, active: boolean) {
  const { data, error } = await db
    .from("categories")
    .update({ active })
    .eq("id", id)
    .select("id,active")
    .maybeSingle();
  if (error) dbFail(error, "Não foi possível alterar a categoria.");
  if (!data) throw new AdminError("Categoria não encontrada.");
  return data;
}

export async function reorderCategories(db: Db, ids: number[]) {
  const { error } = await db.rpc("admin_reorder_categories", { _ids: ids });
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") {
      throw new AdminError(
        "A reordenação precisa da migração database/migrations/0005_admin_panel.sql.",
      );
    }
    dbFail(error, "Não foi possível reordenar as categorias.");
  }
  return { ok: true };
}

export async function deleteAdminCategory(db: Db, id: number, moveTo: number | undefined) {
  const { data, error } = await db.rpc("admin_delete_category", {
    _id: id,
    ...(moveTo ? { _move_to: moveTo } : {}),
  });
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") {
      throw new AdminError(
        "A exclusão precisa da migração database/migrations/0005_admin_panel.sql.",
      );
    }
    dbFail(error, "Não foi possível excluir a categoria.");
  }
  const parsed = z.object({ moved: z.number(), image_path: z.string() }).safeParse(data);
  if (parsed.success && parsed.data.image_path)
    await db.storage.from(BUCKET).remove([parsed.data.image_path]);
  return { moved: parsed.success ? parsed.data.moved : 0 };
}

// -----------------------------------------------------------------------------
// GestECH (opcional, melhor esforço, fora do caminho da vitrine)
// -----------------------------------------------------------------------------

function notifyGestech(payload: Record<string, unknown>) {
  const baseUrl = (process.env["GESTECH_STOCK_URL"] ?? "").replace(/\/+$/, "");
  const secret = process.env["GESTECH_PERSONALIZARTE_SYNC_SECRET"];
  if (!baseUrl || !secret) return;
  void fetch(`${baseUrl}/api/personalizarte/products`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-gestech-sync-secret": secret },
    body: JSON.stringify(payload),
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  }).catch(() => {});
}
