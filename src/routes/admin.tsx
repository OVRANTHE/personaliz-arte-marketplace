import { useEffect, useRef } from "react";
import { createFileRoute, Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Boxes,
  ExternalLink,
  FolderTree,
  Headphones,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Package,
  Receipt,
  Settings,
  Target,
  TicketPercent,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingBlock } from "@/components/admin/admin-ui";
import { adminSession } from "@/lib/admin.functions";
import { adminAuth, clearLegacyAdminCookie } from "@/lib/admin-auth-client";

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
  { to: "/admin/bi", label: "BI · Health Score", icon: HeartPulse },
  { to: "/admin/kpis", label: "Governança de KPIs", icon: Target },
  { to: "/admin/pedidos", label: "Pedidos", icon: Receipt },
  { to: "/admin/produtos", label: "Produtos", icon: Package },
  { to: "/admin/categorias", label: "Categorias", icon: FolderTree },
  { to: "/admin/estoque", label: "Estoque", icon: Boxes },
  { to: "/admin/clientes", label: "Clientes", icon: Users },
  { to: "/admin/cupons", label: "Cupons", icon: TicketPercent },
  { to: "/admin/atendimentos", label: "Atendimentos", icon: Headphones },
  { to: "/admin/relatorios", label: "Relatórios", icon: BarChart3 },
  { to: "/admin/configuracoes", label: "Configurações", icon: Settings },
] as const;

function AdminLayout() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const fetchSession = useServerFn(adminSession);

  const session = useQuery({
    queryKey: ["admin", "session"],
    queryFn: () => fetchSession(),
    retry: false,
    staleTime: 5 * 60_000,
  });

  // Sem permissão: vai para o login UMA única vez. O <Navigate> anterior
  // disparava a navegação a cada nova renderização enquanto ela ainda estava
  // em andamento, criando um laço infinito que congelava a aba do navegador.
  const denied = !session.isPending && (!!session.error || !session.data?.allowed);
  const redirected = useRef(false);
  useEffect(() => {
    if (!denied || redirected.current) return;
    redirected.current = true;
    // Login exclusivo do painel: /admin/login (volta para a página pedida).
    void navigate({
      to: "/admin/login",
      search: { redirect: window.location.pathname },
      replace: true,
    });
  }, [denied, navigate]);

  async function signOut() {
    clearLegacyAdminCookie();
    await adminAuth().auth.signOut().catch(() => undefined);
    client.removeQueries({ queryKey: ["admin"] });
    window.location.assign("/admin/login");
  }

  if (session.isPending) {
    return (
      <main className="admin-gate">
        <LoadingBlock label="Conferindo permissões…" />
      </main>
    );
  }

  if (denied || !session.data) {
    return (
      <main className="admin-gate">
        <LoadingBlock label="Abrindo o login do painel…" />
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
