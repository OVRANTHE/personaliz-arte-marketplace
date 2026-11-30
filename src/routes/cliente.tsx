import { useEffect, useState } from "react";
import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Home, LogOut, MapPin, Package, ShieldCheck, UserRound } from "lucide-react";
import { adminSession } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { StoreShell } from "@/components/store/store-shell";
import { AuthForm } from "@/components/admin-login";
import { supabase } from "@/integrations/supabase/client";

// Área do cliente (/cliente/*): login de cliente e menu próprio; as páginas
// filhas só carregam com login. O painel tem login exclusivo em /admin/login.

export const Route = createFileRoute("/cliente")({
  head: () => ({
    meta: [
      { title: "Minha conta | PersonalizArte" },
      { name: "description", content: "Acompanhe seus pedidos personalizados da PersonalizArte." },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: CustomerLayout,
});

const menu = [
  { to: "/cliente/minha-conta", label: "Minha conta", icon: Home },
  { to: "/cliente/pedidos", label: "Meus pedidos", icon: Package },
  { to: "/cliente/perfil", label: "Meu perfil", icon: UserRound },
  { to: "/cliente/enderecos", label: "Endereços", icon: MapPin },
] as const;

function CustomerLayout() {
  const queryClient = useQueryClient();
  const fetchAdminSession = useServerFn(adminSession);
  const [session, setSession] = useState<{ email: string } | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ? { email: data.session.user.email ?? "" } : null);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, current) => {
      setSession(current ? { email: current.user.email ?? "" } : null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Atalho para o painel só para quem já é administrador (conferido no banco).
  const admin = useQuery({
    queryKey: ["account", "is-admin", session?.email ?? ""],
    queryFn: () => fetchAdminSession(),
    enabled: !!session,
    retry: false,
    staleTime: 5 * 60_000,
  });

  async function signOut() {
    await supabase.auth.signOut();
    queryClient.removeQueries({ queryKey: ["account"] });
  }

  return (
    <StoreShell>
      <div className="store-container content-heading">
        <span className="eyebrow">Área do cliente</span>
        <h1>Minha conta</h1>
        {session && <p>Conectado como {session.email}</p>}
      </div>
      <section className="store-container account-page">
        {!ready ? (
          <p role="status" className="text-muted-foreground">
            Carregando…
          </p>
        ) : !session ? (
          <div className="account-grid">
            <div className="account-login">
              <AuthForm
                onSignedIn={() => void queryClient.invalidateQueries()}
                redirectPath="/cliente/minha-conta"
                titles={{ login: "Entrar", signup: "Criar conta", reset: "Recuperar senha" }}
                signupNotice="Enviamos um link de confirmação para o seu e-mail. Ao confirmar, seus pedidos feitos com este e-mail aparecem aqui."
              />
              <p className="account-staff-link">
                É da equipe da loja?{" "}
                <Link to="/admin/login" className="section-link">
                  <ShieldCheck size={13} />
                  Acesso administrativo
                </Link>
              </p>
            </div>
            <div className="account-aside">
              <h2>Na sua conta você</h2>
              <ul>
                <li>
                  Acompanha cada pedido em tempo real: pago, produção, separação, envio e entrega.
                </li>
                <li>Consulta pagamentos, comprovantes e o código de rastreio.</li>
                <li>Guarda seus dados e endereços para comprar mais rápido.</li>
              </ul>
              <p className="checkout-hint">
                Pedidos feitos sem login aparecem aqui quando você entra com o mesmo e-mail.
              </p>
            </div>
          </div>
        ) : (
          <div className="account-layout">
            <nav className="account-nav" aria-label="Minha conta">
              {menu.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="account-nav-link"
                  activeProps={{ className: "account-nav-link is-active", "aria-current": "page" }}
                >
                  <item.icon aria-hidden="true" />
                  {item.label}
                </Link>
              ))}
              {admin.data?.allowed && (
                <Link to="/admin/dashboard" className="account-nav-link account-admin-link">
                  <ShieldCheck aria-hidden="true" />
                  Painel administrativo
                </Link>
              )}
              <Button
                variant="ghost"
                className="account-nav-link account-signout"
                onClick={() => void signOut()}
              >
                <LogOut aria-hidden="true" />
                Sair
              </Button>
            </nav>
            <div className="account-content">
              <Outlet />
            </div>
          </div>
        )}
      </section>
    </StoreShell>
  );
}
