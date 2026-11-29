import { useEffect, useState } from "react";
import { createFileRoute, Link, Navigate, Outlet, useLocation } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BarChart3,
  Boxes,
  ExternalLink,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Package,
  Receipt,
  Settings,
  ShieldAlert,
  TicketPercent,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorBlock, LoadingBlock } from "@/components/admin/admin-ui";
import { supabase } from "@/integrations/supabase/client";
import { adminSession } from "@/lib/admin.functions";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Painel administrativo | PersonalizArte" },
      { name: "description", content: "Área restrita de gestão da loja PersonalizArte." },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AdminLayout,
});

const nav = [
  { to: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/admin/pedidos", label: "Pedidos", icon: Receipt },
  { to: "/admin/produtos", label: "Produtos", icon: Package },
  { to: "/admin/categorias", label: "Categorias", icon: FolderTree },
  { to: "/admin/estoque", label: "Estoque", icon: Boxes },
  { to: "/admin/clientes", label: "Clientes", icon: Users },
  { to: "/admin/cupons", label: "Cupons", icon: TicketPercent },
  { to: "/admin/relatorios", label: "Relatórios", icon: BarChart3 },
  { to: "/admin/configuracoes", label: "Configurações", icon: Settings },
] as const;

function AdminLayout() {
  const client = useQueryClient();
  const location = useLocation();
  const fetchSession = useServerFn(adminSession);
  const [auth, setAuth] = useState<"loading" | "signed-out" | "signed-in">("loading");

  useEffect(() => {
    void supabase.auth
      .getSession()
      .then(({ data }) => setAuth(data.session ? "signed-in" : "signed-out"));
    const { data } = supabase.auth.onAuthStateChange((_event, session) =>
      setAuth(session ? "signed-in" : "signed-out"),
    );
    return () => data.subscription.unsubscribe();
  }, []);

  const session = useQuery({
    queryKey: ["admin", "session"],
    queryFn: () => fetchSession(),
    enabled: auth === "signed-in",
    retry: false,
    staleTime: 5 * 60_000,
  });

  async function signOut() {
    await supabase.auth.signOut();
    client.removeQueries({ queryKey: ["admin"] });
    setAuth("signed-out");
  }

  if (auth === "loading" || (auth === "signed-in" && session.isPending)) {
    return (
      <main className="admin-gate">
        <LoadingBlock
          label={auth === "loading" ? "Carregando acesso…" : "Conferindo permissões…"}
        />
      </main>
    );
  }

  if (auth === "signed-out") {
    // Login exclusivo do painel: /admin/login (volta para a página pedida).
    return <Navigate to="/admin/login" search={{ redirect: location.pathname }} replace />;
  }

  if (session.error) {
    return (
      <main className="admin-gate">
        <ErrorBlock error={session.error} onRetry={() => void session.refetch()} />
      </main>
    );
  }

  if (!session.data?.allowed) {
    return (
      <main className="admin-gate">
        <section className="access-message">
          <ShieldAlert aria-hidden="true" />
          <h1>Acesso administrativo não liberado</h1>
          <p>
            A conta {session.data?.email ? <strong>{session.data.email}</strong> : "conectada"} não
            tem permissão de administrador.
          </p>
          <div className="admin-page-actions">
            <Button variant="outline" asChild>
              <Link to="/">Voltar à loja</Link>
            </Button>
            <Button variant="outline" onClick={() => void signOut()}>
              <LogOut />
              Sair
            </Button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <strong>PersonalizArte</strong>
          <span>Painel administrativo</span>
        </div>
        <nav aria-label="Painel administrativo">
          {nav.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="admin-nav-link"
              activeProps={{ className: "admin-nav-link is-active", "aria-current": "page" }}
            >
              <item.icon aria-hidden="true" />
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="admin-sidebar-foot">
          <a href="/" target="_blank" rel="noreferrer" className="admin-nav-link">
            <ExternalLink aria-hidden="true" />
            Ver loja
          </a>
          <span className="admin-user" title={session.data.email}>
            {session.data.email}
          </span>
          <Button variant="outline" size="sm" onClick={() => void signOut()}>
            <LogOut />
            Sair
          </Button>
        </div>
      </aside>
      <main className="admin-main">
        <Outlet />
      </main>
    </div>
  );
}
