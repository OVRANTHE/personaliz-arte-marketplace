import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { Boxes, History, PackageX, Search, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AdminCard,
  AdminPageHeader,
  EmptyState,
  ErrorBlock,
  Field,
  LoadingBlock,
  Pager,
  StatCard,
  StockBadge,
  errorMessage,
  invalidateStorefront,
} from "@/components/admin/admin-ui";
import { adminAdjustStock, adminListMovements, adminListProducts } from "@/lib/admin.functions";
import {
  adminStockTypes,
  stockState,
  stockTypeLabel,
  type AdminProduct,
  type AdminStockType,
  type StockMovementType,
} from "@/lib/admin-schema";
import { normalizeText } from "@/lib/catalog";
import { formatDateTime } from "@/lib/order-status";

const searchSchema = z.object({
  aba: z.enum(["saldos", "movimentacoes"]).optional().catch(undefined),
  filtro: z.enum(["controlados", "baixo", "todos"]).optional().catch(undefined),
  produto: z.coerce.number().int().positive().optional().catch(undefined),
  tipo: z
    .enum(["entrada", "saida", "ajuste", "devolucao", "reserva", "liberacao"])
    .optional()
    .catch(undefined),
  pagina: z.coerce.number().int().min(1).optional().catch(undefined),
});

export const Route = createFileRoute("/admin/estoque")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Estoque | Painel PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: StockPage,
});

function StockPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const tab = search.aba ?? "saldos";
  return (
    <>
      <AdminPageHeader
        title="Estoque"
        description="Saldo disponível para venda. Toda alteração gera uma movimentação com motivo e responsável."
        actions={
          <div className="admin-segmented" role="tablist">
            <Button
              size="sm"
              role="tab"
              aria-selected={tab === "saldos"}
              variant={tab === "saldos" ? "default" : "ghost"}
              onClick={() => void navigate({ search: { aba: "saldos" } })}
            >
              <Boxes />
              Saldos
            </Button>
            <Button
              size="sm"
              role="tab"
              aria-selected={tab === "movimentacoes"}
              variant={tab === "movimentacoes" ? "default" : "ghost"}
              onClick={() => void navigate({ search: { aba: "movimentacoes" } })}
            >
              <History />
              Movimentações
            </Button>
          </div>
        }
      />
      {tab === "saldos" ? <Balances /> : <Movements />}
    </>
  );
}

