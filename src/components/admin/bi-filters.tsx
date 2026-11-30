import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { biReport } from "@/lib/bi.functions";
import type { BiFilters, DashboardKey } from "@/lib/bi/types";

// Filtros do BI guardados na URL (links compartilháveis) e consulta do relatório.

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const biSearchSchema = z.object({
  de: isoDate.optional().catch(undefined),
  ate: isoDate.optional().catch(undefined),
  comparar: z.enum(["previous", "year"]).optional().catch(undefined),
  pagamento: z.enum(["all", "pix", "credit_card", "debit_card"]).optional().catch(undefined),
  categoria: z.coerce.number().int().positive().optional().catch(undefined),
});
export type BiSearch = z.infer<typeof biSearchSchema>;

const DAY = 86_400_000;
export const todayBr = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
const shiftDays = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10);

export function filtersFrom(search: BiSearch, dashboard: DashboardKey | null): BiFilters {
  const to = search.ate ?? todayBr();
  let from = search.de ?? shiftDays(to, -29);
  if (from > to) from = to;
  return {
    from,
    to,
    compare: search.comparar ?? "previous",
    paymentMethod: search.pagamento ?? "all",
    categoryId: search.categoria ?? null,
    dashboard,
  };
}

export function useBiReport(filters: BiFilters, refreshMs?: number | null) {
  const fetchReport = useServerFn(biReport);
  return useQuery({
    queryKey: ["admin", "bi", "report", filters],
    queryFn: () => fetchReport({ data: filters }),
    placeholderData: keepPreviousData,
    refetchInterval: refreshMs ?? false,
    staleTime: 30_000,
    retry: false,
  });
}

const presets = [
  { label: "7 dias", days: 7 },
  { label: "30 dias", days: 30 },
  { label: "90 dias", days: 90 },
] as const;

export function BiFiltersBar({
  filters,
  onChange,
  categories,
  showCategory,
  fetching,
  onRefresh,
}: {
  filters: BiFilters;
  onChange: (next: BiSearch) => void;
  categories: { id: number; name: string }[];
  showCategory: boolean;
  fetching: boolean;
  onRefresh: () => void;
}) {
  const today = todayBr();
  const current: BiSearch = {
    de: filters.from,
    ate: filters.to,
    comparar: filters.compare,
    pagamento: filters.paymentMethod,
    categoria: filters.categoryId ?? undefined,
  };
  const activePreset = filters.to === today ? presets.find((p) => shiftDays(today, -(p.days - 1)) === filters.from)?.days : undefined;
  const monthStart = `${today.slice(0, 8)}01`;

  return (
    <div className="bi-filters" role="group" aria-label="Filtros do BI">
      <div className="admin-segmented" role="group" aria-label="Período rápido">
        {presets.map((p) => (
          <Button
            key={p.days}
            size="sm"
            variant={activePreset === p.days ? "default" : "ghost"}
            aria-pressed={activePreset === p.days}
            onClick={() => onChange({ ...current, de: shiftDays(today, -(p.days - 1)), ate: today })}
          >
            {p.label}
          </Button>
        ))}
        <Button
          size="sm"
          variant={filters.from === monthStart && filters.to === today && !activePreset ? "default" : "ghost"}
          onClick={() => onChange({ ...current, de: monthStart, ate: today })}
        >
          Este mês
        </Button>
      </div>
      <label className="bi-filter">
        <span>De</span>
        <input
          type="date"
          className="admin-input"
          value={filters.from}
          max={filters.to}
          onChange={(e) => e.target.value && onChange({ ...current, de: e.target.value })}
        />
      </label>
      <label className="bi-filter">
        <span>Até</span>
        <input
          type="date"
          className="admin-input"
          value={filters.to}
          min={filters.from}
          max={today}
          onChange={(e) => e.target.value && onChange({ ...current, ate: e.target.value })}
        />
      </label>
      <label className="bi-filter">
        <span>Comparar com</span>
        <select
          className="admin-input"
          value={filters.compare}
          onChange={(e) => onChange({ ...current, comparar: e.target.value as BiSearch["comparar"] })}
        >
          <option value="previous">Período anterior</option>
          <option value="year">Mesmo período do ano passado</option>
        </select>
      </label>
      <label className="bi-filter">
        <span>Pagamento</span>
        <select
          className="admin-input"
          value={filters.paymentMethod}
          onChange={(e) => onChange({ ...current, pagamento: e.target.value as BiSearch["pagamento"] })}
        >
          <option value="all">Todos</option>
          <option value="pix">PIX</option>
          <option value="credit_card">Cartão de crédito</option>
          <option value="debit_card">Cartão de débito</option>
        </select>
      </label>
      {showCategory && (
        <label className="bi-filter">
          <span>Categoria</span>
          <select
            className="admin-input"
            value={filters.categoryId ?? ""}
            onChange={(e) => onChange({ ...current, categoria: e.target.value ? Number(e.target.value) : undefined })}
          >
            <option value="">Todas</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <Button variant="outline" size="sm" onClick={onRefresh} disabled={fetching} aria-label="Recalcular indicadores">
        <RefreshCw className={fetching ? "animate-spin" : ""} />
      </Button>
    </div>
  );
}
