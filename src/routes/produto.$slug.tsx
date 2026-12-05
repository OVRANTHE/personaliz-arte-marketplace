import { useEffect, useMemo } from "react";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Check, ChevronRight, Clock, CreditCard, PackageCheck, QrCode, Ruler } from "lucide-react";
import { toast } from "sonner";
import { StoreShell } from "@/components/store/store-shell";
import { ProductCard } from "@/components/store/product-card";
import { ProductGallery } from "@/components/store/product-gallery";
import { PersonalizationForm, type AddMode } from "@/components/personalization";
import { catalogQuery, productQuery, storeInfoQuery } from "@/lib/catalog-query";
import { cartActions } from "@/lib/cart-store";
import { track } from "@/lib/analytics";
import { money, productPrice, stockLabel, type CartItem } from "@/lib/catalog";
import { friendlyError } from "@/lib/error-message";

export const Route = createFileRoute("/produto/$slug")({
  loader: async ({ context, params }) => {
    const [product] = await Promise.all([
      context.queryClient.ensureQueryData(productQuery(params.slug)),
      context.queryClient.ensureQueryData(catalogQuery),
    ]);
    if (!product) throw notFound();
    return {
      name: product.name,
      description: product.description,
      image: product.image,
      price: product.price,
    };
  },
  head: ({ loaderData }) => {
    const title = loaderData
      ? `${loaderData.name} personalizado | PersonalizArte`
      : "Produto | PersonalizArte";
    const description = loaderData
      ? `${loaderData.description} ${loaderData.price !== null ? `A partir de ${money(loaderData.price)}.` : ""} Personalize com texto, áudio ou imagem de referência.`.trim()
      : "Produto personalizado PersonalizArte.";
    return {
      meta: [
        { title },
        { name: "description", content: description.slice(0, 300) },
        { property: "og:title", content: title },
        { property: "og:description", content: description.slice(0, 300) },
        { property: "og:type", content: "product" },
        ...(loaderData?.image && /^https?:\/\//.test(loaderData.image)
          ? [{ property: "og:image", content: loaderData.image }]
          : []),
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  component: ProductPage,
});

function ProductPage() {
  const { slug } = Route.useParams();
  const navigate = useNavigate();
  const { data: product } = useSuspenseQuery(productQuery(slug));
  const { data: products } = useSuspenseQuery(catalogQuery);
  const storeInfo = useQuery(storeInfoQuery);
  const productionDays = storeInfo.data?.productionDays ?? null;
  const images = useMemo(
    () => (product ? [product.image, ...(product.gallery ?? [])].filter(Boolean) : []),
    [product],
  );
  const productId = product?.id ?? null;
  useEffect(() => {
    if (productId != null) track("product_view", { productId });
  }, [productId]);
  if (!product) return null;

  const stock = stockLabel(product);
  const onSale =
    product.compareAtPrice != null &&
    product.price != null &&
    product.compareAtPrice > product.price;
  const related = products
    .filter((p) => p.category === product.category && p.id !== product.id)
    .slice(0, 4);

  const handleAdd = (item: CartItem, mode: AddMode) => {
    try {
      cartActions.add(item);
    } catch (err) {
      toast.error(friendlyError(err, "Não foi possível adicionar ao carrinho."));
      return;
    }
    if (mode === "buy") {
      void navigate({ to: "/checkout" });
      return;
    }
    toast.success("Produto adicionado ao carrinho", {
      action: { label: "Finalizar compra", onClick: () => void navigate({ to: "/checkout" }) },
    });
  };

  return (
    <StoreShell>
      <div className="store-container product-page">
        <nav className="breadcrumb" aria-label="Você está em">
          <Link to="/">Início</Link>
          <ChevronRight size={13} />
          <Link to="/catalogo" search={{ categoria: product.category }}>
            {product.category}
          </Link>
          <ChevronRight size={13} />
          <span aria-current="page">{product.name}</span>
        </nav>
        <div className="product-page-grid">
          <ProductGallery images={images} name={product.name} />
          <div className="product-detail">
            <span className="product-category">{product.category}</span>
            <h1>{product.name}</h1>
            <div className="product-detail-price">
              {onSale && <s>{money(product.compareAtPrice ?? 0)}</s>}
              <strong>{productPrice(product.price)}</strong>
              {product.price !== null && <span>no PIX ou cartão de crédito</span>}
            </div>
            <p className={`stock-pill stock-${stock.tone}`}>{stock.text}</p>
            <p className="production-time">
              <Clock size={15} aria-hidden="true" />
              {productionDays != null
                ? `Prazo de produção: até ${productionDays} dia(s) após a aprovação da arte`
                : "Prazo de produção confirmado pela loja junto com a aprovação da arte"}
            </p>
            <p className="product-detail-description">{product.description}</p>
            {(product.dimensions ||
              product.capacity ||
              (product.specifications?.length ?? 0) > 0) && (
              <ul className="product-specs">
                {product.dimensions && (
                  <li>
                    <Ruler size={15} />
                    Dimensões: {product.dimensions}
                  </li>
                )}
                {product.capacity && (
                  <li>
                    <PackageCheck size={15} />
                    Capacidade: {product.capacity}
                  </li>
                )}
                {product.specifications?.map((spec) => (
                  <li key={spec.label}>
                    <Check size={15} />
                    {spec.label}: {spec.value}
                  </li>
                ))}
              </ul>
            )}
            <div className="product-pay-hints">
              <span>
                <QrCode size={15} />
                PIX com aprovação imediata
              </span>
              <span>
                <CreditCard size={15} />
                Cartão de crédito com parcelamento
              </span>
            </div>
            <PersonalizationForm key={product.id} product={product} onAdd={handleAdd} />
          </div>
        </div>
        {related.length > 0 && (
          <section className="store-section">
            <div className="section-heading">
              <div>
                <h2>Combina com você</h2>
                <p>Outros produtos de {product.category.toLowerCase()}.</p>
              </div>
            </div>
            <div className="product-grid">
              {related.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </section>
        )}
      </div>
    </StoreShell>
  );
}
