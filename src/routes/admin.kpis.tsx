import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, History, Pencil, Save, Scale, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AdminCard,
  AdminPageHeader,
  EmptyState,
  ErrorBlock,
  errorMessage,
  Field,
  LoadingBlock,
} from "@/components/admin/admin-ui";
import { StatusBadge } from "@/components/admin/bi-ui";
import {
  biChangeLog,
  biConfig,
  biUpdateKpi,
  biUpdateSettings,
  biUpdateWeights,
} from "@/lib/bi.functions";
import { formatValue } from "@/lib/bi/advice";
import {
  CRITICALITIES,
  criticalityLabel,
  DASHBOARD_KEYS,
  FREQUENCIES,
  frequencyLabel,
  KPI_TYPES,
  kpiTypeLabel,
  unitLabel,
  type BiConfig,
  type KpiDefinition,
  type KpiUpdate,
} from "@/lib/bi/types";
import { formatDateTime } from "@/lib/order-status";

export const Route = createFileRoute("/admin/kpis")({
  head: () => ({
    meta: [
      { title: "Governança de KPIs | Painel PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: KpiGovernancePage,
});

type Tab = "kpis" | "pesos" | "health" | "historico";
const tabs: { id: Tab; label: string; icon: typeof BarChart3 }[] = [
  { id: "kpis", label: "Metas e semáforos", icon: SlidersHorizontal },
  { id: "pesos", label: "Pesos dos painéis", icon: Scale },
  { id: "health", label: "Regras do Health Score", icon: BarChart3 },
  { id: "historico", label: "Histórico", icon: History },
];

function KpiGovernancePage() {
  const [tab, setTab] = useState<Tab>("kpis");
  const fetchConfig = useServerFn(biConfig);
  const config = useQuery({ queryKey: ["admin", "bi", "config"], queryFn: () => fetchConfig(), retry: false });

  return (
    <>
      <AdminPageHeader
        title="Dashboard mestre de KPIs"
        description="Metas, limites, pesos e regras de todos os indicadores. Tudo é lido do banco; cada alteração fica no histórico."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link to="/admin/bi">
              <BarChart3 />
              Ver Health Score
            </Link>
          </Button>
        }
      />
      <div className="admin-segmented bi-gov-tabs" role="tablist" aria-label="Governança">
        {tabs.map((t) => (
          <Button
            key={t.id}
            role="tab"
            size="sm"
            variant={tab === t.id ? "default" : "ghost"}
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
          >
            <t.icon />
            {t.label}
          </Button>
        ))}
      </div>
      {tab === "historico" ? (
        <ChangeLog config={config.data ?? null} />
      ) : config.isPending ? (
        <LoadingBlock />
      ) : config.error || !config.data ? (
        <ErrorBlock error={config.error} onRetry={() => void config.refetch()} />
      ) : tab === "kpis" ? (
        <KpiTable config={config.data} />
      ) : tab === "pesos" ? (
        <WeightsForm config={config.data} />
      ) : (
        <HealthRulesForm config={config.data} />
      )}
    </>
  );
}

function useInvalidateBi() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: ["admin", "bi"] });
  };
}

// -----------------------------------------------------------------------------
// KPIs
// -----------------------------------------------------------------------------

function rulesSummary(k: KpiDefinition) {
  const scale = k.scalesWithPeriod ? " (mensal, proporcional ao período)" : "";
  if (k.kpiType === "range") {
    return `Faixa ${formatValue(k.rangeMin, k.unit)} – ${formatValue(k.rangeMax, k.unit)}${scale}; amarelo até ${k.yellowLimit ?? 20}% fora; crítico além de ${k.redLimit ?? 50}%`;
  }
  const higher = k.kpiType === "higher_better";
  const g = k.greenLimit ?? k.target;
  const y = k.yellowLimit ?? (k.target == null ? null : k.target * (higher ? 0.7 : 1.3));
  const r = k.redLimit ?? (k.target == null ? null : k.target * (higher ? 0.4 : 1.6));
  const op = higher ? "≥" : "≤";
  return `Verde ${op} ${formatValue(g, k.unit)} · amarelo ${op} ${formatValue(y, k.unit)} · crítico ${higher ? "<" : ">"} ${formatValue(r, k.unit)}${scale}`;
}