function Balances() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const fetchProducts = useServerFn(adminListProducts);
  const query = useQuery({ queryKey: ["admin", "products"], queryFn: () => fetchProducts() });
  const [term, setTerm] = useState("");
  const [adjusting, setAdjusting] = useState<AdminProduct | null>(null);
  const filter = search.filtro ?? "controlados";

  const rows = useMemo(() => {
    const t = normalizeText(term);
    return (query.data ?? [])
      .filter(
        (p) =>
          filter === "todos" ||
          (filter === "controlados" ? p.trackStock : ["low", "out"].includes(stockState(p))),
      )
      .filter((p) => !t || normalizeText(`${p.name} ${p.sku}`).includes(t))
      .sort(
        (a, b) =>
          Number(b.trackStock) - Number(a.trackStock) ||
          a.stock - b.stock ||
          a.name.localeCompare(b.name, "pt-BR"),
      );
  }, [query.data, term, filter]);

  const all = query.data ?? [];
  const tracked = all.filter((p) => p.trackStock);
  const low = tracked.filter((p) => stockState(p) === "low").length;
  const out = tracked.filter((p) => stockState(p) === "out").length;
  const units = tracked.reduce((s, p) => s + p.stock, 0);

  return (
    <div className="admin-stack">
      {query.data && (
        <div className="admin-stats">
          <StatCard
            icon={Boxes}
            label="Produtos com controle"
            value={tracked.length}
            hint={`${all.length - tracked.length} sob encomenda`}
          />
          <StatCard icon={Boxes} label="Unidades em estoque" value={units} />
          <StatCard
            icon={PackageX}
            label="Estoque baixo"
            value={low}
            tone={low ? "warning" : "default"}
          />
          <StatCard
            icon={PackageX}
            label="Esgotados"
            value={out}
            tone={out ? "danger" : "default"}
          />
        </div>
      )}
      <AdminCard>
        <div className="admin-filters admin-filters-single">
          <label className="admin-search">
            <Search aria-hidden="true" />
            <input
              type="search"
              className="admin-input"
              placeholder="Buscar produto ou SKU"
              aria-label="Buscar produto"
              value={term}
              maxLength={100}
              onChange={(e) => setTerm(e.target.value)}
            />
          </label>
          <select
            className="admin-input"
            aria-label="Filtro"
            value={filter}
            onChange={(e) =>
              void navigate({
                search: (prev) => ({ ...prev, filtro: e.target.value as typeof filter }),
                replace: true,
              })
            }
          >
            <option value="controlados">Com controle de estoque</option>
            <option value="baixo">Estoque baixo ou esgotado</option>
            <option value="todos">Todos os produtos</option>
          </select>
        </div>
        {query.isPending ? (
          <LoadingBlock />
        ) : query.error ? (
          <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Boxes}
            title={
              filter === "controlados"
                ? "Nenhum produto com controle de estoque. Ligue o controle na página do produto."
                : "Nenhum produto encontrado."
            }
          />
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Produto</th>
                  <th>Situação</th>
                  <th className="num">Saldo</th>
                  <th className="num">Estoque mínimo</th>
                  <th className="actions">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link
                        to="/admin/produtos/$id"
                        params={{ id: String(p.id) }}
                        className="admin-link"
                      >
                        {p.name}
                      </Link>
                      <small className="admin-sub">
                        {p.sku || `PA-${p.id}`}
                        {p.published ? "" : " · inativo"}
                      </small>
                    </td>
                    <td>
                      <StockBadge product={p} />
                    </td>
                    <td className="num">
                      <strong>{p.stock}</strong>
                    </td>
                    <td className="num">{p.trackStock ? p.lowStockThreshold : "—"}</td>
                    <td className="actions">
                      <Button variant="outline" size="sm" onClick={() => setAdjusting(p)}>
                        <SlidersHorizontal />
                        Movimentar
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          void navigate({ search: { aba: "movimentacoes", produto: p.id } })
                        }
                      >
                        Histórico
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminCard>
      {adjusting && <AdjustDialog product={adjusting} onClose={() => setAdjusting(null)} />}
    </div>
  );
}

