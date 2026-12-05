import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  ArrowRight,
  ChevronDown,
  Gift,
  Headset,
  Instagram,
  Menu,
  MessageCircle,
  Search,
  ShoppingBag,
  Truck,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { catalogQuery, storeInfoQuery } from "@/lib/catalog-query";
import { useCart } from "@/lib/cart-store";
import {
  cartCount,
  filterProducts,
  money,
  productPrice,
  productSlug,
  whatsappUrl,
  type Product,
} from "@/lib/catalog";
import { SafeImage } from "./safe-image";
import { CartDrawerBody } from "./cart-contents";

export const chatLink = whatsappUrl(
  "Olá! Gostaria de saber mais sobre os produtos da PersonalizArte.",
);

export function Brand() {
  return (
    <Link to="/" className="brand" aria-label="PersonalizArte, início">
      <Gift className="brand-icon" strokeWidth={1.7} />
      <div>
        <div className="brand-name">
          Personaliz<span>Arte</span>
        </div>
        <span className="brand-tagline">Feito para ser especial</span>
      </div>
    </Link>
  );
}

export function WhatsAppButton({
  children = "Fale pelo WhatsApp",
  outline = false,
}: {
  children?: ReactNode;
  outline?: boolean;
}) {
  return (
    <Button asChild variant={outline ? "outline" : "whatsapp"} size="store">
      <a href={chatLink} target="_blank" rel="noopener noreferrer">
        <MessageCircle />
        {children}
      </a>
    </Button>
  );
}

function useStoreCategories() {
  const { data: products = [] } = useQuery(catalogQuery);
  // O servidor renderiza o menu antes de o catálogo chegar; no navegador ele já
  // pode estar em cache. Mostrar as categorias só após a montagem mantém o HTML
  // idêntico na hidratação (evita o erro "Hydration failed").
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return useMemo(
    () => (mounted ? [...new Set(products.map((p) => p.category))] : []),
    [mounted, products],
  );
}

const SUGGESTION_LIMIT = 6;

/**
 * Busca do cabeçalho com sugestões: a partir de 2 letras mostra os produtos
 * mais relevantes (mesma busca do catálogo, com plural e erro de digitação).
 * Enter abre o produto destacado ou a lista completa no catálogo.
 */
function HeaderSearch({ initial = "", onNavigate }: { initial?: string; onNavigate?: () => void }) {
  const navigate = useNavigate();
  const { data: products = [] } = useQuery(catalogQuery);
  const [value, setValue] = useState(initial);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  useEffect(() => setValue(initial), [initial]);

  const query = value.trim();
  const results = useMemo(
    () => (query.length >= 2 ? filterProducts(query, "Todos", products) : []),
    [query, products],
  );
  const suggestions = results.slice(0, SUGGESTION_LIMIT);
  const showList = open && query.length >= 2;

  const close = () => {
    setOpen(false);
    setActive(-1);
  };
  const goToCatalog = () => {
    close();
    onNavigate?.();
    void navigate({ to: "/catalogo", search: { categoria: "Todos", busca: query || undefined } });
  };
  const goToProduct = (product: Product) => {
    close();
    onNavigate?.();
    void navigate({ to: "/produto/$slug", params: { slug: productSlug(product) } });
  };

  return (
    <form
      className="search-field search-autocomplete"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const picked = active >= 0 ? suggestions[active] : undefined;
        if (picked) goToProduct(picked);
        else goToCatalog();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close();
      }}
    >
      <input
        aria-label="Pesquisar produtos"
        placeholder="Buscar produtos..."
        value={value}
        maxLength={80}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setValue(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") return close();
          if (!showList || suggestions.length === 0) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => (i + 1) % suggestions.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
          }
        }}
      />
      <button type="submit" className="search-submit" aria-label="Buscar">
        <Search />
      </button>
      {showList && (
        <div className="search-suggestions" onMouseDown={(e) => e.preventDefault()}>
          {suggestions.length > 0 ? (
            <ul id={listId} role="listbox" aria-label="Sugestões de produtos">
              {suggestions.map((p, i) => (
                <li
                  key={p.id}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={i === active ? "is-active" : undefined}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => goToProduct(p)}
                >
                  <SafeImage
                    src={p.image}
                    alt=""
                    className="search-suggestion-photo"
                    width={48}
                    height={48}
                  />
                  <span className="search-suggestion-text">
                    <strong>{p.name}</strong>
                    <small>{p.category}</small>
                  </span>
                  <span className="search-suggestion-price">{productPrice(p.price)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="search-suggestions-empty">Nenhum produto encontrado para “{query}”.</p>
          )}
          {results.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              className="search-suggestions-all"
              onClick={goToCatalog}
            >
              Ver {results.length === 1 ? "o resultado" : `todos os ${results.length} resultados`}
              <ArrowRight />
            </Button>
          )}
        </div>
      )}
    </form>
  );
}

