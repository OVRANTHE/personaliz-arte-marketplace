import { createFileRoute, redirect } from "@tanstack/react-router";

// /cliente abre a página inicial da área do cliente.
export const Route = createFileRoute("/cliente/")({
  beforeLoad: () => {
    throw redirect({ to: "/cliente/minha-conta", replace: true });
  },
});