function KpiTable({ config }: { config: BiConfig }) {
  const [editing, setEditing] = useState<KpiDefinition | null>(null);
  const dashboards = new Map(config.dashboards.map((d) => [d.key, d.name]));
  return (
    <div className="admin-stack">
      {DASHBOARD_KEYS.map((dash) => {
        const list = config.kpis.filter((k) => k.dashboardKey === dash);
        if (!list.length) return null;
        return (
          <AdminCard key={dash} title={dashboards.get(dash) ?? dash}>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>KPI</th>
                    <th>Tipo</th>
                    <th className="num">Meta</th>
                    <th>Semáforo</th>
                    <th className="num">Peso</th>
                    <th>Criticidade</th>
                    <th>Frequência</th>
                    <th aria-label="Ações" />
                  </tr>
                </thead>
                <tbody>
                  {list.map((k) => (
                    <tr key={k.key} className={k.active ? "" : "bi-inactive"}>
                      <td>
                        <strong>{k.name}</strong>
                        <div className="admin-sub-cell">
                          {k.description}
                          {!k.active && " · inativo"}
                        </div>
                      </td>
                      <td>{kpiTypeLabel[k.kpiType]}</td>
                      <td className="num">{k.kpiType === "range" ? "faixa" : formatValue(k.target, k.unit)}</td>
                      <td className="admin-sub-cell">{rulesSummary(k)}</td>
                      <td className="num">{k.weight}</td>
                      <td>{criticalityLabel[k.criticality]}</td>
                      <td>{frequencyLabel[k.frequency]}</td>
                      <td>
                        <Button variant="ghost" size="sm" onClick={() => setEditing(k)} aria-label={`Editar ${k.name}`}>
                          <Pencil />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </AdminCard>
        );
      })}
      {editing && <KpiDialog kpi={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

const toNumber = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
const toText = (v: number | null) => (v == null ? "" : String(v));

function KpiDialog({ kpi, onClose }: { kpi: KpiDefinition; onClose: () => void }) {
  const save = useServerFn(biUpdateKpi);
  const invalidate = useInvalidateBi();
  const [form, setForm] = useState({
    target: toText(kpi.target),
    greenLimit: toText(kpi.greenLimit),
    yellowLimit: toText(kpi.yellowLimit),
    redLimit: toText(kpi.redLimit),
    rangeMin: toText(kpi.rangeMin),
    rangeMax: toText(kpi.rangeMax),
    weight: String(kpi.weight),
    criticality: kpi.criticality,
    kpiType: kpi.kpiType,
    frequency: kpi.frequency,
    scalesWithPeriod: kpi.scalesWithPeriod,
    paramValue: toText(kpi.paramValue),
    active: kpi.active,
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));
  const mutation = useMutation({
    mutationFn: (data: KpiUpdate) => save({ data }),
    onSuccess: () => {
      toast.success(`${kpi.name}: regras salvas e registradas no histórico.`);
      invalidate();
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const range = form.kpiType === "range";
  const unit = unitLabel[kpi.unit];

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const numbers = [form.target, form.greenLimit, form.yellowLimit, form.redLimit, form.rangeMin, form.rangeMax, form.paramValue, form.weight];
    if (numbers.some((v) => v.trim() !== "" && !Number.isFinite(Number(v.replace(",", "."))))) {
      toast.error("Use apenas números nos campos de meta, limites e peso.");
      return;
    }
    mutation.mutate({
      key: kpi.key,
      target: toNumber(form.target),
      greenLimit: toNumber(form.greenLimit),
      yellowLimit: toNumber(form.yellowLimit),
      redLimit: toNumber(form.redLimit),
      rangeMin: toNumber(form.rangeMin),
      rangeMax: toNumber(form.rangeMax),
      weight: toNumber(form.weight) ?? 0,
      criticality: form.criticality,
      kpiType: form.kpiType,
      frequency: form.frequency,
      scalesWithPeriod: form.scalesWithPeriod,
      paramValue: toNumber(form.paramValue),
      active: form.active,
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="admin-dialog sm:max-w-2xl">
        <form onSubmit={submit} className="admin-stack">
          <DialogHeader>
            <DialogTitle>{kpi.name}</DialogTitle>
            <DialogDescription>
              {kpi.description} Unidade: {unit}.
            </DialogDescription>
          </DialogHeader>
          <div className="admin-form-grid">
            <Field label="Tipo do KPI">
              <select className="admin-input" value={form.kpiType} onChange={(e) => set("kpiType", e.target.value as typeof form.kpiType)}>
                {KPI_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {kpiTypeLabel[t]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={`Meta (${unit})`} hint={range ? "Opcional na faixa ideal." : "Vazio = usar o limite verde."}>
              <input className="admin-input" inputMode="decimal" value={form.target} onChange={(e) => set("target", e.target.value)} />
            </Field>
            {range ? (
              <>
                <Field label={`Faixa ideal: mínimo (${unit})`}>
                  <input className="admin-input" inputMode="decimal" value={form.rangeMin} onChange={(e) => set("rangeMin", e.target.value)} />
                </Field>
                <Field label={`Faixa ideal: máximo (${unit})`}>
                  <input className="admin-input" inputMode="decimal" value={form.rangeMax} onChange={(e) => set("rangeMax", e.target.value)} />
                </Field>
                <Field label="Limite amarelo (% fora da faixa)" hint="Até quanto fora da faixa ainda é amarelo. Padrão 20%.">
                  <input className="admin-input" inputMode="decimal" value={form.yellowLimit} onChange={(e) => set("yellowLimit", e.target.value)} />
                </Field>
                <Field label="Limite vermelho crítico (% fora da faixa)" hint="Além disso, prioridade máxima. Padrão 50%.">
                  <input className="admin-input" inputMode="decimal" value={form.redLimit} onChange={(e) => set("redLimit", e.target.value)} />
                </Field>
              </>
            ) : (
              <>
                <Field
                  label={`Limite verde (${unit})`}
                  hint={form.kpiType === "higher_better" ? "Verde quando ≥ este valor. Vazio = meta." : "Verde quando ≤ este valor. Vazio = meta."}
                >
                  <input className="admin-input" inputMode="decimal" value={form.greenLimit} onChange={(e) => set("greenLimit", e.target.value)} />
                </Field>
                <Field
                  label={`Limite amarelo (${unit})`}
                  hint={form.kpiType === "higher_better" ? "Amarelo até este valor; abaixo é vermelho. Vazio = 70% da meta." : "Amarelo até este valor; acima é vermelho. Vazio = 130% da meta."}
                >
                  <input className="admin-input" inputMode="decimal" value={form.yellowLimit} onChange={(e) => set("yellowLimit", e.target.value)} />
                </Field>
                <Field
                  label={`Limite vermelho crítico (${unit})`}
                  hint={form.kpiType === "higher_better" ? "Abaixo disso: prioridade máxima. Vazio = 40% da meta." : "Acima disso: prioridade máxima. Vazio = 160% da meta."}
                >
                  <input className="admin-input" inputMode="decimal" value={form.redLimit} onChange={(e) => set("redLimit", e.target.value)} />
                </Field>
              </>
            )}
            <Field label="Peso no painel" hint="0 a 100. Peso 0 tira o KPI da nota.">
              <input className="admin-input" inputMode="decimal" value={form.weight} onChange={(e) => set("weight", e.target.value)} />
            </Field>
            <Field label="Criticidade" hint="Aumenta a prioridade das recomendações.">
              <select className="admin-input" value={form.criticality} onChange={(e) => set("criticality", e.target.value as typeof form.criticality)}>
                {CRITICALITIES.map((c) => (
                  <option key={c} value={c}>
                    {criticalityLabel[c]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Frequência de cálculo" hint="Tempo real e horária atualizam a tela automaticamente.">
              <select className="admin-input" value={form.frequency} onChange={(e) => set("frequency", e.target.value as typeof form.frequency)}>
                {FREQUENCIES.map((f) => (
                  <option key={f} value={f}>
                    {frequencyLabel[f]}
                  </option>
                ))}
              </select>
            </Field>
            {kpi.paramLabel && (
              <Field label={kpi.paramLabel} hint="Parâmetro da regra de cálculo deste KPI.">
                <input className="admin-input" inputMode="decimal" value={form.paramValue} onChange={(e) => set("paramValue", e.target.value)} />
              </Field>
            )}
          </div>
          <div className="admin-switch-list">
            <label className="admin-switch-row">
              <input type="checkbox" checked={form.scalesWithPeriod} onChange={(e) => set("scalesWithPeriod", e.target.checked)} />
              Meta e limites são mensais (proporcionais aos dias do período filtrado)
            </label>
            <label className="admin-switch-row">
              <input type="checkbox" checked={form.active} onChange={(e) => set("active", e.target.checked)} />
              KPI ativo (aparece nos painéis e entra no Health Score)
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              <Save />
              {mutation.isPending ? "Salvando…" : "Salvar regras"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// -----------------------------------------------------------------------------
// Pesos dos painéis
// -----------------------------------------------------------------------------

function WeightsForm({ config }: { config: BiConfig }) {
  const save = useServerFn(biUpdateWeights);
  const invalidate = useInvalidateBi();
  const [rows, setRows] = useState(() =>
    config.dashboards.map((d) => ({ key: d.key, name: d.name, weight: String(d.weight), active: d.active })),
  );
  useEffect(() => {
    setRows(config.dashboards.map((d) => ({ key: d.key, name: d.name, weight: String(d.weight), active: d.active })));
  }, [config.dashboards]);
  const total = rows.reduce((s, r) => s + (r.active ? Number(r.weight.replace(",", ".")) || 0 : 0), 0);
  const mutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          weights: rows.map((r) => ({
            key: r.key as (typeof DASHBOARD_KEYS)[number],
            weight: Number(r.weight.replace(",", ".")) || 0,
            active: r.active,
          })),
        },
      }),
    onSuccess: () => {
      toast.success("Pesos salvos e registrados no histórico.");
      invalidate();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <AdminCard
      title="Pesos dos painéis no Health Score"
      description="O Health Score é a média das notas dos painéis ponderada por estes pesos. A coluna Participação mostra o peso relativo."
    >
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Painel</th>
              <th className="num">Peso</th>
              <th className="num">Participação</th>
              <th>Entra no score</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const w = Number(r.weight.replace(",", ".")) || 0;
              return (
                <tr key={r.key}>
                  <td>{r.name}</td>
                  <td className="num">
                    <input
                      className="admin-input bi-num-input"
                      inputMode="decimal"
                      aria-label={`Peso de ${r.name}`}
                      value={r.weight}
                      onChange={(e) => setRows((list) => list.map((x, n) => (n === i ? { ...x, weight: e.target.value } : x)))}
                    />
                  </td>
                  <td className="num">{r.active && total > 0 ? `${((w / total) * 100).toFixed(1).replace(".", ",")}%` : "—"}</td>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`${r.name} entra no score`}
                      checked={r.active}
                      onChange={(e) => setRows((list) => list.map((x, n) => (n === i ? { ...x, active: e.target.checked } : x)))}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="admin-page-actions">
        <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
          <Save />
          {mutation.isPending ? "Salvando…" : "Salvar pesos"}
        </Button>
      </div>
    </AdminCard>
  );
}

// -----------------------------------------------------------------------------
// Regras do Health Score
// -----------------------------------------------------------------------------

function HealthRulesForm({ config }: { config: BiConfig }) {
  const save = useServerFn(biUpdateSettings);
  const invalidate = useInvalidateBi();
  const s = config.settings;
  const [form, setForm] = useState({
    healthGreenMin: String(s.healthGreenMin),
    healthYellowMin: String(s.healthYellowMin),
    pointsGreen: String(s.pointsGreen),
    pointsYellow: String(s.pointsYellow),
    pointsRed: String(s.pointsRed),
  });
  const n = (v: string) => Number(v.replace(",", "."));
  const mutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          healthGreenMin: n(form.healthGreenMin),
          healthYellowMin: n(form.healthYellowMin),
          pointsGreen: n(form.pointsGreen),
          pointsYellow: n(form.pointsYellow),
          pointsRed: n(form.pointsRed),
        },
      }),
    onSuccess: () => {
      toast.success("Regras do Health Score salvas e registradas no histórico.");
      invalidate();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const field = (key: keyof typeof form, label: string, hint: string) => (
    <Field label={label} hint={hint}>
      <input className="admin-input" inputMode="decimal" value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} />
    </Field>
  );
  return (
    <div className="bi-two">
      <AdminCard title="Classificação do Health Score" description="Faixas de 0 a 100 para o score global e para a nota de cada painel.">
        <div className="admin-form-grid">
          {field("healthGreenMin", "Verde a partir de", "Padrão 80 (80 a 100 = verde).")}
          {field("healthYellowMin", "Amarelo a partir de", "Padrão 60 (60 a 79 = amarelo; abaixo = vermelho).")}
        </div>
        <ul className="bi-counts">
          <li>
            <StatusBadge status="green" label={`${form.healthGreenMin} a 100`} />
          </li>
          <li>
            <StatusBadge status="yellow" label={`${form.healthYellowMin} a ${Math.max(n(form.healthGreenMin) - 1, 0)}`} />
          </li>
          <li>
            <StatusBadge status="red" label={`0 a ${Math.max(n(form.healthYellowMin) - 1, 0)}`} />
          </li>
          <li>
            <StatusBadge status="gray" label="sem dados" />
          </li>
        </ul>
      </AdminCard>
      <AdminCard title="Pontos por cor do KPI" description="Nota do painel = média dos pontos dos seus KPIs, ponderada pelo peso de cada KPI. KPIs cinza não entram.">
        <div className="admin-form-grid">
          {field("pointsGreen", "KPI verde vale", "Padrão 100.")}
          {field("pointsYellow", "KPI amarelo vale", "Padrão 70.")}
          {field("pointsRed", "KPI vermelho vale", "Padrão 25.")}
        </div>
        <div className="admin-page-actions">
          <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
            <Save />
            {mutation.isPending ? "Salvando…" : "Salvar regras"}
          </Button>
        </div>
      </AdminCard>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Histórico
// -----------------------------------------------------------------------------

function ChangeLog({ config }: { config: BiConfig | null }) {
  const [page, setPage] = useState(1);
  const [entityKey, setEntityKey] = useState("");
  const fetchLog = useServerFn(biChangeLog);
  const log = useQuery({
    queryKey: ["admin", "bi", "log", page, entityKey],
    queryFn: () => fetchLog({ data: { page, entityKey: entityKey || undefined } }),
    retry: false,
  });
  const options = useMemo(
    () => [
      ...(config?.kpis ?? []).map((k) => ({ value: k.key, label: `KPI · ${k.name}` })),
      ...(config?.dashboards ?? []).map((d) => ({ value: d.key, label: `Painel · ${d.name}` })),
      { value: "1", label: "Regras do Health Score" },
    ],
    [config],
  );
  const pages = log.data ? Math.max(1, Math.ceil(log.data.total / log.data.pageSize)) : 1;
  return (
    <AdminCard
      title="Histórico de alterações"
      description="Registrado pelo banco a cada alteração: administrador, data, valor antigo e valor novo."
      actions={
        <select
          className="admin-input"
          aria-label="Filtrar histórico"
          value={entityKey}
          onChange={(e) => {
            setEntityKey(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Todas as alterações</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      }
    >
      {log.isPending ? (
        <LoadingBlock />
      ) : log.error || !log.data ? (
        <ErrorBlock error={log.error} onRetry={() => void log.refetch()} />
      ) : log.data.entries.length === 0 ? (
        <EmptyState icon={History} title="Nenhuma alteração registrada ainda." />
      ) : (
        <>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Administrador</th>
                  <th>Item</th>
                  <th>Campo</th>
                  <th>Valor antigo</th>
                  <th>Valor novo</th>
                </tr>
              </thead>
              <tbody>
                {log.data.entries.map((e) => (
                  <tr key={e.id}>
                    <td>{formatDateTime(e.changedAt)}</td>
                    <td>{e.changedByEmail}</td>
                    <td>{e.entityName}</td>
                    <td>{e.fieldLabel}</td>
                    <td className="admin-code">{e.oldValue ?? "vazio"}</td>
                    <td className="admin-code">{e.newValue ?? "vazio"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="admin-pagination">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Anterior
              </Button>
              <span>
                Página {page} de {pages}
              </span>
              <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                Próxima
              </Button>
            </div>
          )}
        </>
      )}
    </AdminCard>
  );
}
