import { createFileRoute, redirect } from "@tanstack/react-router";

// Endereço antigo da área do cliente: redireciona para /cliente/minha-conta.
export const Route = createFileRoute("/conta/")({
  beforeLoad: () => {
    throw redirect({ to: "/cliente/minha-conta", replace: true });
  },
});
