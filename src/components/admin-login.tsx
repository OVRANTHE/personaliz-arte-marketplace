import { useState } from "react";
import { z } from "zod";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { adminAuth, clearLegacyAdminCookie } from "@/lib/admin-auth-client";

/** Formulário de acesso do CLIENTE (e-mail/senha, Google). O painel usa AdminLogin. */
export function AuthForm({
  onSignedIn,
  redirectPath,
  titles,
  signupNotice,
  showLovable = false,
}: {
  onSignedIn: () => void;
  redirectPath: string;
  titles: { login: string; signup: string; reset: string };
  signupNotice: string;
  showLovable?: boolean;
}) {
  const [mode, setMode] = useState<"login" | "signup" | "reset">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function social(provider: "google" | "lovable") {
    setBusy(true);
    setMessage("");
    try {
      const result = await lovable.auth.signInWithOAuth(provider, {
        redirect_uri: `${window.location.origin}${redirectPath}`,
      });
      if (result.error) throw result.error;
      if (!result.redirected) onSignedIn();
    } catch {
      setMessage("Não foi possível entrar. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="admin-login">
      <h2>{mode === "reset" ? titles.reset : mode === "signup" ? titles.signup : titles.login}</h2>
      <form
        className="product-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setMessage("");
          try {
            const address = z
              .string()
              .trim()
              .email("Informe um e-mail válido.")
              .max(255)
              .parse(email);
            if (mode === "reset") {
              const result = await supabase.auth.resetPasswordForEmail(address, {
                redirectTo: `${window.location.origin}/redefinir-senha`,
              });
              if (result.error) throw result.error;
              setMessage("Confira seu e-mail para redefinir a senha.");
            } else {
              const pass = z
                .string()
                .min(8, "A senha precisa de pelo menos 8 caracteres.")
                .max(128)
                .parse(password);
              const result =
                mode === "signup"
                  ? await supabase.auth.signUp({
                      email: address,
                      password: pass,
                      options: { emailRedirectTo: `${window.location.origin}${redirectPath}` },
                    })
                  : await supabase.auth.signInWithPassword({ email: address, password: pass });
              if (result.error) throw result.error;
              if (result.data.session) onSignedIn();
              else setMessage(signupNotice);
            }
          } catch (err) {
            setMessage(err instanceof Error ? err.message : "Não foi possível entrar.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          E-mail
          <input
            type="email"
            autoComplete="email"
            required
            maxLength={255}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        {mode !== "reset" && (
          <label>
            Senha
            <input
              type="password"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              minLength={8}
              maxLength={128}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        )}
        {message && <p role="status">{message}</p>}
        <Button type="submit" disabled={busy}>
          {busy
            ? "Aguarde…"
            : mode === "reset"
              ? "Enviar recuperação"
              : mode === "signup"
                ? "Criar conta"
                : "Entrar"}
        </Button>
      </form>
      {mode === "login" && (
        <div className="social-login">
          <Button
            className="google-login"
            variant="outline"
            disabled={busy}
            onClick={() => void social("google")}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
              />
            </svg>
            Continuar com Google
          </Button>
          {showLovable && (
            <Button variant="outline" disabled={busy} onClick={() => void social("lovable")}>
              <LovableMark />
              Continuar com Lovable
            </Button>
          )}
        </div>
      )}
      <div className="audio-actions">
        <Button
          variant="ghost"
          onClick={() => {
            setMode(mode === "login" ? "signup" : "login");
            setMessage("");
          }}
        >
          {mode === "login" ? "Criar conta" : "Voltar para entrar"}
        </Button>
        {mode === "login" && (
          <Button
            variant="ghost"
            onClick={() => {
              setMode("reset");
              setMessage("");
            }}
          >
            Esqueci a senha
          </Button>
        )}
      </div>
    </section>
  );
}

/** Login do painel: Supabase Auth com sessão separada da área do cliente; a role "admin" é conferida no banco. */
export function AdminLogin({ onSignedIn }: { onSignedIn: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <section className="admin-login">
      <h2>Acesso à administração</h2>
      <form
        className="product-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setMessage("");
          try {
            const address = z
              .string()
              .trim()
              .email("Informe um e-mail válido.")
              .parse(email);
            const pass = z.string().min(8, "A senha precisa de pelo menos 8 caracteres.").parse(password);
            clearLegacyAdminCookie();
            // Sessão própria do painel: não interfere no login da área do cliente.
            const result = await adminAuth().auth.signInWithPassword({
              email: address,
              password: pass,
            });
            if (result.error || !result.data.session) {
              throw new Error(
                result.error?.message === "Email not confirmed"
                  ? "Confirme o e-mail desta conta antes de entrar."
                  : "E-mail ou senha incorretos.",
              );
            }
            onSignedIn();
          } catch (err) {
            setMessage(err instanceof Error ? err.message : "Não foi possível entrar.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          E-mail
          <input
            type="email"
            autoComplete="username"
            required
            maxLength={255}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Senha
          <input
            type="password"
            autoComplete="current-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {message && <p role="status">{message}</p>}
        <Button type="submit" disabled={busy}>
          {busy ? "Entrando…" : "Entrar"}
        </Button>
      </form>
    </section>
  );
}
