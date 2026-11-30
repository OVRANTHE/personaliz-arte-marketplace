import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { adminAccess } from "./admin-access";
import {
  adminCategorySchema,
  adminProductSchema,
  couponSchema,
  customerListSchema,
  dashboardSchema,
  deleteCategorySchema,
  idSchema,
  movementListSchema,
  orderListSchema,
  orderNotesSchema,
  orderStatusChangeSchema,
  productImagesSchema,
  reorderSchema,
  refundSchema,
  reportSchema,
  settingsSchema,
  stockAdjustSchema,
  toggleSchema,
  uuidSchema,
} from "./admin-schema";
import { validateMedia } from "./product-schema";

// Server functions do painel administrativo. O papel "admin" é conferido no
// banco (has_role) a cada chamada e as escritas usam o token do próprio
// administrador, então a RLS continua valendo. Os módulos *.server são
// carregados sob demanda para nunca entrarem no pacote do navegador.

const requireAdmin = createMiddleware({ type: "function" })
  .middleware([adminAccess])
  .server(async ({ next, context }) => {
    if (context.localAdminEmail) return next();
    const { isAdmin } = await import("./admin.server");
    if (!(await isAdmin(context.supabase, context.userId))) {
      throw new Error("Acesso restrito a administradores.");
    }
    return next();
  });

function fail(error: unknown, fallback: string): never {
  if (error instanceof Error && "expose" in error) throw new Error(error.message);
  console.error("[admin]", error);
  throw new Error(fallback);
}

function readImage(input: FormData, field: string) {
  const file = input.get(field);
  if (!(file instanceof File) || !file.size) return null;
  validateMedia(file, "photo");
  return file;
}

/** Usado pelo layout do painel para decidir se mostra o conteúdo. */
export const adminSession = createServerFn({ method: "GET" })
  .middleware([adminAccess])
  .handler(async ({ context }) => {
    if (context.localAdminEmail) {
      return { allowed: true, email: context.localAdminEmail };
    }
    const { isAdmin } = await import("./admin.server");
    const email = typeof context.claims["email"] === "string" ? context.claims["email"] : "";
    return { allowed: await isAdmin(context.supabase, context.userId), email };
  });

// -----------------------------------------------------------------------------
// Dashboard
// -----------------------------------------------------------------------------

export const adminDashboard = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => dashboardSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { loadDashboard } = await import("./admin.server");
      return await loadDashboard(context.supabase, data.days);
    } catch (error) {
      fail(error, "Não foi possível carregar o dashboard.");
    }
  });

// -----------------------------------------------------------------------------
// Produtos
// -----------------------------------------------------------------------------

export const adminListProducts = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async ({ context }) => {
    try {
      const { listAdminProducts } = await import("./admin.server");
      return await listAdminProducts(context.supabase);
    } catch (error) {
      fail(error, "Não foi possível carregar os produtos.");
    }
  });

export const adminGetProduct = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => idSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { getAdminProduct } = await import("./admin.server");
      return await getAdminProduct(context.supabase, data.id);
    } catch (error) {
      fail(error, "Não foi possível abrir o produto.");
    }
  });

export const adminSaveProduct = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => adminProductSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { saveAdminProduct } = await import("./admin.server");
      return await saveAdminProduct(context.supabase, data);
    } catch (error) {
      fail(error, "Não foi possível salvar o produto.");
    }
  });

export const adminSetProductPublished = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => toggleSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { setProductPublished } = await import("./admin.server");
      return await setProductPublished(context.supabase, data.id, data.value);
    } catch (error) {
      fail(error, "Não foi possível alterar o produto.");
    }
  });

export const adminDeleteProduct = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => idSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { deleteAdminProduct } = await import("./admin.server");
      return await deleteAdminProduct(context.supabase, data.id);
    } catch (error) {
      fail(error, "Não foi possível excluir o produto.");
    }
  });

export const adminUploadProductImage = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: FormData) => {
    const { id } = idSchema.parse({ id: Number(input.get("productId")) });
    const file = readImage(input, "image");
    if (!file) throw new Error("Escolha uma imagem.");
    return { productId: id, file };
  })
  .handler(async ({ data, context }) => {
    try {
      const { uploadProductImage } = await import("./admin.server");
      return await uploadProductImage(context.supabase, data.productId, data.file);
    } catch (error) {
      fail(error, "Não foi possível enviar a imagem.");
    }
  });

export const adminUpdateProductImages = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => productImagesSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { updateProductImages } = await import("./admin.server");
      return await updateProductImages(context.supabase, data.productId, data.paths);
    } catch (error) {
      fail(error, "Não foi possível atualizar as imagens.");
    }
  });

export const adminAdjustStock = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => stockAdjustSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { adjustStock } = await import("./admin.server");
      return await adjustStock(context.supabase, data);
    } catch (error) {
      fail(error, "Não foi possível movimentar o estoque.");
    }
  });

// -----------------------------------------------------------------------------
// Categorias
// -----------------------------------------------------------------------------

export const adminListCategories = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async ({ context }) => {
    try {
      const { listAdminCategories } = await import("./admin.server");
      return await listAdminCategories(context.supabase);
    } catch (error) {
      fail(error, "Não foi possível carregar as categorias.");
    }
  });

