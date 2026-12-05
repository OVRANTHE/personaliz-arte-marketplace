import { useEffect, useRef, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AccountSection, profileQuery } from "@/components/account/account-ui";
import { accountDeleteAddress, accountSaveAddress } from "@/lib/account.functions";
import { MAX_ADDRESSES, savedAddressSchema } from "@/lib/account-schema";
import { formatZipcode, onlyDigits, UFS } from "@/lib/checkout-schema";
import type { CustomerAddress } from "@/lib/account-schema";
import { friendlyError } from "@/lib/error-message";

export const Route = createFileRoute("/cliente/enderecos")({
  head: () => ({
    meta: [
      { title: "Endereços | PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AddressesPage,
});

function AddressesPage() {
  const client = useQueryClient();
  const profile = useQuery(profileQuery);
  const remove = useServerFn(accountDeleteAddress);
  const save = useServerFn(accountSaveAddress);
  const [editing, setEditing] = useState<CustomerAddress | "new" | null>(null);
  const refresh = () => void client.invalidateQueries({ queryKey: ["account", "profile"] });

  if (profile.isPending)
    return (
      <p role="status" className="text-muted-foreground">
        Carregando…
      </p>
    );
  if (profile.isError)
    return (
      <p className="form-error" role="alert">
        Não foi possível carregar seus endereços.
      </p>
    );
  const addresses = profile.data.addresses;

  async function onDelete(address: CustomerAddress) {
    if (!confirm(`Excluir o endereço ${address.label || address.street}?`)) return;
    try {
      await remove({ data: { id: address.id } });
      toast.success("Endereço excluído.");
      refresh();
    } catch (err) {
      toast.error(friendlyError(err, "Não foi possível excluir."));
    }
  }
  async function makeDefault(address: CustomerAddress) {
    try {
      await save({ data: { ...address, complement: address.complement, isDefault: true } });
      toast.success("Endereço padrão atualizado.");
      refresh();
    } catch (err) {
      toast.error(friendlyError(err, "Não foi possível atualizar."));
    }
  }

  return (
    <AccountSection
      title="Endereços"
      description="O endereço padrão é preenchido automaticamente no checkout."
      actions={
        editing === null && addresses.length < MAX_ADDRESSES && profile.data.emailConfirmed ? (
          <Button onClick={() => setEditing("new")}>
            <Plus />
            Novo endereço
          </Button>
        ) : undefined
      }
    >
      {!profile.data.emailConfirmed && (
        <p className="account-alert">Confirme seu e-mail para salvar endereços.</p>
      )}
      {editing !== null && (
        <AddressForm
          key={editing === "new" ? "new" : editing.id}
          address={editing === "new" ? null : editing}
          first={addresses.length === 0}
          onDone={() => {
            setEditing(null);
            refresh();
          }}
          onCancel={() => setEditing(null)}
        />
      )}
      {addresses.length === 0 && editing === null ? (
        <div className="empty-results">
          <MapPin className="mx-auto text-muted-foreground" />
          <h3 className="font-semibold mt-4">Nenhum endereço salvo</h3>
        </div>
      ) : (
        <ul className="account-addresses">
          {addresses.map((a) => (
            <li key={a.id} className={a.isDefault ? "is-default" : ""}>
              <div>
                <strong>
                  {a.label || "Endereço"}{" "}
                  {a.isDefault && <span className="status-badge tone-info">Padrão</span>}
                </strong>
                <span>{a.recipient}</span>
                <span>
                  {a.street}, {a.number}
                  {a.complement ? ` – ${a.complement}` : ""}
                </span>
                <span>
                  {a.neighborhood} · {a.city}/{a.state} · CEP {formatZipcode(a.zipcode)}
                </span>
              </div>
              <div className="account-address-actions">
                {!a.isDefault && (
                  <Button variant="ghost" size="sm" onClick={() => void makeDefault(a)}>
                    <Star />
                    Tornar padrão
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Editar endereço"
                  onClick={() => setEditing(a)}
                >
                  <Pencil />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Excluir endereço"
                  onClick={() => void onDelete(a)}
                >
                  <Trash2 />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </AccountSection>
  );
}

const fields = [
  "label",
  "recipient",
  "zipcode",
  "street",
  "number",
  "complement",
  "neighborhood",
  "city",
  "state",
] as const;
type FormState = Record<(typeof fields)[number], string> & { isDefault: boolean };

function AddressForm({
  address,
  first,
  onDone,
  onCancel,
}: {
  address: CustomerAddress | null;
  first: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const save = useServerFn(accountSaveAddress);
  const [f, setF] = useState<FormState>({
    label: address?.label ?? (first ? "Casa" : ""),
    recipient: address?.recipient ?? "",
    zipcode: formatZipcode(address?.zipcode ?? ""),
    street: address?.street ?? "",
    number: address?.number ?? "",
    complement: address?.complement ?? "",
    neighborhood: address?.neighborhood ?? "",
    city: address?.city ?? "",
    state: address?.state ?? "",
    isDefault: address?.isDefault ?? first,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const lastCep = useRef(onlyDigits(address?.zipcode ?? ""));
  const set = (key: keyof FormState, value: string | boolean) =>
    setF((cur) => ({ ...cur, [key]: value }));

  // Completa o endereço pelo CEP (ViaCEP), como no checkout.
  useEffect(() => {
    const cep = onlyDigits(f.zipcode);
    if (cep.length !== 8 || cep === lastCep.current) return;
    lastCep.current = cep;
    const controller = new AbortController();
    fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: controller.signal })
      .then(
        (r) =>
          r.json() as Promise<{
            erro?: boolean;
            logradouro?: string;
            bairro?: string;
            localidade?: string;
            uf?: string;
          }>,
      )
      .then((data) => {
        if (data.erro) return;
        setF((cur) => ({
          ...cur,
          street: data.logradouro || cur.street,
          neighborhood: data.bairro || cur.neighborhood,
          city: data.localidade || cur.city,
          state: data.uf || cur.state,
        }));
      })
      .catch(() => {});
    return () => controller.abort();
  }, [f.zipcode]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const input = { ...(address ? { id: address.id } : {}), ...f };
    const parsed = savedAddressSchema.safeParse(input);
    if (!parsed.success) {
      const issues: Record<string, string> = {};
      for (const issue of parsed.error.issues) issues[String(issue.path[0])] ??= issue.message;
      setErrors(issues);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await save({ data: input });
      toast.success(address ? "Endereço atualizado." : "Endereço salvo.");
      onDone();
    } catch (err) {
      toast.error(friendlyError(err, "Não foi possível salvar."));
    } finally {
      setBusy(false);
    }
  }

  const field = (
    key: (typeof fields)[number],
    label: string,
    props: Record<string, unknown> = {},
    className = "",
  ) => (
    <div className={`account-field ${className}`}>
      <Label htmlFor={`addr-${key}`}>{label}</Label>
      <Input
        id={`addr-${key}`}
        value={f[key]}
        onChange={(e) =>
          set(key, key === "zipcode" ? formatZipcode(e.target.value) : e.target.value)
        }
        aria-invalid={!!errors[key]}
        {...props}
      />
      {errors[key] && <small className="form-error">{errors[key]}</small>}
    </div>
  );

  return (
    <form className="account-form account-panel" onSubmit={onSubmit} noValidate>
      <h3>{address ? "Editar endereço" : "Novo endereço"}</h3>
      <div className="account-form-grid">
        {field("label", "Apelido (ex.: Casa, Trabalho)", { maxLength: 40 })}
        {field("recipient", "Quem recebe", { maxLength: 120, autoComplete: "name" })}
        {field("zipcode", "CEP", {
          maxLength: 9,
          inputMode: "numeric",
          autoComplete: "postal-code",
        })}
        {field("street", "Rua", { maxLength: 160, autoComplete: "address-line1" })}
        {field("number", "Número", { maxLength: 20 })}
        {field("complement", "Complemento", { maxLength: 80, autoComplete: "address-line2" })}
        {field("neighborhood", "Bairro", { maxLength: 80 })}
        {field("city", "Cidade", { maxLength: 80, autoComplete: "address-level2" })}
        <div className="account-field">
          <Label htmlFor="addr-state">UF</Label>
          <select
            id="addr-state"
            className="account-select"
            value={f.state}
            onChange={(e) => set("state", e.target.value)}
            aria-invalid={!!errors["state"]}
          >
            <option value="">UF</option>
            {UFS.map((uf) => (
              <option key={uf} value={uf}>
                {uf}
              </option>
            ))}
          </select>
          {errors["state"] && <small className="form-error">{errors["state"]}</small>}
        </div>
      </div>
      <label className="account-check">
        <input
          type="checkbox"
          checked={f.isDefault}
          onChange={(e) => set("isDefault", e.target.checked)}
        />
        Usar como endereço padrão
      </label>
      <div className="account-address-actions">
        <Button type="submit" disabled={busy}>
          {busy ? "Salvando…" : "Salvar endereço"}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
