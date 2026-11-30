import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { ImageOff, Images, Package, Pencil, Plus, Search, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  AdminCard,
  AdminPageHeader,
  ConfirmDialog,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  StockBadge,
  errorMessage,
  invalidateStorefront,
} from "@/components/admin/admin-ui";
import {
  adminDeleteProduct,
  adminListCategories,
  adminListProducts,
  adminSetProductPublished,
  adminUploadProductImage,
} from "@/lib/admin.functions";
import { libraryFile, suggestedImages } from "@/lib/image-library";
import { discountPercent, stockState, type AdminProduct } from "@/lib/admin-schema";
import { money, normalizeText } from "@/lib/catalog";

const searchSchema = z.object({
  busca: z.string().max(100).optional().catch(undefined),
  categoria: z.coerce.number().int().positive().optional().catch(undefined),
  status: z.enum(["ativos", "inativos"]).optional().catch(undefined),
  estoque: z.enum(["baixo", "esgotado", "sem-controle"]).optional().catch(undefined),
  pagina: z.coerce.number().int().min(1).optional().catch(undefined),
});

export const Route = createFileRoute("/admin/produtos/")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Produtos | Painel PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: ProductsPage,
});

const PAGE_SIZE = 20;

function ProductsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const client = useQueryClient();
  const fetchProducts = useServerFn(adminListProducts);
  const fetchCategories = useServerFn(adminListCategories);
  const setPublished = useServerFn(adminSetProductPublished);
  const remove = useServerFn(adminDeleteProduct);
  const [toDelete, setToDelete] = useState<AdminProduct | null>(null);
  const [importing, setImporting] = useState<string | null>(null);
  const upload = useServerFn(adminUploadProductImage);

  const products = useQuery({ queryKey: ["admin", "products"], queryFn: () => fetchProducts() });
  const categories = useQuery({
    queryKey: ["admin", "categories"],
    queryFn: () => fetchCategories(),
  });

  const update = (patch: Partial<z.infer<typeof searchSchema>>) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch, pagina: undefined }), replace: true });

  const filtered = useMemo(() => {
    const term = normalizeText(search.busca ?? "");
    return (products.data ?? []).filter((p) => {
      if (term && !normalizeText(`${p.name} ${p.sku} ${p.category} ${p.slug}`).includes(term))
        return false;
      if (search.categoria && p.categoryId !== search.categoria) return false;
      if (search.status === "ativos" && !p.published) return false;
      if (search.status === "inativos" && p.published) return false;
      const state = stockState(p);
      if (search.estoque === "baixo" && state !== "low" && state !== "out") return false;
      if (search.estoque === "esgotado" && state !== "out") return false;
      if (search.estoque === "sem-controle" && state !== "untracked") return false;
      return true;
    });
  }, [products.data, search]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(search.pagina ?? 1, pages);
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const toggle = useMutation({
    mutationFn: (input: { id: number; value: boolean }) => setPublished({ data: input }),
    onMutate: async (input) => {
      await client.cancelQueries({ queryKey: ["admin", "products"] });
      const previous = client.getQueryData<AdminProduct[]>(["admin", "products"]);
      client.setQueryData<AdminProduct[]>(["admin", "products"], (list) =>
        list?.map((p) => (p.id === input.id ? { ...p, published: input.value } : p)),
      );
      return { previous };
    },
    onError: (error, _input, ctx) => {
      if (ctx?.previous) client.setQueryData(["admin", "products"], ctx.previous);
      toast.error(errorMessage(error));
    },
    onSuccess: (result) => {
      toast.success(result.published ? "Produto ativado na loja." : "Produto desativado da loja.");
      invalidateStorefront(client);
    },
    onSettled: () => void client.invalidateQueries({ queryKey: ["admin"] }),
  });

  const del = useMutation({
    mutationFn: (id: number) => remove({ data: { id } }),
    onSuccess: () => {
      toast.success("Produto excluído.");
      setToDelete(null);
      invalidateStorefront(client);
      void client.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  // Produtos sem foto no Storage que têm fotos sugeridas na biblioteca da loja.
  const importable = (products.data ?? []).filter(
    (p) => p.images.length === 0 && p.sku && suggestedImages(p.sku).length > 0,
  );
  async function importPhotos() {
    let sent = 0;
    try {
      for (const [index, product] of importable.entries()) {
        setImporting(`Importando ${index + 1}/${importable.length}…`);
        for (const image of suggestedImages(product.sku)) {
          const fd = new FormData();
          fd.set("productId", String(product.id));
          fd.set("image", await libraryFile(image));
          try {
            await upload({ data: fd });
            sent += 1;
          } catch (err) {
            toast.error(`${product.name}: ${errorMessage(err)}`);
          }
        }
      }
      toast.success(`${sent} foto(s) importada(s).`);
    } finally {
      setImporting(null);
      invalidateStorefront(client);
      void client.invalidateQueries({ queryKey: ["admin"] });
    }
  }

  const total = products.data?.length ?? 0;
  const active = products.data?.filter((p) => p.published).length ?? 0;
  const hasFilters = Boolean(search.busca || search.categoria || search.status || search.estoque);

  return (
    <>
      <AdminPageHeader
        title="Produtos"
        description={
          products.data ? `${total} produto(s) · ${active} ativo(s)` : "Catálogo da loja"
        }
        actions={
          <>
            {importable.length > 0 && (
              <Button
                variant="outline"
                disabled={importing !== null}
                onClick={() => void importPhotos()}
                title="Envia as fotos da pasta “imagem produtos” para os produtos sem foto"
              >
                <Images />
                {importing ?? `Importar fotos da loja (${importable.length})`}
              </Button>
            )}
            <Button asChild>
              <Link to="/admin/produtos/$id" params={{ id: "novo" }}>
                <Plus />
                Novo produto
              </Link>
            </Button>
          </>
        }
      />

      <AdminCard>
        <div className="admin-filters">
          <label className="admin-search">
            <Search aria-hidden="true" />
            <input
              type="search"
              className="admin-input"
              placeholder="Buscar por nome, SKU ou categoria"
              aria-label="Buscar produtos"
              defaultValue={search.busca ?? ""}
              maxLength={100}
              onChange={(e) => update({ busca: e.target.value || undefined })}
            />
          </label>
          <select
            className="admin-input"
            aria-label="Categoria"
            value={search.categoria ?? ""}
            onChange={(e) =>
              update({ categoria: e.target.value ? Number(e.target.value) : undefined })
            }
          >
            <option value="">Todas as categorias</option>
            {(categories.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            className="admin-input"
            aria-label="Status"
            value={search.status ?? ""}
            onChange={(e) =>
              update({ status: (e.target.value || undefined) as typeof search.status })
            }
          >
            <option value="">Ativos e inativos</option>
            <option value="ativos">Somente ativos</option>
            <option value="inativos">Somente inativos</option>
          </select>
          <select
            className="admin-input"
            aria-label="Estoque"
            value={search.estoque ?? ""}
            onChange={(e) =>
              update({ estoque: (e.target.value || undefined) as typeof search.estoque })
            }
          >
            <option value="">Qualquer estoque</option>
            <option value="baixo">Estoque baixo ou esgotado</option>
            <option value="esgotado">Esgotados</option>
            <option value="sem-controle">Sem controle (sob encomenda)</option>
          </select>
          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void navigate({ search: {}, replace: true })}
            >
              Limpar filtros
            </Button>
          )}
        </div>

        {products.isPending ? (
          <LoadingBlock />
        ) : products.error ? (
          <ErrorBlock error={products.error} onRetry={() => void products.refetch()} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Package}
            title={
              hasFilters
                ? "Nenhum produto encontrado com esses filtros."
                : "Nenhum produto cadastrado."
            }
          >
            {!hasFilters && (
              <Button asChild>
                <Link to="/admin/produtos/$id" params={{ id: "novo" }}>
                  <Plus />
                  Cadastrar o primeiro produto
                </Link>
              </Button>
            )}
          </EmptyState>
        ) : (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table admin-products-table">
                <thead>
                  <tr>
                    <th aria-label="Imagem" />
                    <th>Produto</th>
                    <th>Categoria</th>
                    <th className="num">Preço</th>
                    <th>Estoque</th>
                    <th>Ativo</th>
                    <th className="actions">
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((p) => {
                    const image = p.images[0]?.url || p.legacyImage;
                    const off = discountPercent(p.price, p.compareAtPrice);
                    return (
                      <tr key={p.id} className={p.published ? "" : "is-muted"}>
                        <td>
                          {image ? (
                            <img className="admin-thumb" src={image} alt="" loading="lazy" />
                          ) : (
                            <span className="admin-thumb admin-thumb-empty">
                              <ImageOff aria-hidden="true" />
                            </span>
                          )}
                        </td>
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
                            {p.featured && (
                              <span className="admin-inline-tag">
                                <Star aria-hidden="true" />
                                Destaque
                              </span>
                            )}
                          </small>
                        </td>
                        <td>{p.category}</td>
                        <td className="num">
                          {p.price === null ? (
                            <span className="muted">Sob consulta</span>
                          ) : (
                            <span className="admin-price">
                              {off > 0 && <s>{money(p.compareAtPrice ?? 0)}</s>}
                              <strong>{money(p.price)}</strong>
                              {off > 0 && <span className="status-badge tone-danger">-{off}%</span>}
                            </span>
                          )}
                        </td>
                        <td>
                          <StockBadge product={p} />
                        </td>
                        <td>
                          <Switch
                            checked={p.published}
                            aria-label={p.published ? `Desativar ${p.name}` : `Ativar ${p.name}`}
                            disabled={toggle.isPending && toggle.variables?.id === p.id}
                            onCheckedChange={(value) => toggle.mutate({ id: p.id, value })}
                          />
                        </td>
                        <td className="actions">
                          <Button variant="ghost" size="icon" asChild>
                            <Link
                              to="/admin/produtos/$id"
                              params={{ id: String(p.id) }}
                              aria-label={`Editar ${p.name}`}
                              title="Editar"
                            >
                              <Pencil />
                            </Link>
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Excluir ${p.name}`}
                            title="Excluir"
                            onClick={() => setToDelete(p)}
                          >
                            <Trash2 />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {pages > 1 && (
              <nav className="admin-pagination" aria-label="Paginação">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() =>
                    void navigate({ search: (prev) => ({ ...prev, pagina: page - 1 }) })
                  }
                >
                  Anterior
                </Button>
                <span>
                  Página {page} de {pages} · {filtered.length} produto(s)
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= pages}
                  onClick={() =>
                    void navigate({ search: (prev) => ({ ...prev, pagina: page + 1 }) })
                  }
                >
                  Próxima
                </Button>
              </nav>
            )}
          </>
        )}
      </AdminCard>

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => {
          if (!open) setToDelete(null);
        }}
        title="Excluir produto?"
        destructive
        confirmLabel="Excluir definitivamente"
        busy={del.isPending}
        onConfirm={() => {
          if (toDelete) del.mutate(toDelete.id);
        }}
        description={
          <>
            <p>
              <strong>{toDelete?.name}</strong> será removido do catálogo com suas imagens e o
              histórico de estoque. Pedidos já feitos mantêm o nome e o preço do produto.
            </p>
            <p className="muted">Se quiser apenas tirar da loja, use o botão “Ativo”.</p>
          </>
        }
      />
    </>
  );
}
