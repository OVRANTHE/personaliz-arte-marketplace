import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
export const Route = createFileRoute("/redefinir-senha")({
  head: () => ({
    meta: [
      { title: "Redefinir senha | PersonalizArte" },
      { name: "description", content: "Recupere o acesso à sua conta PersonalizArte." },
      { property: "og:title", content: "Redefinir senha | PersonalizArte" },
      { property: "og:description", content: "Recuperação segura de acesso à PersonalizArte." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: Reset,
});
function Reset() {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <main className="admin-page store-container">
      <section className="admin-login">
        <h1>Redefinir senha</h1>
        <form
          className="product-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const result = await supabase.auth.updateUser({ password });
              setMessage(
                result.error
                  ? "O link expirou ou a senha não foi aceita. Solicite outro link."
                  : "Senha atualizada.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Nova senha
            <input
              type="password"
              required
              minLength={8}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <Button disabled={busy}>Salvar nova senha</Button>
          <p role="status">{message}</p>
          <Link to="/cliente/minha-conta">Voltar à minha conta</Link>
        </form>
      </section>
    </main>
  );
}
