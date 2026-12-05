import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AccountSection, profileQuery } from "@/components/account/account-ui";
import { accountSaveProfile } from "@/lib/account.functions";
import { profileSchema, type AccountProfile } from "@/lib/account-schema";
import { formatCpf, formatPhone } from "@/lib/checkout-schema";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/error-message";

export const Route = createFileRoute("/cliente/perfil")({
  head: () => ({
    meta: [
      { title: "Meu perfil | PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: ProfilePage,
});

function ProfilePage() {
  const profile = useQuery(profileQuery);
  if (profile.isPending)
    return (
      <p role="status" className="text-muted-foreground">
        Carregando…
      </p>
    );
  // Sem o cadastro do cliente disponível, a página continua útil: mostra o
  // e-mail da conta e a troca de senha (os dados de entrega vão no checkout).
  if (profile.isError)
    return (
      <div className="account-stack">
        <AccountEmail />
        <PasswordForm />
      </div>
    );
  return (
    <div className="account-stack">
      <ProfileForm key={`${profile.data.name}-${profile.data.phone}`} profile={profile.data} />
      <PasswordForm />
    </div>
  );
}

function AccountEmail() {
  const [email, setEmail] = useState("");
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user.email ?? ""));
  }, []);
  return (
    <AccountSection
      title="Meu perfil"
      description="Nome, telefone e endereço de entrega são informados no checkout de cada pedido."
    >
      <div className="account-form-grid">
        <div className="account-field span-2">
          <Label htmlFor="account-email">E-mail da conta</Label>
          <Input id="account-email" value={email} disabled />
          <small>Seus pedidos feitos com este e-mail aparecem em "Meus pedidos".</small>
        </div>
      </div>
    </AccountSection>
  );
}

function ProfileForm({ profile }: { profile: AccountProfile }) {
  const client = useQueryClient();
  const save = useServerFn(accountSaveProfile);
  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState(formatPhone(profile.phone));
  const [document, setDocument] = useState(formatCpf(profile.document));
  const [marketing, setMarketing] = useState(profile.marketingOptIn);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = profileSchema.safeParse({ name, phone, document, marketingOptIn: marketing });
    if (!parsed.success) {
      const issues: Record<string, string> = {};
      for (const issue of parsed.error.issues) issues[String(issue.path[0])] ??= issue.message;
      setErrors(issues);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await save({ data: { name, phone, document, marketingOptIn: marketing } });
      toast.success("Dados atualizados.");
      void client.invalidateQueries({ queryKey: ["account", "profile"] });
    } catch (err) {
      toast.error(friendlyError(err, "Não foi possível salvar."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AccountSection
      title="Meu perfil"
      description="Usamos estes dados para preencher o checkout e falar com você sobre o pedido."
    >
      <form className="account-form" onSubmit={onSubmit} noValidate>
        <div className="account-form-grid">
          <div className="account-field span-2">
            <Label htmlFor="email">E-mail</Label>
            <Input id="email" value={profile.email} disabled />
            <small>
              {profile.emailConfirmed
                ? "E-mail confirmado. Para trocar, fale com a loja."
                : "Confirme seu e-mail pelo link enviado."}
            </small>
          </div>
          <div className="account-field span-2">
            <Label htmlFor="name">Nome completo</Label>
            <Input
              id="name"
              autoComplete="name"
              value={name}
              maxLength={120}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={!!errors["name"]}
            />
            {errors["name"] && <small className="form-error">{errors["name"]}</small>}
          </div>
          <div className="account-field">
            <Label htmlFor="phone">Telefone / WhatsApp</Label>
            <Input
              id="phone"
              autoComplete="tel"
              inputMode="tel"
              value={phone}
              maxLength={16}
              onChange={(e) => setPhone(formatPhone(e.target.value))}
              aria-invalid={!!errors["phone"]}
            />
            {errors["phone"] && <small className="form-error">{errors["phone"]}</small>}
          </div>
          <div className="account-field">
            <Label htmlFor="document">CPF</Label>
            <Input
              id="document"
              inputMode="numeric"
              value={document}
              maxLength={14}
              onChange={(e) => setDocument(formatCpf(e.target.value))}
              aria-invalid={!!errors["document"]}
            />
            {errors["document"] && <small className="form-error">{errors["document"]}</small>}
          </div>
        </div>
        <label className="account-check">
          <input
            type="checkbox"
            checked={marketing}
            onChange={(e) => setMarketing(e.target.checked)}
          />
          Quero receber novidades e promoções por e-mail
        </label>
        <div>
          <Button type="submit" disabled={busy || !profile.emailConfirmed}>
            <Save />
            {busy ? "Salvando…" : "Salvar dados"}
          </Button>
        </div>
      </form>
    </AccountSection>
  );
}

function PasswordForm() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (password.length < 8) {
      toast.error("A senha precisa de pelo menos 8 caracteres.");
      return;
    }
    if (password !== confirm) {
      toast.error("As senhas não conferem.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) {
      toast.error("Não foi possível trocar a senha. Entre novamente e tente outra vez.");
      return;
    }
    setPassword("");
    setConfirm("");
    toast.success("Senha alterada.");
  }
  return (
    <AccountSection title="Senha" description="Se você entra com Google, não precisa de senha.">
      <form className="account-form" onSubmit={onSubmit}>
        <div className="account-form-grid">
          <div className="account-field">
            <Label htmlFor="new-password">Nova senha</Label>
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div className="account-field">
            <Label htmlFor="confirm-password">Confirme a nova senha</Label>
            <Input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
        </div>
        <div>
          <Button type="submit" variant="outline" disabled={busy || !password}>
            {busy ? "Alterando…" : "Alterar senha"}
          </Button>
        </div>
      </form>
    </AccountSection>
  );
}
