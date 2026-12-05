import { useEffect, useMemo, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  ChevronRight,
  Clock,
  CreditCard,
  Gift,
  Flame,
  MessageCircle,
  PenTool,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { bestSellersQuery, catalogQuery, storeInfoQuery } from "@/lib/catalog-query";
import {
  fallbackImage,
  filterProducts,
  heroProducts,
  money,
  productPrice,
  productSlug,
  sortProducts,
  type ProductSort,
} from "@/lib/catalog";
import { StoreShell, WhatsAppButton, chatLink } from "./store/store-shell";
import { HeroCarousel, type HeroSlide } from "./store/hero-photo";
import { ProductCard } from "./store/product-card";
import { SafeImage } from "./store/safe-image";

type Page = "home" | "catalog" | "about" | "contact";

/**
 * Prova social do hero. Preencha SOMENTE com números reais e verificáveis
 * (ex.: média do Google/Instagram): { rating: 4.9, customers: 500 }.
 * Enquanto estiver null, o selo mostra um compromisso verdadeiro da loja em
 * vez de uma avaliação.
 */
const HERO_RATING: { rating: number; customers: number } | null = null;

/** Selo de avaliação: aparece só quando HERO_RATING tiver números reais. */
function HeroRating() {
  if (!HERO_RATING) return null;
  const rating = HERO_RATING.rating.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return (
    <p className="hero-trust">
      <span className="hero-trust-stars" aria-hidden="true">
        {Array.from({ length: 5 }, (_, i) => (
          <Star key={i} />
        ))}
      </span>
      <span>
        <strong>{rating}/5</strong> por mais de {HERO_RATING.customers.toLocaleString("pt-BR")}{" "}
        clientes
      </span>
    </p>
  );
}

const heroTrustItems = [
  { Icon: ShieldCheck, text: "Compra segura" },
  { Icon: CreditCard, text: "PIX ou cartão" },
  { Icon: PenTool, text: "Arte aprovada antes de produzir" },
];

function HeroTrustRow() {
  return (
    <ul className="hero-trust-row">
      {heroTrustItems.map(({ Icon, text }) => (
        <li key={text}>
          <Icon aria-hidden="true" />
          {text}
        </li>
      ))}
    </ul>
  );
}

function About({ full = false }: { full?: boolean }) {
  return (
    <section className={`store-section ${full ? "about-page" : ""}`}>
      <div className="store-container about-inner">
        <SafeImage
          src="/sobre/canecas-personalizadas.jpg"
          alt="Canecas de chope personalizadas com nomes e escudos de time"
        />
        <div>
          <span className="eyebrow">Cada detalhe tem uma história</span>
          <h2>
            Mais do que presentes.
            <br />
            Um jeito de demonstrar carinho.
          </h2>
          <p>
            Na PersonalizArte, uma ideia se transforma em um presente cheio de significado. Criamos
            peças personalizadas para celebrar pessoas, guardar lembranças e tornar os momentos
            ainda mais especiais.
          </p>
          <p>
            De um nome a uma foto, de uma frase a uma identidade visual: o seu toque faz toda a
            diferença. Vamos criar algo único juntos?
          </p>
          {full ? (
            <WhatsAppButton />
          ) : (
            <Button asChild variant="outline">
              <Link to="/sobre">
                Conheça a PersonalizArte
                <ArrowRight />
              </Link>
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

function CatalogSection({
  page,
  initialCategory,
  initialSearch,
}: {
  page: Page;
  initialCategory: string;
  initialSearch: string;
}) {
  const { data: products } = useSuspenseQuery(catalogQuery);
  const navigate = useNavigate();
  const availableCategories = useMemo(
    () => [...new Set(products.map((p) => p.category))],
    [products],
  );
  const [search, setSearch] = useState(initialSearch);
  const [sort, setSort] = useState<ProductSort>("featured");
  useEffect(() => setSearch(initialSearch), [initialSearch]);
  const category = initialCategory;
  const searching = search.trim().length > 0;
  const list = useMemo(() => {
    const found = filterProducts(search, category, products);
    // Com busca, "featured" mantém a ordem por relevância vinda do filtro.
    return searching && sort === "featured" ? found : sortProducts(found, sort);
  }, [search, searching, category, sort, products]);
  const applyCategory = (c: string) => {
    void navigate({ to: "/catalogo", search: { categoria: c, busca: search.trim() || undefined } });
  };
  return (
    <section className="store-section" id="catalogo">
      <div className="store-container">
        <div className="section-heading">
          <div>
            <h2>
              {page === "catalog"
                ? category === "Todos"
                  ? "Nosso catálogo"
                  : category
                : "Encontre o seu presente"}
            </h2>
            <p>Uma ideia sua. Um toque nosso. Infinitas possibilidades.</p>
          </div>
          <span className="result-count">
            {list.length} produto{list.length === 1 ? "" : "s"}
          </span>
        </div>
        <div className="catalog-tools">
          <div className="search-field">
            <input
              aria-label="Buscar no catálogo"
              placeholder="Buscar por produto, presente ou inspiração..."
              value={search}
              maxLength={80}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Search />
          </div>
          <select
            aria-label="Ordenar produtos"
            value={sort}
            onChange={(e) => setSort(e.target.value as ProductSort)}
          >
            <option value="featured">
              {searching ? "Ordenar: relevância" : "Ordenar: destaques"}
            </option>
            <option value="lowest">Menor preço</option>
            <option value="highest">Maior preço</option>
            <option value="name">Nome: A a Z</option>
          </select>
        </div>
        <div className="filter-tabs">
          {["Todos", ...availableCategories].map((c) => (
            <Button
              variant="outline"
              className={category === c ? "active" : ""}
              size="sm"
              key={c}
              onClick={() => applyCategory(c)}
            >
              {c}
            </Button>
          ))}
        </div>
        {list.length ? (
          <div className="product-grid">
            {list.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        ) : (
          <div className="empty-results">
            <Search className="mx-auto text-muted-foreground" />
            <h3 className="font-semibold mt-4">Nenhum produto encontrado</h3>
            <p className="text-sm text-muted-foreground my-3">
              Tente outra palavra ou explore uma nova categoria.
            </p>
            <Button
              variant="outline"
              onClick={() => {
                setSearch("");
                applyCategory("Todos");
              }}
            >
              Ver todos os produtos
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Benefícios da loja com dados reais de store_settings. Sem configuração, cada
 * item cai num texto genérico verdadeiro (nunca um prazo, frete ou parcela inventado).
 */
type BenefitDetails = {
  heading: string;
  steps: string[];
  link?: { to: "/catalogo" | "/cliente/pedidos"; label: string };
};

type Benefit = {
  Icon: typeof Truck;
  title: string;
  text: string;
  details: BenefitDetails;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "60" → "1 hora", "90" → "1 hora e 30 minutos", "45" → "45 minutos". */
function formatMinutes(total: number) {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return plural(minutes, "minuto", "minutos");
  if (minutes === 0) return plural(hours, "hora", "horas");
  return `${plural(hours, "hora", "horas")} e ${plural(minutes, "minuto", "minutos")}`;
}

/**
 * Benefícios da loja com dados reais de store_settings, e o "como funciona"
 * de cada um. Sem configuração, cada item cai num texto genérico verdadeiro
 * (nunca um prazo, frete ou parcela inventado).
 */
function useBenefits(): Benefit[] {
  const { data: info } = useSuspenseQuery(storeInfoQuery);
  const flat = info.shippingFlatRate != null ? money(info.shippingFlatRate) : null;
  const shippingTitle =
    info.freeShippingMin != null
      ? `Frete grátis acima de ${money(info.freeShippingMin)}`
      : flat
        ? `Frete fixo de ${flat}`
        : "Entrega ou retirada";
  const deliveryStep =
    info.freeShippingMin != null
      ? `Entrega: frete grátis em compras acima de ${money(info.freeShippingMin)}${
          flat ? `; abaixo disso, frete fixo de ${flat}` : ""
        }.`
      : flat
        ? `Entrega: frete fixo de ${flat}, já somado no resumo do pedido.`
        : "Entrega: o valor do frete aparece no resumo do pedido, antes de você pagar.";
  const days = info.productionDays;
  const installments = info.maxInstallments;

  return [
    {
      Icon: Truck,
      title: shippingTitle,
      text:
        info.pickupEnabled === true
          ? "Ou retire com a gente, sem custo"
          : "Opções de entrega no fechamento",
      details: {
        heading: "Como funciona a entrega",
        steps: [
          info.pickupEnabled === true
            ? "No fechamento do pedido, escolha entre receber no seu endereço ou retirar com a gente."
            : "No fechamento do pedido, informe o endereço de entrega.",
          deliveryStep,
          ...(info.pickupEnabled === true
            ? [
                `Retirada: sem custo de frete.${
                  info.pickupInstructions ? ` ${info.pickupInstructions}` : ""
                }`,
              ]
            : []),
          "O envio acontece quando a peça fica pronta, e você acompanha cada etapa do pedido na sua conta.",
        ],
        link: { to: "/cliente/pedidos", label: "Acompanhar meus pedidos" },
      },
    },
    {
      Icon: Clock,
      title:
        days != null
          ? `Produção em até ${plural(days, "dia", "dias")}`
          : "Arte aprovada antes de produzir",
      text: days != null ? "Contados após a aprovação da arte" : "Prazo combinado na aprovação",
      details: {
        heading: "Como funciona a personalização",
        steps: [
          "Escolha o produto e marque na foto o lugar onde quer a personalização.",
          "Conte sua ideia por texto, grave um áudio ou envie imagens de referência.",
          "A loja confere a sua arte antes de começar a produção e entra em contato se precisar de algum ajuste.",
          days != null
            ? `A produção leva até ${plural(days, "dia", "dias")}, contados a partir da aprovação da arte.`
            : "O prazo de produção é confirmado junto com a aprovação da arte.",
        ],
        link: { to: "/catalogo", label: "Escolher um produto" },
      },
    },
    {
      Icon: QrCode,
      title: "PIX com aprovação na hora",
      text: "QR Code e copia e cola",
      details: {
        heading: "Como funciona o pagamento por PIX",
        steps: [
          "No fechamento do pedido, escolha PIX: aparece um QR Code e um código copia e cola.",
          "Pague pelo app do seu banco. Assim que o Mercado Pago confirma, o pedido é atualizado sozinho.",
          info.reservationMinutes != null
            ? `Seus itens ficam reservados por ${formatMinutes(info.reservationMinutes)} enquanto o pagamento não é feito.`
            : "Seus itens ficam reservados por um tempo enquanto o pagamento não é feito.",
          "Se o prazo passar, é só montar o pedido de novo.",
        ],
      },
    },
    {
      Icon: CreditCard,
      title:
        installments != null && installments > 1
          ? `Até ${installments}x no cartão`
          : "Cartão de crédito ou débito",
      text: "Pagamento seguro Mercado Pago",
      details: {
        heading: "Como funciona o pagamento com cartão",
        steps: [
          "Pague com cartão de crédito ou débito no formulário seguro do Mercado Pago.",
          ...(installments != null && installments > 1
            ? [
                `No crédito, dá para parcelar em até ${installments}x. As condições de cada parcela aparecem antes de você confirmar.`,
              ]
            : []),
          "Os dados do cartão vão direto para o Mercado Pago: a PersonalizArte não recebe nem guarda o número do seu cartão.",
          "Às vezes o Mercado Pago deixa o pagamento em análise. Nesse caso, o resultado sai em até 2 dias úteis e o pedido é atualizado sozinho.",
        ],
      },
    },
  ];
}

/** Card de benefício que abre o "como funciona" ao ser clicado. */
function BenefitCard({ benefit }: { benefit: Benefit }) {
  const { Icon, title, text, details } = benefit;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" className="benefit" aria-haspopup="dialog">
          <span className="benefit-icon" aria-hidden="true">
            <Icon />
          </span>
          <span className="benefit-text">
            <strong>{title}</strong>
            <small>{text}</small>
          </span>
          <span className="benefit-more" aria-hidden="true">
            <ChevronRight />
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent className="benefit-dialog">
        <DialogHeader>
          <span className="benefit-icon" aria-hidden="true">
            <Icon />
          </span>
          <DialogTitle>{details.heading}</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>
        <ol className="benefit-steps">
          {details.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <DialogFooter className="benefit-dialog-footer">
          <DialogClose asChild>
            <Button variant="outline">Entendi</Button>
          </DialogClose>
          {details.link && (
            <DialogClose asChild>
              <Button asChild>
                <Link
                  to={details.link.to}
                  search={details.link.to === "/catalogo" ? { categoria: "Todos" } : {}}
                >
                  {details.link.label}
                  <ArrowRight />
                </Link>
              </Button>
            </DialogClose>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Home() {
  const { data: products } = useSuspenseQuery(catalogQuery);
  const benefits = useBenefits();
  const { data: bestSellerIds } = useSuspenseQuery(bestSellersQuery);
  const heroSlides = useMemo<HeroSlide[]>(
    () =>
      heroProducts(products, bestSellerIds).map(({ product, bestSeller }) => ({
        src: product.image,
        alt: product.name,
        product: {
          slug: productSlug(product),
          name: product.name,
          price: productPrice(product.price),
          bestSeller,
        },
      })),
    [products, bestSellerIds],
  );
  const availableCategories = useMemo(
    () => [...new Set(products.map((p) => p.category))],
    [products],
  );
  const featured = products.filter((p) => p.featured);
  // Completa a vitrine com outros produtos até fechar fileiras de 4, para não
  // sobrar espaço vazio quando poucos produtos estão marcados como destaque.
  const rowTarget = featured.length > 4 ? 8 : 4;
  const highlights = [...featured, ...products.filter((p) => !p.featured)].slice(
    0,
    Math.max(rowTarget, featured.length),
  );
  return (
    <>
      <section className="hero">
        <div className="hero-media">
          <HeroCarousel slides={heroSlides} />
        </div>
        <div className="store-container hero-content">
          <span className="hero-pill">
            <Sparkles size={16} aria-hidden="true" />
            Personalizados com carinho
          </span>
          <h1>
            Presenteie com <span>personalidade!</span>
          </h1>
          <p>
            Escolha o produto, conte sua ideia por texto, áudio ou imagem de referência e pague com
            PIX ou cartão.
          </p>
          <div className="hero-buttons">
            <Button asChild size="store">
              <Link to="/catalogo" search={{ categoria: "Todos" }}>
                Explorar catálogo
                <ArrowRight />
              </Link>
            </Button>
            {highlights.length > 0 && (
              <Button asChild variant="outline" size="store">
                <a href="#destaques">
                  <Gift />
                  Ver destaques
                </a>
              </Button>
            )}
          </div>
          <HeroRating />
          <HeroTrustRow />
        </div>
      </section>
      <section className="benefits">
        <div className="store-container benefit-grid">
          {benefits.map((benefit) => (
            <BenefitCard key={benefit.title} benefit={benefit} />
          ))}
        </div>
      </section>
      <section className="store-section">
        <div className="store-container">
          <div className="category-showcase">
            <div className="category-intro">
              <h2>
                Explore nossas <span>categorias</span>
              </h2>
              <svg className="title-swash" viewBox="0 0 200 14" aria-hidden="true">
                <path d="M2 10 C 50 2, 120 2, 198 8" />
              </svg>
              <Link className="section-link" to="/catalogo" search={{ categoria: "Todos" }}>
                Ver todas as categorias
                <ArrowRight size={14} />
              </Link>
            </div>
            <div className="category-grid">
              {availableCategories.map((c) => (
                <Button asChild variant="category" key={c}>
                  <Link to="/catalogo" search={{ categoria: c }}>
                    <SafeImage
                      src={
                        products.find((p) => p.category === c && p.image)?.image ?? fallbackImage
                      }
                      alt={c}
                      className="category-image"
                    />
                    <span className="category-label">
                      {c}
                      <span className="category-chevron" aria-hidden="true">
                        <ChevronRight size={14} />
                      </span>
                    </span>
                  </Link>
                </Button>
              ))}
            </div>
          </div>
        </div>
      </section>
      {highlights.length > 0 && (
        <section className="featured-section" id="destaques">
          <div className="store-container">
            <div className="section-heading">
              <div>
                <h2 className="title-with-icon">
                  <Flame aria-hidden="true" />
                  <span>
                    Produtos em <span className="title-accent">destaque</span>
                  </span>
                </h2>
                <p>Os queridinhos da PersonalizArte, prontos para personalizar.</p>
              </div>
              <Button asChild variant="outline" className="pill-link">
                <Link to="/catalogo" search={{ categoria: "Todos" }}>
                  Ver mais produtos
                  <ArrowRight />
                </Link>
              </Button>
            </div>
            <div className="product-grid">
              {highlights.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
            {products.length > highlights.length && (
              <div className="featured-more">
                <Button asChild variant="outline" size="store">
                  <Link to="/catalogo" search={{ categoria: "Todos" }}>
                    Ver todos os {products.length} produtos
                    <ArrowRight />
                  </Link>
                </Button>
              </div>
            )}
          </div>
        </section>
      )}
    </>
  );
}

function CustomBand() {
  return (
    <section className="custom-band">
      <div className="store-container custom-inner">
        <div className="custom-title">
          <Gift />
          <div>
            <h2>Tem uma ideia especial em mente?</h2>
            <p>Conte para a gente. Vamos dar vida ao seu próximo presente.</p>
          </div>
        </div>
        <WhatsAppButton outline>
          Vamos criar juntos
          <ArrowRight />
        </WhatsAppButton>
      </div>
    </section>
  );
}

export function Storefront({
  page = "home",
  initialCategory = "Todos",
  initialSearch = "",
}: {
  page?: Page;
  initialCategory?: string;
  initialSearch?: string;
}) {
  return (
    <StoreShell search={initialSearch}>
      {page === "home" && <Home />}
      {page === "catalog" && (
        <CatalogSection
          page={page}
          initialCategory={initialCategory}
          initialSearch={initialSearch}
        />
      )}
      {(page === "home" || page === "catalog") && <CustomBand />}
      {page === "home" && <About />}
      {page === "about" && (
        <>
          <div className="store-container content-heading">
            <span className="eyebrow">Nossa essência</span>
            <h1>Sobre a PersonalizArte</h1>
            <p>Ideias que viram presentes. Presentes que viram lembranças.</p>
          </div>
          <About full />
        </>
      )}
      {page === "contact" && (
        <>
          <div className="store-container content-heading">
            <span className="eyebrow">Estamos por aqui</span>
            <h1>Vamos criar algo especial?</h1>
          </div>
          <section className="store-container contact-main">
            <h2>Converse com a PersonalizArte</h2>
            <p>
              Quer tirar uma dúvida, pedir um orçamento para empresas ou acompanhar um pedido? Fale
              com a gente pelo WhatsApp para combinar a personalização, os prazos e os detalhes do
              seu presente.
            </p>
            <a className="footer-contact" href={chatLink} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={20} />
              (12) 99113-0311
            </a>
            <WhatsAppButton>Iniciar conversa</WhatsAppButton>
            <p className="mt-6">Tábuas, copos e garrafas personalizados para pessoas e empresas.</p>
          </section>
        </>
      )}
    </StoreShell>
  );
}
