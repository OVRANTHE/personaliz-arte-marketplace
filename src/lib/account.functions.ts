import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { profileSchema, savedAddressSchema } from "./account-schema";

// Server functions da área do cliente (/conta). Exigem login; cada função só
// enxerga os dados do próprio usuário.

function fail(error: unknown, fallback: string): never {
  if (error instanceof Error && "expose" in error) throw new Error(error.message);
  console.error("[conta]", error);
  throw new Error(fallback);
}

const account = () => import("./account.server");

export const accountProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    try {
      return await (await account()).getProfile(context.userId);
    } catch (error) {
      fail(error, "Não foi possível carregar seus dados.");
    }
  });

export const accountSaveProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => profileSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      return await (await account()).saveProfile(context.userId, data);
    } catch (error) {
      fail(error, "Não foi possível salvar seus dados.");
    }
  });

export const accountSaveAddress = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => savedAddressSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      return await (await account()).saveAddress(context.userId, data);
    } catch (error) {
      fail(error, "Não foi possível salvar o endereço.");
    }
  });

export const accountDeleteAddress = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    try {
      return await (await account()).deleteAddress(context.userId, data.id);
    } catch (error) {
      fail(error, "Não foi possível excluir o endereço.");
    }
  });

export const accountOrder = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    try {
      return await (await account()).getAccountOrder(context.userId, data.id);
    } catch (error) {
      fail(error, "Não foi possível abrir o pedido.");
    }
  });
