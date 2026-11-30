import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ChevronDown,
  Gift,
  Heart,
  Instagram,
  Menu,
  MessageCircle,
  Search,
  ShoppingBag,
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
import { catalogQuery } from "@/lib/catalog-query";
import { useCart } from "@/lib/cart-store";
import { cartCount, whatsappUrl } from "@/lib/catalog";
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

function HeaderSearch({ initial = "" }: { initial?: string }) {
  const navigate = useNavigate();
  const [value, setValue] = useState(initial);
  useEffect(() => setValue(initial), [initial]);
  return (
    <form
      className="search-field"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        void navigate({
          to: "/catalogo",
          search: { categoria: "Todos", busca: value.trim() || undefined },
        });
      }}
    >
      <input
        aria-label="Pesquisar produtos"
        placeholder="O que você quer personalizar hoje?"
        value={value}
        maxLength={80}
        onChange={(e) => setValue(e.target.value)}
      />
      <button type="submit" className="search-submit" aria-label="Buscar">
        <Search />
      </button>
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
              <Link to="/admin">Área administrativa</Link>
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

/** Estrutura comum da loja: anúncio, cabeçalho, carrinho, navegação e rodapé. */
export function StoreShell({ children, search = "" }: { children: ReactNode; search?: string }) {
  const categories = useStoreCategories();
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <>
      <div className="announcement">
        <strong>Seu presente, do seu jeito.</strong>
        <span> Personalize, pague por PIX ou cartão e acompanhe seu pedido.</span>{" "}
        <Heart size={11} className="inline-block ml-1" />
      </div>
      <header className="store-header">
        <div className="store-container header-main">
          <Brand />
          <HeaderSearch initial={search} />
          <div className="header-actions">
            <Button asChild variant="whatsapp" className="header-whatsapp">
              <a href={chatLink} target="_blank" rel="noopener noreferrer">
                <MessageCircle />
                Fale com a gente
              </a>
            </Button>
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
                  <HeaderSearch initial={search} />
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
        <div className="nav-bar">
          <nav className="store-container nav-content">
            <div className="nav-links">
              <Link to="/catalogo" search={{ categoria: "Todos" }} className="nav-category">
                <Menu size={16} />
                Todos os produtos
                <ChevronDown size={13} />
              </Link>
              {categories.map((c) => (
                <Link key={c} to="/catalogo" search={{ categoria: c }}>
                  {c}
                </Link>
              ))}
              <Link to="/sobre">Sobre nós</Link>
            </div>
            <div className="nav-note">
              <Gift size={15} />
              Pequenos detalhes, grandes sorrisos
            </div>
          </nav>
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
    </>
  );
}
