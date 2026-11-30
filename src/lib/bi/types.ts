import { z } from "zod";

// Tipos e validações da camada de BI. Arquivo seguro para o navegador: não
// importa nada de servidor. As metas e limites NUNCA ficam aqui; vêm do banco
// (kpi_definitions, kpi_dashboards, bi_settings).

export const KPI_TYPES = ["higher_better", "lower_better", "range"] as const;
export const KPI_UNITS = ["currency", "percent", "count", "days", "hours", "score"] as const;
export const CRITICALITIES = ["baixa", "media", "alta", "critica"] as const;
export const FREQUENCIES = ["tempo_real", "horaria", "diaria", "semanal", "mensal"] as const;
export const DASHBOARD_KEYS = [
  "vendas",
  "financeiro",
  "estoque",
  "produtos",
  "clientes",
  "funil",
  "producao",
  "atendimento",
] as const;

export type KpiType = (typeof KPI_TYPES)[number];
export type KpiUnit = (typeof KPI_UNITS)[number];
export type Criticality = (typeof CRITICALITIES)[number];
export type Frequency = (typeof FREQUENCIES)[number];
export type DashboardKey = (typeof DASHBOARD_KEYS)[number];
export type Status = "green" | "yellow" | "red" | "gray";
export type Priority = "Crítica" | "Alta" | "Média" | "Baixa";

export const kpiTypeLabel: Record<KpiType, string> = {
  higher_better: "Maior melhor",
  lower_better: "Menor melhor",
  range: "Faixa ideal",
};
export const criticalityLabel: Record<Criticality, string> = {
  baixa: "Baixa",
  media: "Média",
  alta: "Alta",
  critica: "Crítica",
};
export const frequencyLabel: Record<Frequency, string> = {
  tempo_real: "Tempo real",
  horaria: "De hora em hora",
  diaria: "Diária",
  semanal: "Semanal",
  mensal: "Mensal",
};
export const unitLabel: Record<KpiUnit, string> = {
  currency: "R$",
  percent: "%",
  count: "quantidade",
  days: "dias",
  hours: "horas",
  score: "nota 1–5",
};
export const statusLabel: Record<Status, string> = {
  green: "Verde",
  yellow: "Amarelo",
  red: "Vermelho",
  gray: "Sem dados",
};

/** Intervalo de atualização automática por frequência (null = só manual). */
export const frequencyRefreshMs: Record<Frequency, number | null> = {
  tempo_real: 60_000,
  horaria: 60 * 60_000,
  diaria: null,
  semanal: null,
  mensal: null,
};

export type KpiDefinition = {
  key: string;
  dashboardKey: string;
  name: string;
  description: string;
  unit: KpiUnit;
  kpiType: KpiType;
  target: number | null;
  greenLimit: number | null;
  yellowLimit: number | null;
  redLimit: number | null;
  rangeMin: number | null;
  rangeMax: number | null;
  weight: number;
  criticality: Criticality;
  frequency: Frequency;
  scalesWithPeriod: boolean;
  paramValue: number | null;
  paramLabel: string;
  position: number;
  active: boolean;
  updatedAt: string;
};

export type DashboardDefinition = {
  key: string;
  name: string;
  description: string;
  weight: number;
  position: number;
  active: boolean;
  updatedAt: string;
};

export type BiSettings = {
  healthGreenMin: number;
  healthYellowMin: number;
  pointsGreen: number;
  pointsYellow: number;
  pointsRed: number;
  updatedAt: string;
};

export type BiConfig = {
  dashboards: DashboardDefinition[];
  kpis: KpiDefinition[];
  settings: BiSettings;
};

// -----------------------------------------------------------------------------
// Resultado calculado
// -----------------------------------------------------------------------------

export type Limits = {
  green: number | null;
  yellow: number | null;
  red: number | null;
  rangeMin: number | null;
  rangeMax: number | null;
};

export type Trend = {
  direction: "up" | "down" | "flat" | null;
  /** true quando a direção é boa para o KPI; null quando não há tendência. */
  good: boolean | null;
  series: number[];
};

export type Recommendation = {
  kpiKey: string;
  kpiName: string;
  dashboardKey: string;
  dashboardName: string;
  status: Status;
  problem: string;
  evidence: string;
  priority: Priority;
  action: string;
};

export type KpiResult = {
  key: string;
  name: string;
  description: string;
  unit: KpiUnit;
  kpiType: KpiType;
  criticality: Criticality;
  frequency: Frequency;
  weight: number;
  value: number | null;
  previous: number | null;
  delta: number | null;
  deltaPct: number | null;
  target: number | null;
  limits: Limits;
  status: Status;
  critical: boolean;
  attainment: number | null;
  trend: Trend;
  /** Contexto curto (ex.: nome do produto líder). */
  detail: string;
  diagnosis: string;
  recommendation: Recommendation | null;
  /** Tabela de drill-down relacionada. */
  drillId: string | null;
};

