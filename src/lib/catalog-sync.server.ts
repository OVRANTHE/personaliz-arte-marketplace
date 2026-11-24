import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";

export const catalogSyncProductSchema = z.object({
  personalizarteId: z.number().int().positive().nullable().optional(),
  sku: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(100),
  description: z.string().max(1000).optional().default(""),
  category: z.string().max(80).optional().default("Personalizados"),
  dimensions: z.string().max(100).optional().default(""),
  capacity: z.string().max(100).optional().default(""),
  imageUrl: z.string().max(2048).optional().default(""),
  price: z.number().nonnegative().nullable().optional().default(null),
  active: z.boolean().optional().default(true),
  featured: z.boolean().optional().default(false),
});

export type CatalogSyncProduct = z.infer<typeof catalogSyncProductSchema>;

export function catalogSyncRow(
  product: CatalogSyncProduct,
): Database["public"]["Tables"]["products"]["Insert"] {
  return {
    ...(product.personalizarteId ? { id: product.personalizarteId } : {}),
    sku: product.sku,
    name: product.name,
    description: product.description,
    category: product.category,
    dimensions: product.dimensions,
    capacity: product.capacity,
    image: product.imageUrl,
    image_path: "",
    image_note: "Foto gerenciada pelo GestECH",
    price: product.price,
    published: product.active,
    featured: product.featured,
  };
}
