import type { ReactNode } from "react";
import type { QueryClient } from "@tanstack/react-query";
import type { LucideIcon } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { stockState, type AdminProduct } from "@/lib/admin-schema";
import {
  orderStatusLabel,
  orderStatusTone,
  paymentStatusLabel,
  type OrderStatus,
  type PaymentStatus,
} from "@/lib/order-status";

// Peças visuais reutilizadas pelas telas do painel administrativo.

export function errorMessage(error: unknown, fallback = "Algo deu errado. Tente novamente.") {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Depois de qualquer alteração no catálogo, a vitrine busca os dados de novo. */
export function invalidateStorefront(client: QueryClient) {
  void client.invalidateQueries({ queryKey: ["public-products"] });
  void client.invalidateQueries({ queryKey: ["public-categories"] });
  void client.invalidateQueries({ queryKey: ["public-product"] });
}

export function AdminPageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="admin-page-header">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="admin-page-actions">{actions}</div>}
    </header>
  );
}

export function AdminCard({
  title,
  description,
  actions,
  children,
  className = "",
}: {
  title?: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`admin-card ${className}`}>
      {(title || actions) && (
        <div className="admin-card-head">
          <div>
            {title && <h2>{title}</h2>}
            {description && <p>{description}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon: LucideIcon;
  tone?: "default" | "warning" | "danger" | "success";
}) {
  return (
    <div className={`admin-stat admin-stat-${tone}`}>
      <div className="admin-stat-top">
        <span>{label}</span>
        <Icon aria-hidden="true" />
      </div>
      <strong>{value}</strong>
      {hint && <small>{hint}</small>}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="admin-empty">
      <Icon aria-hidden="true" />
      <p>{title}</p>
      {children}
    </div>
  );
}

export function LoadingBlock({ label = "Carregando…" }: { label?: string }) {
  return (
    <div className="admin-loading" role="status">
      <span className="admin-spinner" aria-hidden="true" />
      {label}
    </div>
  );
}

export function ErrorBlock({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="admin-error" role="alert">
      <p>{errorMessage(error, "Não foi possível carregar os dados.")}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Tentar novamente
        </Button>
      )}
    </div>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  className = "",
}: {
  label: string;
  hint?: ReactNode;
  error?: string | undefined;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`admin-field ${className}`}>
      <span className="admin-field-label">{label}</span>
      {children}
      {error ? (
        <span className="admin-field-error">{error}</span>
      ) : hint ? (
        <span className="admin-field-hint">{hint}</span>
      ) : null}
    </label>
  );
}

export function StockBadge({
  product,
}: {
  product: Pick<AdminProduct, "trackStock" | "stock" | "lowStockThreshold">;
}) {
  const state = stockState(product);
  if (state === "untracked") return <span className="status-badge tone-muted">Sob encomenda</span>;
  if (state === "out") return <span className="status-badge tone-danger">Esgotado</span>;
  if (state === "low")
    return <span className="status-badge tone-warning">{product.stock} · baixo</span>;
  return <span className="status-badge tone-success">{product.stock} em estoque</span>;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirmar",
  busy = false,
  destructive = false,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  busy?: boolean;
  destructive?: boolean;
  onConfirm: () => void;
  children?: ReactNode;
}) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div>{description}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            className={
              destructive
                ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                : ""
            }
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
          >
            {busy ? "Aguarde…" : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export const shortDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}` : iso;
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={`status-badge tone-${orderStatusTone[status]}`}>
      {orderStatusLabel[status]}
    </span>
  );
}

const paymentTone: Record<PaymentStatus, string> = {
  pending: "warning",
  in_process: "info",
  approved: "success",
  rejected: "danger",
  cancelled: "muted",
  refunded: "muted",
  expired: "muted",
  charged_back: "danger",
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return (
    <span className={`status-badge tone-${paymentTone[status]}`}>{paymentStatusLabel[status]}</span>
  );
}

export function Pager({
  page,
  total,
  pageSize,
  onPage,
  label = "registro(s)",
}: {
  page: number;
  total: number;
  pageSize: number;
  onPage: (page: number) => void;
  label?: string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize)
    return total ? (
      <p className="admin-pagination">
        {total} {label}
      </p>
    ) : null;
  return (
    <nav className="admin-pagination" aria-label="Paginação">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Anterior
      </Button>
      <span>
        Página {page} de {pages} · {total} {label}
      </span>
      <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Próxima
      </Button>
    </nav>
  );
}

/** Baixa um CSV (separador ";" e marca BOM para abrir corretamente no Excel). */
export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const escape = (value: string | number | null | undefined) => {
    const text = value === null || value === undefined ? "" : String(value);
    return /[";\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const bom = String.fromCharCode(0xfeff);
  const blob = new Blob([bom + rows.map((r) => r.map(escape).join(";")).join("\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