function CartButton() {
  const { data: products = [] } = useQuery(catalogQuery);
  const cart = useCart();
  const [open, setOpen] = useState(false);
  const count = cartCount(cart.items);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          className="cart-trigger"
          aria-label={`Abrir carrinho, ${count} itens`}
        >
          <ShoppingBag size={22} />
          <span className="cart-count">{count}</span>
          <span>Meu carrinho</span>
        </Button>
      </SheetTrigger>
      <SheetContent className="cart-sheet">
        <SheetTitle>
          Meu carrinho <span className="text-muted-foreground">({count})</span>
        </SheetTitle>
        <SheetDescription>Um presente especial começa aqui.</SheetDescription>
        <CartDrawerBody products={products} onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}

function Footer({ categories }: { categories: string[] }) {
  return (
    <footer className="store-footer">
      <div className="store-container">
        <div className="footer-grid">
          <div>
            <Brand />
            <p>
              Presentes com personalidade.
              <br />
              Detalhes feitos para celebrar as pessoas e os momentos que importam.
            </p>
          </div>
          <div>
            <h3>Explore o catálogo</h3>
            <div className="footer-links">
              {categories.map((c) => (
                <Link key={c} to="/catalogo" search={{ categoria: c }}>
                  {c}
                </Link>
              ))}
              <Link to="/catalogo" search={{ categoria: "Todos" }}>
                Todos os produtos
              </Link>
            </div>
          </div>
          <div>
            <h3>PersonalizArte</h3>
            <div className="footer-links">
              <Link to="/sobre">Sobre a empresa</Link>
              <Link to="/contato">Fale com a gente</Link>
              <Link to="/carrinho">Meu carrinho</Link>
              <a href={chatLink} target="_blank" rel="noopener noreferrer">
                Presentes para empresas
              </a>
            </div>
          </div>
          <div>
            <h3>Vamos conversar?</h3>
            <a className="footer-contact" href={chatLink} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={17} />
              (12) 99113-0311
            </a>
            <a
              className="footer-contact"
              href="https://www.instagram.com/personalizarte012/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Instagram da PersonalizArte: @personalizarte012"
            >
              <Instagram size={17} />
              @personalizarte012
            </a>
            <p>Pagamento seguro por PIX ou cartão de crédito via Mercado Pago.</p>
            <WhatsAppButton>Chamar no WhatsApp</WhatsAppButton>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} PersonalizArte. Feito com carinho.</span>
          <span>Produtos personalizados · PIX e cartão · Envio para todo o Brasil</span>
        </div>
      </div>
    </footer>
  );
}

/** Faixa superior: oferta real da loja (frete) e atalhos de pedido e atendimento. */
function Announcement() {
  const { data: info } = useQuery(storeInfoQuery);
  const message =
    info?.freeShippingMin != null
      ? `Frete grátis em compras acima de ${money(info.freeShippingMin)}`
      : "Seu presente, do seu jeito: personalize e pague por PIX ou cartão";
  return (
    <div className="announcement">
      <div className="store-container announcement-inner">
        <span className="announcement-message">
          <Gift size={16} aria-hidden="true" />
          {message}
        </span>
        <nav className="announcement-links" aria-label="Atalhos">
          <Link to="/cliente/pedidos">
            <Truck size={16} aria-hidden="true" />
            Acompanhe seu pedido
          </Link>
          <Link to="/contato">
            <Headset size={16} aria-hidden="true" />
            Central de atendimento
          </Link>
        </nav>
      </div>
    </div>
  );
}