export type ChartSeries = { key: string; label: string; color: string };
export type ChartSpec = {
  id: string;
  title: string;
  description: string;
  kind: "line" | "bar" | "hbar";
  xKey: string;
  unit: KpiUnit;
  series: ChartSeries[];
  data: Record<string, string | number | null>[];
};

export type DrillColumn = {
  key: string;
  label: string;
  format?: "money" | "int" | "pct" | "days" | "hours" | "date" | "datetime" | "text" | "score";
};
export type DrillTable = {
  id: string;
  title: string;
  description: string;
  columns: DrillColumn[];
  rows: Record<string, string | number | null>[];
  link?: { kind: "order" | "customer" | "product"; idKey: string; labelKey: string };
};

export type DiagnosisFactor = {
  factor: string;
  current: string;
  previous: string;
  changePct: number | null;
  /** "pp" quando a variação é em pontos percentuais (taxas). */
  changeUnit?: "pct" | "pp";
  impact: number;
  sharePct: number | null;
};

export type Diagnosis = {
  headline: string;
  details: string[];
  factors: DiagnosisFactor[];
};

export type DashboardResult = {
  key: string;
  name: string;
  description: string;
  weight: number;
  score: number | null;
  status: Status;
  kpis: KpiResult[];
  diagnosis: Diagnosis;
  recommendations: Recommendation[];
  charts: ChartSpec[];
  drill: DrillTable[];
  refreshMs: number | null;
};

export type BiPeriod = {
  from: string;
  to: string;
  days: number;
  previousFrom: string;
  previousTo: string;
  compare: "previous" | "year";
};

export type HealthResult = {
  score: number | null;
  status: Status;
  dashboards: { key: string; name: string; weight: number; score: number | null; status: Status }[];
};

export type BiReport = {
  generatedAt: string;
  period: BiPeriod;
  health: HealthResult;
  dashboards: DashboardResult[];
  recommendations: Recommendation[];
  dataNotes: string[];
  categories: { id: number; name: string }[];
};

// -----------------------------------------------------------------------------
// Entradas validadas (server functions)
// -----------------------------------------------------------------------------

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const biFiltersSchema = z
  .object({
    from: isoDate,
    to: isoDate,
    compare: z.enum(["previous", "year"]).default("previous"),
    paymentMethod: z.enum(["all", "pix", "credit_card", "debit_card"]).default("all"),
    categoryId: z.number().int().positive().nullable().default(null),
    dashboard: z.enum(DASHBOARD_KEYS).nullable().default(null),
  })
  .refine((v) => v.from <= v.to, { message: "A data inicial deve ser anterior à final." })
  .refine(
    (v) => (Date.parse(v.to) - Date.parse(v.from)) / 86_400_000 <= 366,
    "Escolha um período de até 1 ano.",
  );
export type BiFilters = z.infer<typeof biFiltersSchema>;

const limit = z.number().finite().min(-1e9).max(1e12).nullable();

export const kpiUpdateSchema = z
  .object({
    key: z.string().regex(/^[a-z_]{3,40}$/),
    target: limit,
    greenLimit: limit,
    yellowLimit: limit,
    redLimit: limit,
    rangeMin: limit,
    rangeMax: limit,
    weight: z.number().min(0).max(100),
    criticality: z.enum(CRITICALITIES),
    kpiType: z.enum(KPI_TYPES),
    frequency: z.enum(FREQUENCIES),
    scalesWithPeriod: z.boolean(),
    paramValue: limit,
    active: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.kpiType === "range") {
      if (v.rangeMin == null && v.rangeMax == null)
        ctx.addIssue({ code: "custom", message: "Faixa ideal: informe o mínimo e/ou o máximo." });
      if (v.rangeMin != null && v.rangeMax != null && v.rangeMin > v.rangeMax)
        ctx.addIssue({ code: "custom", message: "O mínimo da faixa deve ser menor que o máximo." });
      return;
    }
    if (v.target == null && v.greenLimit == null)
      ctx.addIssue({ code: "custom", message: "Informe a meta ou o limite verde." });
    const g = v.greenLimit ?? v.target;
    const y = v.yellowLimit;
    const r = v.redLimit;
    if (v.kpiType === "higher_better") {
      if (g != null && y != null && y > g)
        ctx.addIssue({ code: "custom", message: "Maior melhor: o limite amarelo deve ser ≤ ao verde." });
      if (y != null && r != null && r > y)
        ctx.addIssue({ code: "custom", message: "Maior melhor: o limite vermelho deve ser ≤ ao amarelo." });
    } else {
      if (g != null && y != null && y < g)
        ctx.addIssue({ code: "custom", message: "Menor melhor: o limite amarelo deve ser ≥ ao verde." });
      if (y != null && r != null && r < y)
        ctx.addIssue({ code: "custom", message: "Menor melhor: o limite vermelho deve ser ≥ ao amarelo." });
    }
  });
