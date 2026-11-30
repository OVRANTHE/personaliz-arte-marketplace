import { createFileRoute, redirect } from "@tanstack/react-router";

// Endereços antigos /conta/... (links enviados antes da mudança) → /cliente/...
export const Route = createFileRoute("/conta/$")({
  beforeLoad: ({ params }) => {
    const rest = (params._splat ?? "").replace(/^\/+/, "");
    const safe = /^[a-z0-9/-]*$/i.test(rest) ? rest : "";
    throw redirect({ href: safe ? `/cliente/${safe}` : "/cliente/minha-conta", replace: true });
  },
});
