import { createServerFn } from "@tanstack/react-start";
import { requireAdmin } from "./admin.functions";
import {
  biFiltersSchema,
  biSettingsSchema,
  changeLogSchema,
  dashboardWeightsSchema,
  kpiUpdateSchema,
  ticketListSchema,
  ticketSaveSchema,
} from "./bi/types";

// Server functions do BI. Todas as do painel exigem administrador (has_role
// conferido no banco) e usam o token do próprio administrador.

function fail(error: unknown, fallback: string): never {
  if (error instanceof Error && "expose" in error) throw new Error(error.message);
  console.error("[bi]", error);
  throw new Error(fallback);
}

export const biReport = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => biFiltersSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { loadReport } = await import("./bi.server");
      return await loadReport(context.supabase, data);
    } catch (error) {
      fail(error, "Não foi possível calcular os indicadores.");
    }
  });

export const biConfig = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async ({ context }) => {
    try {
      const { loadConfig } = await import("./bi.server");
      return await loadConfig(context.supabase);
    } catch (error) {
      fail(error, "Não foi possível carregar a governança de KPIs.");
    }
  });

export const biUpdateKpi = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => kpiUpdateSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { updateKpi } = await import("./bi.server");
      await updateKpi(context.supabase, data);
      return { ok: true };
    } catch (error) {
      fail(error, "Não foi possível salvar o KPI.");
    }
  });

export const biUpdateWeights = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => dashboardWeightsSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { updateDashboardWeights } = await import("./bi.server");
      await updateDashboardWeights(context.supabase, data.weights);
      return { ok: true };
    } catch (error) {
      fail(error, "Não foi possível salvar os pesos.");
    }
  });

export const biUpdateSettings = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => biSettingsSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { updateSettings } = await import("./bi.server");
      await updateSettings(context.supabase, data);
      return { ok: true };
    } catch (error) {
      fail(error, "Não foi possível salvar as regras do Health Score.");
    }
  });

export const biChangeLog = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => changeLogSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { loadChangeLog } = await import("./bi.server");
      return await loadChangeLog(context.supabase, data.page, data.entityKey);
    } catch (error) {
      fail(error, "Não foi possível carregar o histórico.");
    }
  });

export const biListTickets = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => ticketListSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { listTickets } = await import("./bi.server");
      return await listTickets(context.supabase, data.status, data.page);
    } catch (error) {
      fail(error, "Não foi possível carregar os atendimentos.");
    }
  });

export const biSaveTicket = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => ticketSaveSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { saveTicket } = await import("./bi.server");
      return await saveTicket(context.supabase, context.userId, data);
    } catch (error) {
      fail(error, "Não foi possível salvar o atendimento.");
    }
  });
