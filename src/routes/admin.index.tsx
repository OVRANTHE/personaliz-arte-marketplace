import { createFileRoute, redirect } from "@tanstack/react-router";

// /admin abre o dashboard.
export const Route = createFileRoute("/admin/")({
  beforeLoad: () => {
    throw redirect({ to: "/admin/dashboard", replace: true });
  },
});