export type KpiUpdate = z.infer<typeof kpiUpdateSchema>;

export const dashboardWeightsSchema = z.object({
  weights: z
    .array(
      z.object({
        key: z.enum(DASHBOARD_KEYS),
        weight: z.number().min(0).max(1000),
        active: z.boolean(),
      }),
    )
    .min(1)
    .max(DASHBOARD_KEYS.length),
});

export const biSettingsSchema = z
  .object({
    healthGreenMin: z.number().min(0).max(100),
    healthYellowMin: z.number().min(0).max(100),
    pointsGreen: z.number().min(0).max(100),
    pointsYellow: z.number().min(0).max(100),
    pointsRed: z.number().min(0).max(100),
  })
  .refine((v) => v.healthYellowMin <= v.healthGreenMin, "O mínimo amarelo deve ser ≤ ao verde.")
  .refine(
    (v) => v.pointsRed <= v.pointsYellow && v.pointsYellow <= v.pointsGreen,
    "Pontos: vermelho ≤ amarelo ≤ verde.",
  );

export const changeLogSchema = z.object({
  page: z.number().int().min(1).max(10_000).default(1),
  entityKey: z.string().max(40).optional(),
});

export type ChangeLogEntry = {
  id: number;
  entity: string;
  entityKey: string;
  entityName: string;
  field: string;
  fieldLabel: string;
  oldValue: string | null;
  newValue: string | null;
  changedByEmail: string;
  changedAt: string;
};

// -----------------------------------------------------------------------------
// Atendimentos
// -----------------------------------------------------------------------------

export const TICKET_CHANNELS = ["whatsapp", "email", "instagram", "telefone", "site", "outro"] as const;
export const TICKET_STATUSES = ["aberto", "em_andamento", "resolvido", "cancelado"] as const;
export const ticketChannelLabel: Record<(typeof TICKET_CHANNELS)[number], string> = {
  whatsapp: "WhatsApp",
  email: "E-mail",
  instagram: "Instagram",
  telefone: "Telefone",
  site: "Site",
  outro: "Outro",
};
export const ticketStatusLabel: Record<(typeof TICKET_STATUSES)[number], string> = {
  aberto: "Aberto",
  em_andamento: "Em andamento",
  resolvido: "Resolvido",
  cancelado: "Cancelado",
};

const optionalInstant = z.string().datetime({ offset: true }).nullable();

export const ticketSaveSchema = z
  .object({
    id: z.string().uuid().nullable(),
    customerName: z.string().trim().max(120).default(""),
    customerEmail: z.union([z.literal(""), z.string().trim().toLowerCase().email().max(160)]).default(""),
    orderNumber: z
      .union([z.literal(""), z.string().trim().toUpperCase().regex(/^PA-\d{1,10}$/, "Use o formato PA-1001.")])
      .default(""),
    channel: z.enum(TICKET_CHANNELS),
    subject: z.string().trim().min(2, "Descreva o assunto.").max(160),
    status: z.enum(TICKET_STATUSES),
    openedAt: z.string().datetime({ offset: true }),
    firstResponseAt: optionalInstant,
    resolvedAt: optionalInstant,
    rating: z.number().int().min(1).max(5).nullable(),
    notes: z.string().max(2000).default(""),
  })
  .refine((v) => !v.firstResponseAt || v.firstResponseAt >= v.openedAt, {
    message: "A primeira resposta não pode ser antes da abertura.",
  })
  .refine((v) => !v.resolvedAt || v.resolvedAt >= v.openedAt, {
    message: "A resolução não pode ser antes da abertura.",
  });
export type TicketInput = z.infer<typeof ticketSaveSchema>;

export const ticketListSchema = z.object({
  status: z.enum(["all", ...TICKET_STATUSES]).default("all"),
  page: z.number().int().min(1).max(10_000).default(1),
});

export type Ticket = {
  id: string;
  number: string;
  customerName: string;
  customerEmail: string;
  orderId: string | null;
  orderNumber: string;
  channel: (typeof TICKET_CHANNELS)[number];
  subject: string;
  status: (typeof TICKET_STATUSES)[number];
  openedAt: string;
  firstResponseAt: string | null;
  resolvedAt: string | null;
  rating: number | null;
  notes: string;
};

// -----------------------------------------------------------------------------
// Eventos do funil
// -----------------------------------------------------------------------------

export const ANALYTICS_EVENTS = ["page_view", "product_view", "add_to_cart", "checkout_start"] as const;
export const trackEventSchema = z.object({
  sessionId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
  event: z.enum(ANALYTICS_EVENTS),
  path: z.string().max(300).default(""),
  productId: z.number().int().positive().nullable().default(null),
});
