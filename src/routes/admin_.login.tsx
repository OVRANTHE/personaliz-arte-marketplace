import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, LogOut, ShieldAlert } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { AdminLogin } from "@/components/admin-login";
import { LoadingBlock } from "@/components/admin/admin-ui";
import { supabase } from "@/integrations/supabase/client";
import { adminSession } from "@/lib/admin.functions";

// Login exclusivo do painel. Fica fora do layout /admin (sufixo "_"), que
// redireciona para cá quem não está autenticado. Depois de entrar, a permissão
// "admin" é conferida no banco antes de abrir o painel.

const searchSchema = z.object({
  // Só caminhos internos do painel, para não virar redirecionamento aberto.
  redirect: z
    .string()
    .regex(/^\/admin\/[a-z0-9/_$-]*$/i)
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/admin_/login")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Acesso administrativo | PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AdminLoginPage,
});

function AdminLoginPage() {
  const { redirect } = Route.useSearch();
  const navigate = useNavigate();
  const fetchSession = useServerFn(adminSession);
  const [state, setState] = useState<"checking" | "form" | "denied">("checking");
  const [email, setEmail] = useState("");

  async function enter() {
    setState("checking");
    try {
      const result = await fetchSession();
      if (result.allowed) {
        void navigate({ href: redirect ?? "/admin/dashboard", replace: true });
        return;
      }
      setEmail(result.email);
      setState("denied");
    } catch {
      setState("form");
    }
  }

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void enter();
      else setState("form");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="admin-gate">
      <Link to="/" className="section-link">
        <ArrowLeft />
        Voltar à loja
      </Link>
      {state === "checking" ? (
        <LoadingBlock label="Conferindo acesso…" />
      ) : state === "denied" ? (
        <section className="access-message">
          <ShieldAlert aria-hidden="true" />
          <h1>Acesso administrativo não liberado</h1>
          <p>
            A conta {email ? <strong>{email}</strong> : "conectada"} não tem permissão de
            administrador.
          </p>
          <div className="admin-page-actions">
            <Button variant="outline" asChild>
              <Link to="/cliente/minha-conta">Ir para minha conta</Link>
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                await supabase.auth.signOut();
                setState("form");
              }}
            >
              <LogOut />
              Entrar com outra conta
            </Button>
          </div>
        </section>
      ) : (
        <>
          <AdminLogin onSignedIn={() => void enter()} />
          <p className="admin-gate-note">
            É cliente?{" "}
            <Link to="/cliente/minha-conta" className="admin-link">
              Acesse a área do cliente
            </Link>
          </p>
        </>
      )}
    </main>
  );
}
