import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  ImagePlus,
  Images,
  PackageOpen,
  Plus,
  Save,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  AdminCard,
  AdminPageHeader,
  ConfirmDialog,
  ErrorBlock,
  Field,
  LoadingBlock,
  StockBadge,
  errorMessage,
  invalidateStorefront,
} from "@/components/admin/admin-ui";
import {
  adminAdjustStock,
  adminDeleteProduct,
  adminGetProduct,
  adminListCategories,
  adminSaveProduct,
  adminUpdateProductImages,
  adminUploadProductImage,
} from "@/lib/admin.functions";
import {
  MAX_PRODUCT_IMAGES,
  adminProductSchema,
  adminStockTypes,
  discountPercent,
  moneyInput,
  moveItem,
  parseIntInput,
  parseMoneyInput,
  stockTypeLabel,
  type AdminCategory,
  type AdminImage,
  type AdminProduct,
  type AdminStockType,
  type Specification,
  type StockMovementView,
} from "@/lib/admin-schema";
import { validateMedia } from "@/lib/product-schema";
import {
  imageLibrary,
  libraryFile,
  libraryUrl,
  suggestedImages,
  type LibraryImage,
} from "@/lib/image-library";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/order-status";

export const Route = createFileRoute("/admin/produtos/$id")({
  head: () => ({
    meta: [
      { title: "Produto | Painel PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: ProductPage,
});

function ProductPage() {
  const { id } = Route.useParams();
  const productId = /^\d+$/.test(id) ? Number(id) : null;
  const isNew = id === "novo";
  const fetchProduct = useServerFn(adminGetProduct);
  const fetchCategories = useServerFn(adminListCategories);

  const product = useQuery({
    queryKey: ["admin", "product", productId],
    queryFn: () => fetchProduct({ data: { id: productId ?? 0 } }),
    enabled: productId !== null,
  });
  const categories = useQuery({
    queryKey: ["admin", "categories"],
    queryFn: () => fetchCategories(),
  });

  const back = (
    <Button variant="ghost" size="sm" asChild>
      <Link to="/admin/produtos">
        <ArrowLeft />
        Produtos
      </Link>
    </Button>
  );

  if (!isNew && productId === null) {
    return (
      <>
        <AdminPageHeader title="Produto não encontrado" actions={back} />
        <ErrorBlock error={new Error("Endereço de produto inválido.")} />
      </>
    );
  }
  if (categories.isPending || (productId !== null && product.isPending)) return <LoadingBlock />;
  if (categories.error)
    return <ErrorBlock error={categories.error} onRetry={() => void categories.refetch()} />;
  if (product.error)
    return (
      <>
        <AdminPageHeader title="Produto" actions={back} />
        <ErrorBlock error={product.error} onRetry={() => void product.refetch()} />
      </>
    );

  return (
    <ProductEditor
      key={product.data?.product.id ?? "novo"}
      product={product.data?.product ?? null}
      movements={product.data?.movements ?? []}
      categories={categories.data}
    />
  );
}

type FormState = {
  name: string;
  slug: string;
  sku: string;
  description: string;
  categoryId: string;
  price: string;
  promo: boolean;
  compareAtPrice: string;
  costPrice: string;
  dimensions: string;
  capacity: string;
  weightGrams: string;
  imageNote: string;
  specifications: Specification[];
  published: boolean;
  featured: boolean;
  allowsPersonalization: boolean;
  trackStock: boolean;
  lowStockThreshold: string;
  initialStock: string;
};

function initialState(p: AdminProduct | null, categories: AdminCategory[]): FormState {
  return {
    name: p?.name ?? "",
    slug: p?.slug ?? "",
    sku: p?.sku ?? "",
    description: p?.description ?? "",
    categoryId: String(p?.categoryId ?? categories.find((c) => c.active)?.id ?? ""),
    price: moneyInput(p?.price),
    promo: (p?.compareAtPrice ?? null) !== null,
    compareAtPrice: moneyInput(p?.compareAtPrice),
    costPrice: moneyInput(p?.costPrice),
    dimensions: p?.dimensions ?? "",
    capacity: p?.capacity ?? "",
    weightGrams: p?.weightGrams?.toString() ?? "",
    imageNote: p?.imageNote ?? "",
    specifications: p?.specifications ?? [],
    published: p?.published ?? true,
    featured: p?.featured ?? false,
    allowsPersonalization: p?.allowsPersonalization ?? true,
    trackStock: p?.trackStock ?? true,
    lowStockThreshold: String(p?.lowStockThreshold ?? 3),
    initialStock: "0",
  };
}

function ProductEditor({
  product,
  movements,
  categories,
}: {
  product: AdminProduct | null;
  movements: StockMovementView[];
  categories: AdminCategory[];
}) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const save = useServerFn(adminSaveProduct);
  const upload = useServerFn(adminUploadProductImage);
  const remove = useServerFn(adminDeleteProduct);
  const [form, setForm] = useState<FormState>(() => initialState(product, categories));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const del = useMutation({
    mutationFn: () => remove({ data: { id: product?.id ?? 0 } }),
    onSuccess: () => {
      toast.success("Produto excluído.");
      invalidateStorefront(client);
      void client.invalidateQueries({ queryKey: ["admin"] });
      void navigate({ to: "/admin/produtos" });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  function buildPayload() {
    const issues: Record<string, string> = {};
    const read = <T,>(key: string, fn: () => T, fallback: T): T => {
      try {
        return fn();
      } catch (err) {
        issues[key] = errorMessage(err);
        return fallback;
      }
    };
    const price = read("price", () => parseMoneyInput(form.price), null);
    const compareAtPrice = form.promo
      ? read("compareAtPrice", () => parseMoneyInput(form.compareAtPrice), null)
      : null;
    if (form.promo && compareAtPrice === null && !issues["compareAtPrice"])
      issues["compareAtPrice"] = "Informe o preço original (riscado).";
    const payload = {
      ...(product ? { id: product.id } : {}),
      name: form.name,
      slug: form.slug.trim() ? form.slug : "",
      sku: form.sku,
      description: form.description,
      categoryId: Number(form.categoryId) || 0,
      price,
      compareAtPrice,
      costPrice: read("costPrice", () => parseMoneyInput(form.costPrice), null),
      dimensions: form.dimensions,
      capacity: form.capacity,
      weightGrams: read("weightGrams", () => parseIntInput(form.weightGrams), null),
      imageNote: form.imageNote,
      specifications: form.specifications.filter((s) => s.label.trim() || s.value.trim()),
      published: form.published,
      featured: form.featured,
      allowsPersonalization: form.allowsPersonalization,
      trackStock: form.trackStock,
      lowStockThreshold: read(
        "lowStockThreshold",
        () => parseIntInput(form.lowStockThreshold) ?? 0,
        0,
      ),
      ...(!product && form.trackStock
        ? { initialStock: read("initialStock", () => parseIntInput(form.initialStock) ?? 0, 0) }
        : {}),
    };
    const parsed = adminProductSchema.safeParse(payload);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!issues[key]) issues[key] = issue.message;
      }
    }
    return { data: parsed.success ? parsed.data : null, issues };
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const { data, issues } = buildPayload();
    setErrors(issues);
    if (!data || Object.keys(issues).length) {
      toast.error("Confira os campos destacados.");
      return;
    }
    setBusy(true);
    try {
      const saved = await save({ data });
      let failed = 0;
      for (const file of pendingFiles) {
        const fd = new FormData();
        fd.set("productId", String(saved.id));
        fd.set("image", file);
        try {
          await upload({ data: fd });
        } catch (err) {
          failed += 1;
          toast.error(`${file.name}: ${errorMessage(err)}`);
        }
      }
      setPendingFiles([]);
      toast.success(
        product
          ? "Produto atualizado."
          : failed
            ? "Produto criado. Algumas imagens não foram enviadas."
            : "Produto criado.",
      );
      invalidateStorefront(client);
      await client.invalidateQueries({ queryKey: ["admin"] });
      if (!product)
        void navigate({
          to: "/admin/produtos/$id",
          params: { id: String(saved.id) },
          replace: true,
        });
    } catch (err) {
      toast.error(errorMessage(err, "Não foi possível salvar o produto."));
    } finally {
      setBusy(false);
    }
  }

  const priceValue = (() => {
    try {
      return parseMoneyInput(form.price);
    } catch {
      return null;
    }
  })();
  const compareValue = (() => {
    try {
      return form.promo ? parseMoneyInput(form.compareAtPrice) : null;
    } catch {
      return null;
    }
  })();
  const costValue = (() => {
    try {
      return parseMoneyInput(form.costPrice);
    } catch {
      return null;
    }
  })();
  const off = discountPercent(priceValue, compareValue);
  const margin =
    priceValue && costValue !== null
      ? Math.round(((priceValue - costValue) / priceValue) * 100)
      : null;
  const selectableCategories = categories.filter(
    (c) => c.active || String(c.id) === form.categoryId,
  );

  return (
    <>
      <AdminPageHeader
        title={product ? product.name : "Novo produto"}
        description={
          product ? (
            <>
              Código {product.sku || `PA-${product.id}`} · atualizado em{" "}
              {formatDateTime(product.updatedAt)}
            </>
          ) : (
            "Preencha os dados e salve para publicar."
          )
        }
        actions={
          <>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/admin/produtos">
                <ArrowLeft />
                Produtos
              </Link>
            </Button>
            {product?.published && (
              <Button variant="outline" size="sm" asChild>
                <a href={`/produto/${product.slug}`} target="_blank" rel="noreferrer">
                  <ExternalLink />
                  Ver na loja
                </a>
              </Button>
            )}
          </>
        }
      />

      <form className="admin-editor-grid" onSubmit={onSubmit} noValidate>
        <div className="admin-stack">
          <AdminCard title="Informações básicas">
            <div className="admin-form-grid">
              <Field label="Nome *" error={errors["name"]} className="span-2">
                <input
                  className="admin-input"
                  value={form.name}
                  maxLength={100}
                  required
                  onChange={(e) => set("name", e.target.value)}
                />
              </Field>
              <Field
                label="Categoria *"
                error={errors["categoryId"]}
                hint={
                  <Link to="/admin/categorias" className="admin-link">
                    Gerenciar categorias
                  </Link>
                }
              >
                <select
                  className="admin-input"
                  value={form.categoryId}
                  onChange={(e) => set("categoryId", e.target.value)}
                >
                  <option value="">Escolha…</option>
                  {selectableCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.active ? "" : " (inativa)"}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="SKU" error={errors["sku"]} hint="Código único. Vazio usa PA-<id>.">
                <input
                  className="admin-input"
                  value={form.sku}
                  maxLength={80}
                  onChange={(e) => set("sku", e.target.value)}
                />
              </Field>
              <Field
                label="Endereço na loja (slug)"
                error={errors["slug"]}
                hint={product ? `/produto/${product.slug}` : "Vazio: gerado a partir do nome."}
                className="span-2"
              >
                <input
                  className="admin-input"
                  value={form.slug}
                  maxLength={120}
                  placeholder="ex.: tabua-retangular-grande"
                  onChange={(e) => set("slug", e.target.value)}
                />
              </Field>
              <Field
                label="Descrição *"
                error={errors["description"]}
                hint={`${form.description.length}/5000 · as quebras de linha aparecem na loja`}
                className="span-2"
              >
                <textarea
                  className="admin-input"
                  rows={8}
                  value={form.description}
                  maxLength={5000}
                  onChange={(e) => set("description", e.target.value)}
                />
              </Field>
            </div>
          </AdminCard>

          <AdminCard title="Preço e promoção">
            <div className="admin-form-grid">
              <Field
                label={form.promo ? "Preço promocional (R$)" : "Preço de venda (R$)"}
                error={errors["price"]}
                hint="Vazio: produto sob consulta (não vende online)."
              >
                <input
                  className="admin-input"
                  inputMode="decimal"
                  value={form.price}
                  maxLength={14}
                  placeholder="0,00"
                  onChange={(e) => set("price", e.target.value)}
                />
              </Field>
              <Field
                label="Custo (R$)"
                error={errors["costPrice"]}
                hint={margin !== null ? `Margem estimada: ${margin}%` : "Opcional, uso interno."}
              >
                <input
                  className="admin-input"
                  inputMode="decimal"
                  value={form.costPrice}
                  maxLength={14}
                  placeholder="0,00"
                  onChange={(e) => set("costPrice", e.target.value)}
                />
              </Field>
              <div className="admin-switch-row span-2">
                <Switch id="promo" checked={form.promo} onCheckedChange={(v) => set("promo", v)} />
                <label htmlFor="promo">
                  Produto em promoção{" "}
                  <small className="muted">mostra o preço original riscado</small>
                </label>
              </div>
              {form.promo && (
                <Field
                  label="Preço original “de” (R$)"
                  error={errors["compareAtPrice"]}
                  hint={
                    off > 0
                      ? `Desconto exibido: ${off}%`
                      : "Precisa ser maior que o preço promocional."
                  }
                >
                  <input
                    className="admin-input"
                    inputMode="decimal"
                    value={form.compareAtPrice}
                    maxLength={14}
                    placeholder="0,00"
                    onChange={(e) => set("compareAtPrice", e.target.value)}
                  />
                </Field>
              )}
              {priceValue !== null && (
                <div className="admin-price-preview">
                  <span className="muted">Na loja:</span>
                  {off > 0 && <s>{money(compareValue ?? 0)}</s>}
                  <strong>{money(priceValue)}</strong>
                  {off > 0 && <span className="status-badge tone-danger">-{off}%</span>}
                </div>
              )}
            </div>
          </AdminCard>

          <AdminCard
            title="Imagens"
            description={`Até ${MAX_PRODUCT_IMAGES} imagens JPG, PNG ou WebP (5 MB cada). A primeira é a principal.`}
          >
            {product ? (
              <ImageManager product={product} />
            ) : (
              <PendingImages files={pendingFiles} sku={form.sku} onChange={setPendingFiles} />
            )}
          </AdminCard>

          <AdminCard title="Detalhes">
            <div className="admin-form-grid">
              <Field label="Dimensões" error={errors["dimensions"]}>
                <input
                  className="admin-input"
                  value={form.dimensions}
                  maxLength={100}
                  placeholder="44,5 × 29 × 1,5 cm"
                  onChange={(e) => set("dimensions", e.target.value)}
                />
              </Field>
              <Field label="Capacidade" error={errors["capacity"]}>
                <input
                  className="admin-input"
                  value={form.capacity}
                  maxLength={100}
                  placeholder="700 ml"
                  onChange={(e) => set("capacity", e.target.value)}
                />
              </Field>
              <Field label="Peso (gramas)" error={errors["weightGrams"]}>
                <input
                  className="admin-input"
                  inputMode="numeric"
                  value={form.weightGrams}
                  maxLength={7}
                  onChange={(e) => set("weightGrams", e.target.value.replace(/\D/g, ""))}
                />
              </Field>
              <Field label="Legenda da foto" error={errors["imageNote"]}>
                <input
                  className="admin-input"
                  value={form.imageNote}
                  maxLength={200}
                  placeholder="Foto real da loja"
                  onChange={(e) => set("imageNote", e.target.value)}
                />
              </Field>
            </div>
          </AdminCard>

          <AdminCard
            title="Especificações"
            description="Características exibidas na página do produto (material, medidas, cores, garantia…)."
          >
            <SpecificationsEditor
              value={form.specifications}
              error={errors["specifications"]}
              onChange={(v) => set("specifications", v)}
            />
          </AdminCard>
        </div>

        <div className="admin-stack admin-editor-side">
          <AdminCard title="Publicação">
            <div className="admin-switch-list">
              <div className="admin-switch-row">
                <Switch
                  id="published"
                  checked={form.published}
                  onCheckedChange={(v) => set("published", v)}
                />
                <label htmlFor="published">
                  Ativo na loja{" "}
                  <small className="muted">
                    {form.published ? "visível e vendável" : "oculto da vitrine"}
                  </small>
                </label>
              </div>
              <div className="admin-switch-row">
                <Switch
                  id="featured"
                  checked={form.featured}
                  onCheckedChange={(v) => set("featured", v)}
                />
                <label htmlFor="featured">
                  Destaque <small className="muted">aparece primeiro</small>
                </label>
              </div>
              <div className="admin-switch-row">
                <Switch
                  id="personalization"
                  checked={form.allowsPersonalization}
                  onCheckedChange={(v) => set("allowsPersonalization", v)}
                />
                <label htmlFor="personalization">Aceita personalização</label>
              </div>
            </div>
            <Button type="submit" className="admin-save" disabled={busy}>
              <Save />
              {busy ? "Salvando…" : product ? "Salvar alterações" : "Criar produto"}
            </Button>
          </AdminCard>

          <AdminCard
            title="Estoque"
            actions={product ? <StockBadge product={product} /> : undefined}
          >
            <div className="admin-switch-list">
              <div className="admin-switch-row">
                <Switch
                  id="track"
                  checked={form.trackStock}
                  onCheckedChange={(v) => set("trackStock", v)}
                />
                <label htmlFor="track">
                  Controlar estoque{" "}
                  <small className="muted">
                    {form.trackStock ? "vende até zerar" : "vende sob encomenda, sem limite"}
                  </small>
                </label>
              </div>
            </div>
            {form.trackStock && (
              <div className="admin-form-grid">
                {!product && (
                  <Field label="Estoque inicial" error={errors["initialStock"]}>
                    <input
                      className="admin-input"
                      inputMode="numeric"
                      value={form.initialStock}
                      maxLength={7}
                      onChange={(e) => set("initialStock", e.target.value.replace(/\D/g, ""))}
                    />
                  </Field>
                )}
                <Field
                  label="Alerta de estoque baixo"
                  error={errors["lowStockThreshold"]}
                  hint="Avisa quando o saldo chegar a este número."
                >
                  <input
                    className="admin-input"
                    inputMode="numeric"
                    value={form.lowStockThreshold}
                    maxLength={6}
                    onChange={(e) => set("lowStockThreshold", e.target.value.replace(/\D/g, ""))}
                  />
                </Field>
              </div>
            )}
            {product && (
              <StockPanel
                product={product}
                movements={movements}
                trackStockSaved={product.trackStock}
              />
            )}
          </AdminCard>

          {product && (
            <AdminCard title="Excluir produto" className="admin-danger">
              <p className="muted">
                Remove o produto, as imagens e o histórico de estoque. Para apenas ocultar,
                desative-o.
              </p>
              <Button
                type="button"
                variant="outline"
                className="admin-danger-button"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 />
                Excluir produto
              </Button>
            </AdminCard>
          )}
        </div>
      </form>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Excluir produto?"
        destructive
        confirmLabel="Excluir definitivamente"
        busy={del.isPending}
        onConfirm={() => del.mutate()}
        description={
          <p>
            <strong>{product?.name}</strong> será excluído. Esta ação não pode ser desfeita.
          </p>
        }
      />
    </>
  );
}

// -----------------------------------------------------------------------------
// Imagens
// -----------------------------------------------------------------------------

function pickFiles(list: FileList | null, room: number) {
  const accepted: File[] = [];
  for (const file of Array.from(list ?? [])) {
    if (accepted.length >= room) {
      toast.error(`Limite de ${MAX_PRODUCT_IMAGES} imagens por produto.`);
      break;
    }
    try {
      validateMedia(file, "photo");
      accepted.push(file);
    } catch (err) {
      toast.error(`${file.name}: ${errorMessage(err)}`);
    }
  }
  return accepted;
}

function UploadButton({
  disabled,
  onFiles,
  room,
}: {
  disabled: boolean;
  onFiles: (files: File[]) => void;
  room: number;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        hidden
        onChange={(e) => {
          onFiles(pickFiles(e.target.files, room));
          e.target.value = "";
        }}
      />
      <Button
        type="button"
        variant="outline"
        disabled={disabled || room <= 0}
        onClick={() => ref.current?.click()}
      >
        <ImagePlus />
        Adicionar imagens
      </Button>
    </>
  );
}

function PendingImages({
  files,
  sku,
  onChange,
}: {
  files: File[];
  sku: string;
  onChange: (files: File[]) => void;
}) {
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  return (
    <div className="admin-images">
      {files.length > 0 && (
        <ul className="admin-image-grid">
          {files.map((file, i) => (
            <li key={`${file.name}-${i}`} className={i === 0 ? "is-main" : ""}>
              <img src={urls[i]} alt={file.name} />
              {i === 0 && <span className="admin-image-tag">Principal</span>}
              <div className="admin-image-actions">
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  aria-label="Mover para a esquerda"
                  disabled={i === 0}
                  onClick={() => onChange(moveItem(files, i, -1))}
                >
                  <ArrowLeft />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  aria-label="Mover para a direita"
                  disabled={i === files.length - 1}
                  onClick={() => onChange(moveItem(files, i, 1))}
                >
                  <ArrowRight />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  aria-label={`Remover ${file.name}`}
                  onClick={() => onChange(files.filter((_, j) => j !== i))}
                >
                  <X />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="admin-images-foot">
        <UploadButton
          disabled={false}
          room={MAX_PRODUCT_IMAGES - files.length}
          onFiles={(next) => onChange([...files, ...next])}
        />
        <LibraryButton
          sku={sku}
          disabled={false}
          room={MAX_PRODUCT_IMAGES - files.length}
          onFiles={(next) => onChange([...files, ...next])}
        />
        <small className="muted">As imagens são enviadas quando o produto for criado.</small>
      </div>
    </div>
  );
}

function ImageManager({ product }: { product: AdminProduct }) {
  const client = useQueryClient();
  const upload = useServerFn(adminUploadProductImage);
  const update = useServerFn(adminUpdateProductImages);
  const [images, setImages] = useState<AdminImage[]>(product.images);
  const [busy, setBusy] = useState<string | null>(null);
  const [toRemove, setToRemove] = useState<AdminImage | null>(null);

  const refresh = () => {
    invalidateStorefront(client);
    void client.invalidateQueries({ queryKey: ["admin", "products"] });
  };

  async function addFiles(files: File[]) {
    if (!files.length) return;
    setBusy("upload");
    let current = images;
    try {
      for (const [i, file] of files.entries()) {
        setBusy(`Enviando ${i + 1} de ${files.length}…`);
        const fd = new FormData();
        fd.set("productId", String(product.id));
        fd.set("image", file);
        try {
          current = await upload({ data: fd });
          setImages(current);
        } catch (err) {
          toast.error(`${file.name}: ${errorMessage(err)}`);
        }
      }
      toast.success("Imagens atualizadas.");
      refresh();
    } finally {
      setBusy(null);
    }
  }

  async function apply(next: AdminImage[], message: string) {
    const previous = images;
    setImages(next);
    setBusy("update");
    try {
      setImages(await update({ data: { productId: product.id, paths: next.map((i) => i.path) } }));
      toast.success(message);
      refresh();
    } catch (err) {
      setImages(previous);
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const disabled = busy !== null;
  return (
    <div className="admin-images">
      {images.length === 0 && product.legacyImage && (
        <div className="admin-legacy-image">
          <img src={product.legacyImage} alt="" />
          <p className="muted">
            Imagem atual (cadastro antigo). Ao enviar uma nova imagem, ela passa a ser a principal.
          </p>
        </div>
      )}
      {images.length === 0 && !product.legacyImage && (
        <p className="admin-note">
          <PackageOpen aria-hidden="true" />
          Produto sem imagens. A vitrine mostrará “imagem indisponível”.
        </p>
      )}
      {images.length > 0 && (
        <ul className="admin-image-grid">
          {images.map((image, i) => (
            <li key={image.path} className={i === 0 ? "is-main" : ""}>
              {image.url ? (
                <img src={image.url} alt={`Imagem ${i + 1} de ${product.name}`} loading="lazy" />
              ) : (
                <span className="admin-thumb-empty">Indisponível</span>
              )}
              {i === 0 && <span className="admin-image-tag">Principal</span>}
              <div className="admin-image-actions">
                {i > 0 && (
                  <Button
                    type="button"
                    size="icon"
                    variant="secondary"
                    disabled={disabled}
                    aria-label="Definir como principal"
                    title="Definir como principal"
                    onClick={() =>
                      void apply(
                        [image, ...images.filter((x) => x.path !== image.path)],
                        "Imagem principal alterada.",
                      )
                    }
                  >
                    <Star />
                  </Button>
                )}
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  disabled={disabled || i === 0}
                  aria-label="Mover para a esquerda"
                  title="Mover para a esquerda"
                  onClick={() => void apply(moveItem(images, i, -1), "Ordem atualizada.")}
                >
                  <ArrowLeft />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  disabled={disabled || i === images.length - 1}
                  aria-label="Mover para a direita"
                  title="Mover para a direita"
                  onClick={() => void apply(moveItem(images, i, 1), "Ordem atualizada.")}
                >
                  <ArrowRight />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  disabled={disabled}
                  aria-label="Remover imagem"
                  title="Remover"
                  onClick={() => setToRemove(image)}
                >
                  <Trash2 />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="admin-images-foot">
        <UploadButton
          disabled={disabled}
          room={MAX_PRODUCT_IMAGES - images.length}
          onFiles={(files) => void addFiles(files)}
        />
        <LibraryButton
          sku={product.sku}
          disabled={disabled}
          room={MAX_PRODUCT_IMAGES - images.length}
          onFiles={(files) => void addFiles(files)}
        />
        <small className="muted" role="status">
          {busy && busy !== "update" && busy !== "upload"
            ? busy
            : `${images.length}/${MAX_PRODUCT_IMAGES} imagens`}
        </small>
      </div>
      <ConfirmDialog
        open={toRemove !== null}
        onOpenChange={(open) => {
          if (!open) setToRemove(null);
        }}
        title="Remover imagem?"
        destructive
        confirmLabel="Remover"
        onConfirm={() => {
          const target = toRemove;
          setToRemove(null);
          if (target)
            void apply(
              images.filter((x) => x.path !== target.path),
              "Imagem removida.",
            );
        }}
        description={
          <p>
            A imagem será apagada do armazenamento.{" "}
            {images[0]?.path === toRemove?.path && images.length > 1
              ? "A próxima imagem vira a principal."
              : ""}
          </p>
        }
      />
    </div>
  );
}

// -----------------------------------------------------------------------------
// Estoque
// -----------------------------------------------------------------------------

const stockHelp: Record<AdminStockType, string> = {
  entrada: "Soma ao saldo (compra, produção).",
  saida: "Subtrai do saldo (perda, uso interno).",
  ajuste: "Define o saldo final após uma contagem.",
  devolucao: "Soma ao saldo (produto devolvido).",
};

function StockPanel({
  product,
  movements,
  trackStockSaved,
}: {
  product: AdminProduct;
  movements: StockMovementView[];
  trackStockSaved: boolean;
}) {
  const client = useQueryClient();
  const adjust = useServerFn(adminAdjustStock);
  const [type, setType] = useState<AdminStockType>("entrada");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");

  const mutation = useMutation({
    mutationFn: () =>
      adjust({ data: { productId: product.id, type, quantity: Number(quantity || "0"), reason } }),
    onSuccess: (result) => {
      toast.success(`Estoque atualizado: ${result.stock} unidade(s).`);
      setQuantity("");
      setReason("");
      invalidateStorefront(client);
      void client.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  return (
    <div className="admin-stock">
      <div className="admin-stock-balance">
        <span className="muted">Saldo atual</span>
        <strong>{product.stock}</strong>
        <span className="muted">unidade(s)</span>
      </div>
      {!trackStockSaved && (
        <p className="admin-note">
          O controle de estoque está desligado: o saldo é registrado, mas não limita as vendas.
        </p>
      )}
      <div className="admin-form-grid admin-stock-form">
        <Field label="Movimentação">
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
        <Field label={type === "ajuste" ? "Saldo final" : "Quantidade"} hint={stockHelp[type]}>
          <input
            className="admin-input"
            inputMode="numeric"
            value={quantity}
            maxLength={7}
            onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ""))}
          />
        </Field>
        <Field label="Motivo" className="span-2">
          <input
            className="admin-input"
            value={reason}
            maxLength={300}
            placeholder="Ex.: compra do fornecedor, contagem mensal"
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
      </div>
      <Button
        type="button"
        variant="secondary"
        disabled={mutation.isPending || quantity === "" || reason.trim().length < 3}
        onClick={() => mutation.mutate()}
      >
        {mutation.isPending ? "Registrando…" : "Registrar movimentação"}
      </Button>

      <details className="admin-movements" open={movements.length > 0 && movements.length <= 5}>
        <summary>Histórico de movimentações ({movements.length})</summary>
        {movements.length === 0 ? (
          <p className="muted">Nenhuma movimentação registrada.</p>
        ) : (
          <ul>
            {movements.map((m) => (
              <li key={m.id}>
                <div>
                  <strong className={m.quantity > 0 ? "is-positive" : "is-negative"}>
                    {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                  </strong>
                  <span>
                    {stockTypeLabel[m.type]}
                    {m.orderNumber ? ` · ${m.orderNumber}` : ""}
                  </span>
                </div>
                <small className="muted">
                  {m.reason || "—"} · saldo {m.balanceAfter} · {formatDateTime(m.createdAt)}
                </small>
              </li>
            ))}
          </ul>
        )}
      </details>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Especificações
// -----------------------------------------------------------------------------

function SpecificationsEditor({
  value,
  error,
  onChange,
}: {
  value: Specification[];
  error?: string | undefined;
  onChange: (value: Specification[]) => void;
}) {
  const update = (index: number, patch: Partial<Specification>) =>
    onChange(value.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  return (
    <div className="admin-specs">
      {value.length === 0 && (
        <p className="muted">
          Nenhuma especificação. Ex.: Material: bambu · Área de gravação: 20 × 10 cm.
        </p>
      )}
      {value.map((spec, index) => (
        <div key={index} className="admin-spec-row">
          <input
            className="admin-input"
            aria-label={`Nome da especificação ${index + 1}`}
            placeholder="Ex.: Material"
            value={spec.label}
            maxLength={60}
            onChange={(e) => update(index, { label: e.target.value })}
          />
          <input
            className="admin-input"
            aria-label={`Valor da especificação ${index + 1}`}
            placeholder="Ex.: Bambu"
            value={spec.value}
            maxLength={200}
            onChange={(e) => update(index, { value: e.target.value })}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Mover para cima"
            disabled={index === 0}
            onClick={() => onChange(moveItem(value, index, -1))}
          >
            <ArrowLeft className="rotate-90" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remover especificação ${index + 1}`}
            onClick={() => onChange(value.filter((_, i) => i !== index))}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      {error && <span className="admin-field-error">{error}</span>}
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={value.length >= 30}
          onClick={() => onChange([...value, { label: "", value: "" }])}
        >
          <Plus />
          Adicionar especificação
        </Button>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Biblioteca de fotos da loja (public/catalogo)
// -----------------------------------------------------------------------------

function LibraryButton({
  sku,
  disabled,
  room,
  onFiles,
}: {
  sku: string;
  disabled: boolean;
  room: number;
  onFiles: (files: File[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const suggested = suggestedImages(sku.trim());
  const others = imageLibrary.filter((img) => !suggested.includes(img));

  const toggle = (file: string) =>
    setSelected((cur) =>
      cur.includes(file)
        ? cur.filter((f) => f !== file)
        : cur.length >= room
          ? cur
          : [...cur, file],
    );

  async function confirm() {
    setBusy(true);
    try {
      const images = selected
        .map((file) => imageLibrary.find((img) => img.file === file))
        .filter((img): img is LibraryImage => !!img);
      const files = await Promise.all(images.map(libraryFile));
      onFiles(files);
      setOpen(false);
      setSelected([]);
    } catch (err) {
      toast.error(errorMessage(err, "Não foi possível abrir as fotos da biblioteca."));
    } finally {
      setBusy(false);
    }
  }

  const grid = (list: LibraryImage[]) => (
    <ul className="admin-library-grid">
      {list.map((img) => {
        const checked = selected.includes(img.file);
        return (
          <li key={img.file}>
            <button
              type="button"
              className={checked ? "is-selected" : ""}
              aria-pressed={checked}
              onClick={() => toggle(img.file)}
              title={img.title}
            >
              <img src={libraryUrl(img.file)} alt={img.title} loading="lazy" />
              {checked && (
                <span className="admin-library-check">
                  <Check />
                </span>
              )}
              {img.main && img.skus[0] === sku.trim() && (
                <span className="admin-image-tag">Sugerida como principal</span>
              )}
            </button>
            <small>
              {img.title}
              {img.note ? ` · ${img.note}` : ""}
            </small>
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={disabled || room <= 0}
        onClick={() => setOpen(true)}
      >
        <Images />
        Fotos da loja
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
      >
        <DialogContent className="admin-dialog admin-library-dialog">
          <DialogHeader>
            <DialogTitle>Fotos da loja</DialogTitle>
            <DialogDescription>
              Fotos reais da pasta “imagem produtos”. Selecione até {room} e elas serão enviadas
              para este produto na ordem escolhida.
            </DialogDescription>
          </DialogHeader>
          {suggested.length > 0 && (
            <>
              <h3 className="admin-library-heading">Sugeridas para {sku}</h3>
              {grid(suggested)}
            </>
          )}
          <h3 className="admin-library-heading">
            {suggested.length ? "Outras fotos" : "Todas as fotos"}
          </h3>
          {grid(others)}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={busy || selected.length === 0}
              onClick={() => void confirm()}
            >
              {busy ? "Preparando…" : `Adicionar ${selected.length || ""} foto(s)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