function AdjustDialog({ product, onClose }: { product: AdminProduct; onClose: () => void }) {
  const client = useQueryClient();
  const adjust = useServerFn(adminAdjustStock);
  const [type, setType] = useState<AdminStockType>("entrada");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const mutation = useMutation({
    mutationFn: () =>
      adjust({ data: { productId: product.id, type, quantity: Number(quantity || "0"), reason } }),
    onSuccess: (r) => {
      toast.success(`${product.name}: saldo ${r.stock}.`);
      invalidateStorefront(client);
      void client.invalidateQueries({ queryKey: ["admin"] });
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const qty = Number(quantity || "0");
  const preview =
    type === "ajuste" ? qty : type === "saida" ? product.stock - qty : product.stock + qty;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onClose();
      }}
    >
      <DialogContent className="admin-dialog">
        <DialogHeader>
          <DialogTitle>Movimentar estoque</DialogTitle>
          <DialogDescription>
            {product.name} · saldo atual {product.stock}
            {product.trackStock ? "" : " (controle desligado: o saldo não limita vendas)"}
          </DialogDescription>
        </DialogHeader>
        <div className="admin-stack">
          <div className="admin-form-grid">
            <Field label="Tipo">
              <select
                className="admin-input"
                value={type}
                onChange={(e) => setType(e.target.value as AdminStockType)}
              >
                {adminStockTypes.map((t) => (
                  <option key={t} value={t}>
                    {stockTypeLabel[t]}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label={type === "ajuste" ? "Saldo final (contagem)" : "Quantidade"}
              hint={quantity ? `Saldo após: ${preview}` : undefined}
            >
              <input
                className="admin-input"
                inputMode="numeric"
                autoFocus
                value={quantity}
                maxLength={7}
                onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ""))}
              />
            </Field>
            <Field label="Motivo *" className="span-2">
              <input
                className="admin-input"
                value={reason}
                maxLength={300}
                placeholder="Ex.: compra do fornecedor, perda, contagem"
                onChange={(e) => setReason(e.target.value)}
              />
            </Field>
          </div>
          {preview < 0 && <p className="form-error">A saída é maior que o saldo disponível.</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={mutation.isPending} onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={
              mutation.isPending || quantity === "" || reason.trim().length < 3 || preview < 0
            }
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? "Registrando…" : "Registrar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Movements() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const fetchMovements = useServerFn(adminListMovements);
  const fetchProducts = useServerFn(adminListProducts);
  const products = useQuery({ queryKey: ["admin", "products"], queryFn: () => fetchProducts() });
  const page = search.pagina ?? 1;
  const input = {
    page,
    ...(search.produto ? { productId: search.produto } : {}),
    ...(search.tipo ? { type: search.tipo } : {}),
  };
  const query = useQuery({
    queryKey: ["admin", "movements", input],
    queryFn: () => fetchMovements({ data: input }),
    placeholderData: keepPreviousData,
  });

  return (
    <AdminCard>
      <div className="admin-filters admin-filters-single">
        <select
          className="admin-input"
          aria-label="Produto"
          value={search.produto ?? ""}
          onChange={(e) =>
            void navigate({
              search: (prev) => ({
                ...prev,
                produto: e.target.value ? Number(e.target.value) : undefined,
                pagina: undefined,
              }),
              replace: true,
            })
          }
        >
          <option value="">Todos os produtos</option>
          {(products.data ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          className="admin-input"
          aria-label="Tipo"
          value={search.tipo ?? ""}
          onChange={(e) =>
            void navigate({
              search: (prev) => ({
                ...prev,
                tipo: (e.target.value || undefined) as StockMovementType | undefined,
                pagina: undefined,
              }),
              replace: true,
            })
          }
        >
          <option value="">Todos os tipos</option>
          {(Object.keys(stockTypeLabel) as StockMovementType[]).map((t) => (
            <option key={t} value={t}>
              {stockTypeLabel[t]}
            </option>
          ))}
        </select>
      </div>
      {query.isPending ? (
        <LoadingBlock />
      ) : query.error ? (
        <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data.rows.length === 0 ? (
        <EmptyState icon={History} title="Nenhuma movimentação encontrada." />
      ) : (
        <>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Produto</th>
                  <th>Tipo</th>
                  <th className="num">Qtd.</th>
                  <th className="num">Saldo após</th>
                  <th>Motivo</th>
                </tr>
              </thead>
              <tbody>
                {query.data.rows.map((m) => (
                  <tr key={m.id}>
                    <td className="nowrap">{formatDateTime(m.createdAt)}</td>
                    <td>
                      <Link
                        to="/admin/produtos/$id"
                        params={{ id: String(m.productId) }}
                        className="admin-link"
                      >
                        {m.productName}
                      </Link>
                    </td>
                    <td>
                      {stockTypeLabel[m.type]}
                      {m.orderNumber && <small className="admin-sub">{m.orderNumber}</small>}
                    </td>
                    <td className={`num ${m.quantity > 0 ? "is-positive" : "is-negative"}`}>
                      {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                    </td>
                    <td className="num">{m.balanceAfter}</td>
                    <td className="admin-sub-cell">{m.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager
            page={page}
            total={query.data.total}
            pageSize={query.data.pageSize}
            label="movimentação(ões)"
            onPage={(p) => void navigate({ search: (prev) => ({ ...prev, pagina: p }) })}
          />
        </>
      )}
    </AdminCard>
  );
}
