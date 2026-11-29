import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, TicketPercent, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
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
  ConfirmDialog,
  EmptyState,
  ErrorBlock,
  Field,
  LoadingBlock,
  errorMessage,
} from "@/components/admin/admin-ui";
import {
  adminDeleteCoupon,
  adminListCoupons,
  adminSaveCoupon,
  adminSetCouponActive,
} from "@/lib/admin.functions";
import {
  couponSchema,
  couponTypeLabel,
  moneyInput,
  parseIntInput,
  parseMoneyInput,
  type AdminCoupon,
} from "@/lib/admin-schema";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/order-status";

export const Route = createFileRoute("/admin/cupons")({
  head: () => ({
    meta: [
      { title: "Cupons | Painel PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: CouponsPage,
});

const KEY = ["admin", "coupons"] as const;

function couponState(c: AdminCoupon) {
  const now = Date.now();
  if (!c.active) return { tone: "muted", text: "Inativo" };
  if (c.endsAt && new Date(c.endsAt).getTime() <= now) return { tone: "muted", text: "Expirado" };
  if (c.startsAt && new Date(c.startsAt).getTime() > now) return { tone: "info", text: "Agendado" };
  if (c.usageLimit !== null && c.usageCount >= c.usageLimit)
    return { tone: "warning", text: "Esgotado" };
  return { tone: "success", text: "Ativo" };
}

const describe = (c: AdminCoupon) =>
  c.type === "percent"
    ? `${c.value}%${c.maxDiscount ? ` (até ${money(c.maxDiscount)})` : ""}`
    : c.type === "fixed"
      ? money(c.value)
      : "Frete grátis";

function CouponsPage() {
  const client = useQueryClient();
  const fetchCoupons = useServerFn(adminListCoupons);
  const setActive = useServerFn(adminSetCouponActive);
  const remove = useServerFn(adminDeleteCoupon);
  const query = useQuery({ queryKey: KEY, queryFn: () => fetchCoupons() });
  const [editing, setEditing] = useState<AdminCoupon | "new" | null>(null);
  const [toDelete, setToDelete] = useState<AdminCoupon | null>(null);

  const toggle = useMutation({
    mutationFn: (input: { id: number; value: boolean }) => setActive({ data: input }),
    onSuccess: (_r, input) => {
      toast.success(input.value ? "Cupom ativado." : "Cupom desativado.");
      void client.invalidateQueries({ queryKey: KEY });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const del = useMutation({
    mutationFn: (id: number) => remove({ data: { id } }),
    onSuccess: () => {
      toast.success("Cupom excluído.");
      setToDelete(null);
      void client.invalidateQueries({ queryKey: KEY });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  return (
    <>
      <AdminPageHeader
        title="Cupons"
        description="Descontos aplicados no checkout. O valor é sempre recalculado no servidor."
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus />
            Novo cupom
          </Button>
        }
      />
      <AdminCard>
        {query.isPending ? (
          <LoadingBlock />
        ) : query.error ? (
          <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
        ) : query.data.length === 0 ? (
          <EmptyState icon={TicketPercent} title="Nenhum cupom cadastrado.">
            <Button onClick={() => setEditing("new")}>
              <Plus />
              Criar cupom
            </Button>
          </EmptyState>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Desconto</th>
                  <th>Regras</th>
                  <th>Validade</th>
                  <th className="num">Usos</th>
                  <th>Situação</th>
                  <th>Ativo</th>
                  <th className="actions">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {query.data.map((c) => {
                  const state = couponState(c);
                  return (
                    <tr key={c.id}>
                      <td>
                        <strong className="admin-code">{c.code}</strong>
                        {c.description && <small className="admin-sub">{c.description}</small>}
                      </td>
                      <td>
                        {describe(c)}
                        <small className="admin-sub">{couponTypeLabel[c.type]}</small>
                      </td>
                      <td className="admin-sub-cell">
                        {c.minSubtotal > 0 ? `Mínimo ${money(c.minSubtotal)}` : "Sem mínimo"}
                        {c.perCustomerLimit ? ` · ${c.perCustomerLimit}x por cliente` : ""}
                      </td>
                      <td className="admin-sub-cell">
                        {c.startsAt ? formatDateTime(c.startsAt) : "Imediato"} →{" "}
                        {c.endsAt ? formatDateTime(c.endsAt) : "sem fim"}
                      </td>
                      <td className="num">
                        {c.usageCount}
                        {c.usageLimit ? ` / ${c.usageLimit}` : ""}
                      </td>
                      <td>
                        <span className={`status-badge tone-${state.tone}`}>{state.text}</span>
                      </td>
                      <td>
                        <Switch
                          checked={c.active}
                          aria-label={c.active ? `Desativar ${c.code}` : `Ativar ${c.code}`}
                          onCheckedChange={(value) => toggle.mutate({ id: c.id, value })}
                        />
                      </td>
                      <td className="actions">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Editar ${c.code}`}
                          onClick={() => setEditing(c)}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Excluir ${c.code}`}
                          onClick={() => setToDelete(c)}
                        >
                          <Trash2 />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </AdminCard>

      {editing !== null && (
        <CouponDialog
          key={editing === "new" ? "new" : editing.id}
          coupon={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void client.invalidateQueries({ queryKey: KEY });
          }}
        />
      )}
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => {
          if (!open) setToDelete(null);
        }}
        title="Excluir cupom?"
        destructive
        confirmLabel="Excluir"
        busy={del.isPending}
        onConfirm={() => {
          if (toDelete) del.mutate(toDelete.id);
        }}
        description={
          <p>
            O cupom <strong>{toDelete?.code}</strong> será excluído. Cupons já usados não podem ser
            excluídos; desative-os.
          </p>
        }
      />
    </>
  );
}

/** datetime-local (horário do navegador) ↔ ISO com fuso. */
const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (value: string) => (value ? new Date(value).toISOString() : null);

function CouponDialog({
  coupon,
  onClose,
  onSaved,
}: {
  coupon: AdminCoupon | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const save = useServerFn(adminSaveCoupon);
  const [f, setF] = useState({
    code: coupon?.code ?? "",
    description: coupon?.description ?? "",
    type: coupon?.type ?? "percent",
    value: coupon
      ? coupon.type === "percent"
        ? String(coupon.value)
        : moneyInput(coupon.value)
      : "",
    minSubtotal: moneyInput(coupon?.minSubtotal ?? 0),
    maxDiscount: moneyInput(coupon?.maxDiscount),
    usageLimit: coupon?.usageLimit?.toString() ?? "",
    perCustomerLimit: coupon?.perCustomerLimit?.toString() ?? "",
    startsAt: toLocalInput(coupon?.startsAt ?? null),
    endsAt: toLocalInput(coupon?.endsAt ?? null),
    active: coupon?.active ?? true,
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
        ...(coupon ? { id: coupon.id } : {}),
        code: f.code,
        description: f.description,
        type: f.type,
        value: f.type === "free_shipping" ? 0 : (parseMoneyInput(f.value) ?? 0),
        minSubtotal: parseMoneyInput(f.minSubtotal) ?? 0,
        maxDiscount: f.type === "percent" ? parseMoneyInput(f.maxDiscount) : null,
        usageLimit: parseIntInput(f.usageLimit),
        perCustomerLimit: parseIntInput(f.perCustomerLimit),
        startsAt: fromLocalInput(f.startsAt),
        endsAt: fromLocalInput(f.endsAt),
        active: f.active,
      };
    } catch (err) {
      toast.error(errorMessage(err));
      return;
    }
    const parsed = couponSchema.safeParse(payload);
    if (!parsed.success) {
      const issues: Record<string, string> = {};
      for (const issue of parsed.error.issues) issues[String(issue.path[0])] ??= issue.message;
      setErrors(issues);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await save({ data: parsed.data });
      toast.success(coupon ? "Cupom atualizado." : "Cupom criado.");
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="admin-dialog">
        <DialogHeader>
          <DialogTitle>{coupon ? `Editar ${coupon.code}` : "Novo cupom"}</DialogTitle>
          <DialogDescription>
            {coupon
              ? `Usado ${coupon.usageCount} vez(es).`
              : "O cliente digita o código no checkout."}
          </DialogDescription>
        </DialogHeader>
        <form className="admin-stack" onSubmit={onSubmit} noValidate>
          <div className="admin-form-grid">
            <Field label="Código *" error={errors["code"]}>
              <input
                className="admin-input admin-code"
                value={f.code}
                maxLength={30}
                autoFocus
                onChange={(e) => set("code", e.target.value.toUpperCase().replace(/\s/g, ""))}
              />
            </Field>
            <Field label="Tipo">
              <select
                className="admin-input"
                value={f.type}
                onChange={(e) => set("type", e.target.value as typeof f.type)}
              >
                {Object.entries(couponTypeLabel).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            {f.type !== "free_shipping" && (
              <Field
                label={f.type === "percent" ? "Percentual (%) *" : "Valor do desconto (R$) *"}
                error={errors["value"]}
              >
                <input
                  className="admin-input"
                  inputMode="decimal"
                  value={f.value}
                  maxLength={12}
                  onChange={(e) => set("value", e.target.value)}
                />
              </Field>
            )}
            {f.type === "percent" && (
              <Field label="Desconto máximo (R$)" error={errors["maxDiscount"]} hint="Opcional.">
                <input
                  className="admin-input"
                  inputMode="decimal"
                  value={f.maxDiscount}
                  maxLength={12}
                  onChange={(e) => set("maxDiscount", e.target.value)}
                />
              </Field>
            )}
            <Field label="Compra mínima (R$)" error={errors["minSubtotal"]}>
              <input
                className="admin-input"
                inputMode="decimal"
                value={f.minSubtotal}
                maxLength={12}
                onChange={(e) => set("minSubtotal", e.target.value)}
              />
            </Field>
            <Field
              label="Limite total de usos"
              error={errors["usageLimit"]}
              hint="Vazio: ilimitado."
            >
              <input
                className="admin-input"
                inputMode="numeric"
                value={f.usageLimit}
                maxLength={7}
                onChange={(e) => set("usageLimit", e.target.value.replace(/\D/g, ""))}
              />
            </Field>
            <Field
              label="Usos por cliente"
              error={errors["perCustomerLimit"]}
              hint="Vazio: ilimitado."
            >
              <input
                className="admin-input"
                inputMode="numeric"
                value={f.perCustomerLimit}
                maxLength={4}
                onChange={(e) => set("perCustomerLimit", e.target.value.replace(/\D/g, ""))}
              />
            </Field>
            <Field label="Início" error={errors["startsAt"]}>
              <input
                type="datetime-local"
                className="admin-input"
                value={f.startsAt}
                onChange={(e) => set("startsAt", e.target.value)}
              />
            </Field>
            <Field label="Fim" error={errors["endsAt"]}>
              <input
                type="datetime-local"
                className="admin-input"
                value={f.endsAt}
                onChange={(e) => set("endsAt", e.target.value)}
              />
            </Field>
            <Field label="Descrição" error={errors["description"]} className="span-2">
              <input
                className="admin-input"
                value={f.description}
                maxLength={200}
                placeholder="Ex.: 10% na primeira compra"
                onChange={(e) => set("description", e.target.value)}
              />
            </Field>
          </div>
          <div className="admin-switch-row">
            <Switch
              id="coupon-active"
              checked={f.active}
              onCheckedChange={(v) => set("active", v)}
            />
            <label htmlFor="coupon-active">Cupom ativo</label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Salvando…" : "Salvar cupom"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
