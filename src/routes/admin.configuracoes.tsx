import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  AdminCard,
  AdminPageHeader,
  ErrorBlock,
  Field,
  LoadingBlock,
  errorMessage,
} from "@/components/admin/admin-ui";
import { adminGetSettings, adminSaveSettings } from "@/lib/admin.functions";
import {
  moneyInput,
  parseIntInput,
  parseMoneyInput,
  settingsSchema,
  type StoreSettings,
} from "@/lib/admin-schema";
import { formatDateTime } from "@/lib/order-status";

export const Route = createFileRoute("/admin/configuracoes")({
  head: () => ({
    meta: [
      { title: "Configurações | Painel PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const fetchSettings = useServerFn(adminGetSettings);
  const query = useQuery({ queryKey: ["admin", "settings"], queryFn: () => fetchSettings() });
  return (
    <>
      <AdminPageHeader
        title="Configurações"
        description={
          query.data
            ? `Última alteração em ${formatDateTime(query.data.updatedAt)}`
            : "Frete, retirada, pagamento e prazos"
        }
      />
      {query.isPending ? (
        <LoadingBlock />
      ) : query.error ? (
        <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <SettingsForm key={query.data.updatedAt} settings={query.data} />
      )}
    </>
  );
}

function SettingsForm({ settings }: { settings: StoreSettings }) {
  const client = useQueryClient();
  const save = useServerFn(adminSaveSettings);
  const [f, setF] = useState({
    shippingFlatRate: moneyInput(settings.shippingFlatRate),
    freeShippingMin: moneyInput(settings.freeShippingMin),
    pickupEnabled: settings.pickupEnabled,
    pickupInstructions: settings.pickupInstructions,
    reservationMinutes: String(settings.reservationMinutes),
    maxInstallments: String(settings.maxInstallments),
    productionDays: String(settings.productionDays),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(key: K, value: (typeof f)[K]) =>
    setF((cur) => ({ ...cur, [key]: value }));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    let payload: unknown;
    try {
      payload = {
        shippingFlatRate: parseMoneyInput(f.shippingFlatRate) ?? 0,
        freeShippingMin: parseMoneyInput(f.freeShippingMin),
        pickupEnabled: f.pickupEnabled,
        pickupInstructions: f.pickupInstructions,
        reservationMinutes: parseIntInput(f.reservationMinutes) ?? 60,
        maxInstallments: parseIntInput(f.maxInstallments) ?? 1,
        productionDays: parseIntInput(f.productionDays) ?? 0,
      };
    } catch (err) {
      toast.error(errorMessage(err));
      return;
    }
    const parsed = settingsSchema.safeParse(payload);
    if (!parsed.success) {
      const issues: Record<string, string> = {};
      for (const issue of parsed.error.issues) issues[String(issue.path[0])] ??= issue.message;
      setErrors(issues);
      toast.error("Confira os campos destacados.");
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await save({ data: parsed.data });
      toast.success("Configurações salvas. Valem para os próximos pedidos.");
      void client.invalidateQueries({ queryKey: ["admin", "settings"] });
      void client.invalidateQueries({ queryKey: ["payment-config"] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="admin-stack admin-narrow" onSubmit={onSubmit} noValidate>
      <AdminCard
        title="Frete"
        description="Valor único para entrega. O cálculo é feito no banco a cada cotação."
      >
        <div className="admin-form-grid">
          <Field label="Taxa de entrega (R$)" error={errors["shippingFlatRate"]}>
            <input
              className="admin-input"
              inputMode="decimal"
              value={f.shippingFlatRate}
              maxLength={10}
              onChange={(e) => set("shippingFlatRate", e.target.value)}
            />
          </Field>
          <Field
            label="Frete grátis a partir de (R$)"
            error={errors["freeShippingMin"]}
            hint="Vazio: sem frete grátis automático."
          >
            <input
              className="admin-input"
              inputMode="decimal"
              value={f.freeShippingMin}
              maxLength={10}
              onChange={(e) => set("freeShippingMin", e.target.value)}
            />
          </Field>
        </div>
      </AdminCard>
      <AdminCard title="Retirada na loja">
        <div className="admin-switch-row">
          <Switch
            id="pickup"
            checked={f.pickupEnabled}
            onCheckedChange={(v) => set("pickupEnabled", v)}
          />
          <label htmlFor="pickup">
            Permitir retirada <small className="muted">sem cobrança de frete</small>
          </label>
        </div>
        <Field
          label="Instruções de retirada"
          error={errors["pickupInstructions"]}
          hint={`${f.pickupInstructions.length}/300`}
        >
          <textarea
            className="admin-input"
            rows={2}
            maxLength={300}
            value={f.pickupInstructions}
            onChange={(e) => set("pickupInstructions", e.target.value)}
          />
        </Field>
      </AdminCard>
      <AdminCard title="Pagamento e prazos">
        <div className="admin-form-grid">
          <Field
            label="Reserva do estoque (minutos)"
            error={errors["reservationMinutes"]}
            hint="Tempo para pagar antes de o pedido expirar (15 a 1440)."
          >
            <input
              className="admin-input"
              inputMode="numeric"
              value={f.reservationMinutes}
              maxLength={4}
              onChange={(e) => set("reservationMinutes", e.target.value.replace(/\D/g, ""))}
            />
          </Field>
          <Field label="Parcelas no cartão (máximo)" error={errors["maxInstallments"]}>
            <select
              className="admin-input"
              value={f.maxInstallments}
              onChange={(e) => set("maxInstallments", e.target.value)}
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}x
                </option>
              ))}
            </select>
          </Field>
          <Field label="Prazo de produção (dias úteis)" error={errors["productionDays"]}>
            <input
              className="admin-input"
              inputMode="numeric"
              value={f.productionDays}
              maxLength={2}
              onChange={(e) => set("productionDays", e.target.value.replace(/\D/g, ""))}
            />
          </Field>
        </div>
      </AdminCard>
      <AdminCard
        title="Integrações"
        description="Credenciais ficam nos Secrets do Lovable, nunca no painel."
      >
        <ul className="admin-kv">
          <li>
            Mercado Pago: <code>MERCADOPAGO_ACCESS_TOKEN</code>, <code>MERCADOPAGO_PUBLIC_KEY</code>
            , <code>MERCADOPAGO_WEBHOOK_SECRET</code>
          </li>
          <li>
            Expiração automática: <code>LOVABLE_CRON_SECRET</code> (POST /api/cron/expire-orders)
          </li>
          <li>
            GestECH (opcional): <code>GESTECH_STOCK_URL</code>,{" "}
            <code>GESTECH_PERSONALIZARTE_SYNC_SECRET</code>
          </li>
        </ul>
      </AdminCard>
      <div>
        <Button type="submit" disabled={busy}>
          <Save />
          {busy ? "Salvando…" : "Salvar configurações"}
        </Button>
      </div>
    </form>
  );
}