export const adminSaveCategory = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: FormData) => {
    const category = adminCategorySchema.parse(JSON.parse(String(input.get("category") ?? "{}")));
    return { category, file: readImage(input, "image") };
  })
  .handler(async ({ data, context }) => {
    try {
      const { saveAdminCategory } = await import("./admin.server");
      return await saveAdminCategory(context.supabase, data.category, data.file);
    } catch (error) {
      fail(error, "Não foi possível salvar a categoria.");
    }
  });

export const adminSetCategoryActive = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => toggleSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { setCategoryActive } = await import("./admin.server");
      return await setCategoryActive(context.supabase, data.id, data.value);
    } catch (error) {
      fail(error, "Não foi possível alterar a categoria.");
    }
  });

export const adminReorderCategories = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => reorderSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { reorderCategories } = await import("./admin.server");
      return await reorderCategories(context.supabase, data.ids);
    } catch (error) {
      fail(error, "Não foi possível reordenar as categorias.");
    }
  });

export const adminDeleteCategory = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => deleteCategorySchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { deleteAdminCategory } = await import("./admin.server");
      return await deleteAdminCategory(context.supabase, data.id, data.moveTo);
    } catch (error) {
      fail(error, "Não foi possível excluir a categoria.");
    }
  });

// -----------------------------------------------------------------------------
// Pedidos, clientes, cupons, configurações, estoque e relatórios
// -----------------------------------------------------------------------------

const ops = () => import("./admin-ops.server");

export const adminListOrders = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => orderListSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      return await (await ops()).listOrders(context.supabase, data);
    } catch (error) {
      fail(error, "Não foi possível carregar os pedidos.");
    }
  });

export const adminGetOrder = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => uuidSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      return await (await ops()).getOrder(context.supabase, data.id);
    } catch (error) {
      fail(error, "Não foi possível abrir o pedido.");
    }
  });

export const adminChangeOrderStatus = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => orderStatusChangeSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      return await (await ops()).changeOrderStatus(context.supabase, data);
    } catch (error) {
      fail(error, "Não foi possível alterar o status.");
    }
  });

export const adminSaveOrderNotes = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => orderNotesSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      return await (await ops()).saveOrderNotes(context.supabase, data);
    } catch (error) {
      fail(error, "Não foi possível salvar.");
    }
  });

export const adminListCustomers = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => customerListSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      return await (await ops()).listCustomers(context.supabase, data);
    } catch (error) {
      fail(error, "Não foi possível carregar os clientes.");
    }
  });

export const adminGetCustomer = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => uuidSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      return await (await ops()).getCustomer(context.supabase, data.id);
    } catch (error) {
      fail(error, "Não foi possível abrir o cliente.");
    }
  });

export const adminListCoupons = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async ({ context }) => {
    try {
      return await (await ops()).listCoupons(context.supabase);
    } catch (error) {
      fail(error, "Não foi possível carregar os cupons.");
    }
  });

export const adminSaveCoupon = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => couponSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      return await (await ops()).saveCoupon(context.supabase, data);
    } catch (error) {
      fail(error, "Não foi possível salvar o cupom.");
    }
  });

export const adminSetCouponActive = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => toggleSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      return await (await ops()).setCouponActive(context.supabase, data.id, data.value);
    } catch (error) {
      fail(error, "Não foi possível alterar o cupom.");
    }
  });

export const adminDeleteCoupon = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => idSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      return await (await ops()).deleteCoupon(context.supabase, data.id);
    } catch (error) {
      fail(error, "Não foi possível excluir o cupom.");
    }
  });

export const adminGetSettings = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async ({ context }) => {
    try {
      return await (await ops()).getSettings(context.supabase);
    } catch (error) {
      fail(error, "Não foi possível carregar as configurações.");
    }
  });

export const adminSaveSettings = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => settingsSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      return await (await ops()).saveSettings(context.supabase, data);
    } catch (error) {
      fail(error, "Não foi possível salvar as configurações.");
    }
  });

export const adminListMovements = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => movementListSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      return await (await ops()).listMovements(context.supabase, data);
    } catch (error) {
      fail(error, "Não foi possível carregar as movimentações.");
    }
  });

export const adminSalesReport = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => reportSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      return await (await ops()).salesReport(context.supabase, data.from, data.to);
    } catch (error) {
      fail(error, "Não foi possível gerar o relatório.");
    }
  });

export const adminExportOrders = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => reportSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      return await (await ops()).exportOrders(context.supabase, data.from, data.to);
    } catch (error) {
      fail(error, "Não foi possível exportar.");
    }
  });

/**
 * Reembolso total ou parcial pela API do Mercado Pago. O pedido só muda para
 * "Reembolsado" quando o webhook confirmar.
 */
export const adminRefundOrder = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => refundSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { refundOrderPayment } = await import("./orders.server");
      return await refundOrderPayment({ ...data, adminUserId: context.userId });
    } catch (error) {
      fail(error, "Não foi possível solicitar o reembolso.");
    }
  });