/** Menu principal em pílulas; "Produtos" abre as categorias. */
function MainNav({ categories }: { categories: string[] }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const onProducts = pathname.startsWith("/catalogo") || pathname.startsWith("/produto");
  return (
    <nav className="main-nav" aria-label="Principal">
      <Link
        to="/"
        className="nav-pill"
        activeProps={{ className: "is-active" }}
        activeOptions={{ exact: true }}
      >
        Início
      </Link>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className={`nav-pill${onProducts ? " is-active" : ""}`}>
            Produtos
            <ChevronDown size={15} aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="nav-dropdown">
          <DropdownMenuItem asChild>
            <Link to="/catalogo" search={{ categoria: "Todos" }}>
              Todos os produtos
            </Link>
          </DropdownMenuItem>
          {categories.map((c) => (
            <DropdownMenuItem asChild key={c}>
              <Link to="/catalogo" search={{ categoria: c }}>
                {c}
              </Link>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Link to="/sobre" className="nav-pill" activeProps={{ className: "is-active" }}>
        Sobre nós
      </Link>
      <Link to="/contato" className="nav-pill" activeProps={{ className: "is-active" }}>
        Contato
      </Link>
    </nav>
  );
}

/** Estrutura comum da loja: anúncio, cabeçalho, carrinho, navegação e rodapé. */
export function StoreShell({ children, search = "" }: { children: ReactNode; search?: string }) {
  const categories = useStoreCategories();
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="store-theme">
      <Announcement />
      <header className="store-header">
        <div className="store-container header-main">
          <Brand />
          <MainNav categories={categories} />
          <HeaderSearch initial={search} />
          <div className="header-actions">
            <Button
              asChild
              variant="ghost"
              size="icon"
              aria-label="Minha conta"
              title="Minha conta"
            >
              <Link to="/cliente/minha-conta">
                <User />
              </Link>
            </Button>
            <CartButton />
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="mobile-menu" aria-label="Abrir menu">
                  <Menu />
                </Button>
              </SheetTrigger>
              <SheetContent>
                <SheetTitle>PersonalizArte</SheetTitle>
                <SheetDescription>Encontre seu próximo presente.</SheetDescription>
                <div className="mobile-search">
                  <HeaderSearch initial={search} onNavigate={() => setMenuOpen(false)} />
                </div>
                <nav className="mobile-nav-links">
                  <Link to="/" onClick={() => setMenuOpen(false)}>
                    Início
                  </Link>
                  <Link
                    to="/catalogo"
                    search={{ categoria: "Todos" }}
                    onClick={() => setMenuOpen(false)}
                  >
                    Todos os produtos
                  </Link>
                  {categories.map((c) => (
                    <Link
                      key={c}
                      to="/catalogo"
                      search={{ categoria: c }}
                      onClick={() => setMenuOpen(false)}
                    >
                      {c}
                    </Link>
                  ))}
                  <Link to="/cliente/minha-conta" onClick={() => setMenuOpen(false)}>
                    Minha conta e pedidos
                  </Link>
                  <Link to="/sobre" onClick={() => setMenuOpen(false)}>
                    Sobre nós
                  </Link>
                  <Link to="/contato" onClick={() => setMenuOpen(false)}>
                    Contato
                  </Link>
                  <WhatsAppButton />
                </nav>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>
      <main>{children}</main>
      <Footer categories={categories} />
      <Button asChild variant="whatsapp" size="icon" className="floating-whatsapp">
        <a
          href={chatLink}
          aria-label="Conversar no WhatsApp"
          title="Conversar no WhatsApp"
          target="_blank"
          rel="noopener noreferrer"
        >
          <MessageCircle />
        </a>
      </Button>
    </div>
  );
}
