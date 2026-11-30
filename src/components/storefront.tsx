import { useEffect, useMemo, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  CreditCard,
  Gift,
  MessageCircle,
  PackageCheck,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { catalogQuery } from "@/lib/catalog-query";
import { fallbackImage, filterProducts, sortProducts, type ProductSort } from "@/lib/catalog";
import { StoreShell, WhatsAppButton, chatLink } from "./store/store-shell";
import { HeroPhoto } from "./store/hero-photo";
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

function HeroTrust() {
  if (HERO_RATING) {
    const rating = HERO_RATING.rating.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
    return (
      <p className="hero-trust">
        <span className="hero-trust-stars" aria-hidden="true">
          {Array.from({ length: 5 }, (_, i) => (
            <Star key={i} />
          ))}
        </span>
        <span>
          <strong>{rating}/5</strong> por mais de{" "}
          {HERO_RATING.customers.toLocaleString("pt-BR")} clientes
        </span>
      </p>
    );
  }
  return (
    <p className="hero-trust">
      <span className="hero-trust-icon" aria-hidden="true">
        <ShieldCheck />
      </span>
      <span>
        <strong>Arte conferida pela loja</strong> antes da produção
      </span>
    </p>
  );
}

function About({ full = false }: { full?: boolean }) {
  return (
    <section className={`store-section ${full ? "about-page" : ""}`}>
      <div className="store-container about-inner">
        <SafeImage src="/sobre/canecas-personalizadas.jpg" alt="Canecas de chope personalizadas com nomes e escudos de time" />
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
  const list = useMemo(
    () => sortProducts(filterProducts(search, category, products), sort),
    [search, category, sort, products],
  );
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
            <option value="featured">Ordenar: destaques</option>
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

function Home() {
  const { data: products } = useSuspenseQuery(catalogQuery);
  const availableCategories = useMemo(
    () => [...new Set(products.map((p) => p.category))],
    [products],
  );
  const featured = products.filter((p) => p.featured);
  return (
    <>
      <section className="hero">
        <div className="hero-media">
          <HeroPhoto src="/hero/tabua-kit-churrasco-silvio.jpg" />
          <div className="hero-float-card">
            <span className="hero-float-icon" aria-hidden="true">
              <Zap />
            </span>
            <strong>Personalização a laser incluída</strong>
          </div>
        </div>
        <div className="store-container hero-content">
          <span className="eyebrow">
            <Sparkles size={14} />
            PersonalizArte · Presentes personalizados
          </span>
          <h1>
            Presentes únicos.
            <br />
            Feitos <span>para você.</span>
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
            <WhatsAppButton outline>Fale com a gente</WhatsAppButton>
          </div>
          <HeroTrust />
          <div className="hero-brand">Para quem você ama. Para a sua empresa. Para você.</div>
        </div>
      </section>
      <section className="benefits">
        <div className="store-container benefit-grid">
          {[
            { Icon: Sparkles, title: "Feito do seu jeito", text: "Texto, áudio e referências" },
            { Icon: QrCode, title: "PIX com aprovação na hora", text: "QR Code e copia e cola" },
            { Icon: CreditCard, title: "Cartão de crédito", text: "Pagamento seguro Mercado Pago" },
            {
              Icon: PackageCheck,
              title: "Acompanhe seu pedido",
              text: "Status atualizado em tempo real",
            },
          ].map(({ Icon, title, text }) => (
            <div className="benefit" key={title}>
              <span className="benefit-icon" aria-hidden="true">
                <Icon />
              </span>
              <div>
                <strong>{title}</strong>
                <small>{text}</small>
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="store-section">
        <div className="store-container">
          <div className="section-heading">
            <div>
              <h2>O que vamos personalizar?</h2>
              <p>Encontre a inspiração para o seu próximo presente.</p>
            </div>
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
                    src={products.find((p) => p.category === c && p.image)?.image ?? fallbackImage}
                    alt={c}
                    className="category-image"
                  />
                  <span className="category-label">
                    {c}
                    <ArrowRight size={13} />
                  </span>
                </Link>
              </Button>
            ))}
          </div>
        </div>
      </section>
      {featured.length > 0 && (
        <section className="featured-section">
          <div className="store-container">
            <div className="section-heading">
              <div>
                <span className="eyebrow mb-2">Os queridinhos da PersonalizArte</span>
                <h2>Pequenos presentes, grandes sorrisos</h2>
                <p>Uma seleção especial para se apaixonar.</p>
              </div>
              <Link className="section-link" to="/catalogo" search={{ categoria: "Todos" }}>
                Ver todos os produtos
                <ArrowRight size={14} />
              </Link>
            </div>
            <div className="product-grid">
              {featured.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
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
        <WhatsAppButton>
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
      {(page === "home" || page === "catalog") && (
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
