import { useEffect, useRef, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  FolderTree,
  ImageOff,
  ImagePlus,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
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
  ConfirmDialog,
  EmptyState,
  ErrorBlock,
  Field,
  LoadingBlock,
  errorMessage,
  invalidateStorefront,
} from "@/components/admin/admin-ui";
import {
  adminDeleteCategory,
  adminListCategories,
  adminReorderCategories,
  adminSaveCategory,
  adminSetCategoryActive,
} from "@/lib/admin.functions";
import { adminCategorySchema, moveItem, type AdminCategory } from "@/lib/admin-schema";
import { validateMedia } from "@/lib/product-schema";

export const Route = createFileRoute("/admin/categorias")({
  head: () => ({
    meta: [
      { title: "Categorias | Painel PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: CategoriesPage,
});

const KEY = ["admin", "categories"] as const;

function CategoriesPage() {
  const client = useQueryClient();
  const fetchCategories = useServerFn(adminListCategories);
  const reorder = useServerFn(adminReorderCategories);
  const setActive = useServerFn(adminSetCategoryActive);
  const [editing, setEditing] = useState<AdminCategory | "new" | null>(null);
  const [toDelete, setToDelete] = useState<AdminCategory | null>(null);

  const query = useQuery({ queryKey: KEY, queryFn: () => fetchCategories() });
  const list = query.data ?? [];

  const refresh = () => {
    invalidateStorefront(client);
    void client.invalidateQueries({ queryKey: ["admin"] });
  };

  const move = useMutation({
    mutationFn: (ids: number[]) => reorder({ data: { ids } }),
    onMutate: async (ids) => {
      await client.cancelQueries({ queryKey: KEY });
      const previous = client.getQueryData<AdminCategory[]>(KEY);
      client.setQueryData<AdminCategory[]>(KEY, (current) => {
        if (!current) return current;
        const byId = new Map(current.map((c) => [c.id, c]));
        return ids.map((id, i) => ({ ...byId.get(id)!, position: i + 1 }));
      });
      return { previous };
    },
    onError: (error, _ids, ctx) => {
      if (ctx?.previous) client.setQueryData(KEY, ctx.previous);
      toast.error(errorMessage(error));
    },
    onSuccess: () => {
      toast.success("Ordem atualizada.");
      refresh();
    },
  });

  const toggle = useMutation({
    mutationFn: (input: { id: number; value: boolean }) => setActive({ data: input }),
    onMutate: async (input) => {
      await client.cancelQueries({ queryKey: KEY });
      const previous = client.getQueryData<AdminCategory[]>(KEY);
      client.setQueryData<AdminCategory[]>(KEY, (current) =>
        current?.map((c) => (c.id === input.id ? { ...c, active: input.value } : c)),
      );
      return { previous };
    },
    onError: (error, _input, ctx) => {
      if (ctx?.previous) client.setQueryData(KEY, ctx.previous);
      toast.error(errorMessage(error));
    },
    onSuccess: (result) => {
      toast.success(result.active ? "Categoria ativada." : "Categoria desativada.");
      refresh();
    },
  });

  const shift = (index: number, direction: -1 | 1) => {
    const next = moveItem(list, index, direction);
    if (next !== list) move.mutate(next.map((c) => c.id));
  };

  return (
    <>
      <AdminPageHeader
        title="Categorias"
        description={
          query.data
            ? `${list.length} categoria(s) · ${list.filter((c) => c.active).length} ativa(s). A ordem abaixo é a ordem da vitrine.`
            : "Organização do catálogo"
        }
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus />
            Nova categoria
          </Button>
        }
      />

      <AdminCard>
        {query.isPending ? (
          <LoadingBlock />
        ) : query.error ? (
          <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
        ) : list.length === 0 ? (
          <EmptyState icon={FolderTree} title="Nenhuma categoria cadastrada.">
            <Button onClick={() => setEditing("new")}>
              <Plus />
              Criar a primeira categoria
            </Button>
          </EmptyState>
        ) : (
          <ol className="admin-category-list">
            {list.map((c, i) => (
              <li key={c.id} className={c.active ? "" : "is-muted"}>
                <div className="admin-order-buttons">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Subir ${c.name}`}
                    disabled={i === 0 || move.isPending}
                    onClick={() => shift(i, -1)}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Descer ${c.name}`}
                    disabled={i === list.length - 1 || move.isPending}
                    onClick={() => shift(i, 1)}
                  >
                    <ArrowDown />
                  </Button>
                </div>
                <span className="admin-position">{i + 1}</span>
                {c.image ? (
                  <img className="admin-thumb" src={c.image} alt="" loading="lazy" />
                ) : (
                  <span className="admin-thumb admin-thumb-empty">
                    <ImageOff aria-hidden="true" />
                  </span>
                )}
                <div className="admin-category-info">
                  <strong>{c.name}</strong>
                  <small className="admin-sub">
                    /{c.slug}
                    {c.description ? ` · ${c.description}` : ""}
                  </small>
                </div>
                <Link
                  to="/admin/produtos"
                  search={{ categoria: c.id }}
                  className="admin-link admin-category-count"
                >
                  {c.productCount} produto(s)
                </Link>
                <Switch
                  checked={c.active}
                  aria-label={c.active ? `Desativar ${c.name}` : `Ativar ${c.name}`}
                  disabled={toggle.isPending && toggle.variables?.id === c.id}
                  onCheckedChange={(value) => toggle.mutate({ id: c.id, value })}
                />
                <div className="admin-row-actions">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Editar ${c.name}`}
                    title="Editar"
                    onClick={() => setEditing(c)}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Excluir ${c.name}`}
                    title="Excluir"
                    onClick={() => setToDelete(c)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        )}
        <p className="admin-note">
          Categorias inativas e categorias sem produtos ativos não aparecem na vitrine.
        </p>
      </AdminCard>

      <CategoryDialog
        key={editing === null ? "closed" : editing === "new" ? "new" : editing.id}
        category={editing === "new" ? null : editing}
        open={editing !== null}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          refresh();
        }}
      />
      <DeleteCategoryDialog
        key={toDelete?.id ?? "none"}
        category={toDelete}
        categories={list}
        onClose={() => setToDelete(null)}
        onDeleted={() => {
          setToDelete(null);
          refresh();
        }}
      />
    </>
  );
}

function CategoryDialog({
  category,
  open,
  onClose,
  onSaved,
}: {
  category: AdminCategory | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const save = useServerFn(adminSaveCategory);
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(category?.name ?? "");
  const [slug, setSlug] = useState(category?.slug ?? "");
  const [description, setDescription] = useState(category?.description ?? "");
  const [active, setActive] = useState(category?.active ?? true);
  const [file, setFile] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [preview, setPreview] = useState(category?.image ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = adminCategorySchema.safeParse({
      ...(category ? { id: category.id } : {}),
      name,
      slug,
      description,
      active,
      removeImage: removeImage && !file,
    });
    if (!parsed.success) {
      const issues: Record<string, string> = {};
      for (const issue of parsed.error.issues) issues[String(issue.path[0])] ??= issue.message;
      setErrors(issues);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("category", JSON.stringify(parsed.data));
      if (file) fd.set("image", file);
      await save({ data: fd });
      toast.success(category ? "Categoria atualizada." : "Categoria criada.");
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err, "Não foi possível salvar a categoria."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <DialogContent className="admin-dialog">
        <DialogHeader>
          <DialogTitle>{category ? "Editar categoria" : "Nova categoria"}</DialogTitle>
          <DialogDescription>
            {category
              ? `${category.productCount} produto(s) nesta categoria.`
              : "A categoria entra no fim da lista; reordene depois."}
          </DialogDescription>
        </DialogHeader>
        <form className="admin-stack" onSubmit={onSubmit} noValidate>
          <Field label="Nome *" error={errors["name"]}>
            <input
              className="admin-input"
              value={name}
              maxLength={80}
              autoFocus
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field
            label="Endereço (slug)"
            error={errors["slug"]}
            hint="Vazio: gerado a partir do nome."
          >
            <input
              className="admin-input"
              value={slug}
              maxLength={80}
              placeholder="ex.: copos-e-garrafas"
              onChange={(e) => setSlug(e.target.value)}
            />
          </Field>
          <Field label="Descrição" error={errors["description"]} hint={`${description.length}/500`}>
            <textarea
              className="admin-input"
              rows={3}
              value={description}
              maxLength={500}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <div className="admin-field">
            <span className="admin-field-label">Imagem</span>
            <div className="admin-category-image">
              {preview && !removeImage ? (
                <img src={preview} alt="" />
              ) : (
                <span className="admin-thumb admin-thumb-empty">
                  <ImageOff aria-hidden="true" />
                </span>
              )}
              <div className="admin-page-actions">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={(e) => {
                    const picked = e.target.files?.[0];
                    e.target.value = "";
                    if (!picked) return;
                    try {
                      validateMedia(picked, "photo");
                      setFile(picked);
                      setRemoveImage(false);
                    } catch (err) {
                      toast.error(errorMessage(err));
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileRef.current?.click()}
                >
                  <ImagePlus />
                  {preview ? "Trocar" : "Enviar"}
                </Button>
                {preview && !removeImage && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setFile(null);
                      setPreview("");
                      setRemoveImage(true);
                    }}
                  >
                    <X />
                    Remover
                  </Button>
                )}
              </div>
            </div>
            <span className="admin-field-hint">
              Opcional. Sem imagem, a vitrine usa a foto de um produto da categoria.
            </span>
          </div>
          <div className="admin-switch-row">
            <Switch id="category-active" checked={active} onCheckedChange={setActive} />
            <label htmlFor="category-active">Categoria ativa</label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Salvando…" : "Salvar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteCategoryDialog({
  category,
  categories,
  onClose,
  onDeleted,
}: {
  category: AdminCategory | null;
  categories: AdminCategory[];
  onClose: () => void;
  onDeleted: () => void;
}) {
  const remove = useServerFn(adminDeleteCategory);
  const others = categories.filter((c) => c.id !== category?.id);
  const [moveTo, setMoveTo] = useState<string>(
    String(others.find((c) => c.active)?.id ?? others[0]?.id ?? ""),
  );
  const needsTarget = (category?.productCount ?? 0) > 0;

  const mutation = useMutation({
    mutationFn: () =>
      remove({
        data: {
          id: category?.id ?? 0,
          ...(needsTarget && moveTo ? { moveTo: Number(moveTo) } : {}),
        },
      }),
    onSuccess: (result) => {
      toast.success(
        result.moved
          ? `Categoria excluída. ${result.moved} produto(s) movido(s).`
          : "Categoria excluída.",
      );
      onDeleted();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  return (
    <ConfirmDialog
      open={category !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Excluir categoria?"
      destructive
      confirmLabel="Excluir categoria"
      busy={mutation.isPending}
      onConfirm={() => {
        if (needsTarget && !moveTo) {
          toast.error("Escolha a categoria que vai receber os produtos.");
          return;
        }
        mutation.mutate();
      }}
      description={
        needsTarget ? (
          <p>
            <strong>{category?.name}</strong> tem {category?.productCount} produto(s). Eles serão
            movidos para a categoria escolhida abaixo.
          </p>
        ) : (
          <p>
            <strong>{category?.name}</strong> não tem produtos e será excluída.
          </p>
        )
      }
    >
      {needsTarget &&
        (others.length === 0 ? (
          <p className="form-error">Crie outra categoria antes de excluir esta.</p>
        ) : (
          <Field label="Mover produtos para">
            <select
              className="admin-input"
              value={moveTo}
              onChange={(e) => setMoveTo(e.target.value)}
            >
              {others.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.active ? "" : " (inativa)"}
                </option>
              ))}
            </select>
          </Field>
        ))}
    </ConfirmDialog>
  );
}
