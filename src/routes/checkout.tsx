import React, { useEffect, useState, useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Gift,
  Package,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import { catalogQuery } from "@/lib/catalog-query";
import { track } from "@/lib/analytics";
import { cartItemSchema, type CartItem, money } from "@/lib/catalog";
import { cartActions } from "@/lib/cart-store";
import {
  createStoreOrder,
  getStoreOrder,
  payStoreOrder,
} from "@/lib/checkout.functions";
import {
  maskCpf,
  maskPhone,
  storeCheckoutSchema,
  type StoreCheckoutInput,
} from "@/lib/checkout-schema";
import { friendlyError } from "@/lib/error-message";
import { TelegramConnect } from "@/components/checkout/telegram-connect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/checkout")({
  loader: ({ context }) => context.queryClient.ensureQueryData(catalogQuery),
  head: () => ({
    meta: [
      { title: "Checkout | PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: CheckoutPage,
});

interface CreatedOrder {
  orderId: string;
  token: string;
  number: string;
  subtotal: number;
  shipping: number;
  total: number;
  status: string;
  items: Array<{ sku: string; name: string; quantity: number; unitPrice: number }>;
}

// Valores fictícios usados apenas na simulação de checkout.
const DEMO_UNIT_PRICE = 25;
const DEMO_SHIPPING = 19.9;
const demoPrice = (price: number | null) => price ?? DEMO_UNIT_PRICE;

export function CheckoutPage() {
  const queryClient = useQueryClient();
  const { data: products } = useSuspenseQuery(catalogQuery);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [orderNote, setOrderNote] = useState("");
  const [hydrated, setHydrated] = useState(false);

  // Etapas: "form" | "payment" | "confirmed"
  const [step, setStep] = useState<"form" | "payment" | "confirmed">("form");
  const [order, setOrder] = useState<CreatedOrder | null>(null);

  // Formulário do cliente
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [document, setDocument] = useState("");
  const [zipcode, setZipcode] = useState("");
  const [street, setStreet] = useState("");
  const [number, setNumber] = useState("");
  const [complement, setComplement] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");

  // Pagamento simulado
  const [payMethod, setPayMethod] = useState<"pix" | "credit_card">("pix");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPaying, setIsPaying] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  // Funil do BI: início de checkout (uma vez por sessão).
  useEffect(() => {
    track("checkout_start");
  }, []);

  // Carregar carrinho e último pedido de storage
  useEffect(() => {
    let validItems: CartItem[] = [];
    try {
      const rawCart = JSON.parse(localStorage.getItem("personalizarte-cart") ?? "[]");
      if (Array.isArray(rawCart)) {
        validItems = rawCart.flatMap((i: unknown) => {
          const parsed = cartItemSchema.safeParse(i);
          return parsed.success && products.some((p) => p.id === parsed.data.productId)
            ? [parsed.data]
            : [];
        });
        setCart(validItems);
      }
    } catch {
      // localStorage indisponível
    }

    // A confirmação do último pedido só reaparece ao recarregar a página com o
    // carrinho vazio. Com um carrinho novo, começa uma nova compra.
    try {
      const last = sessionStorage.getItem("personalizarte-last-order");
      if (last && validItems.length > 0) {
        sessionStorage.removeItem("personalizarte-last-order");
      } else if (last) {
        const parsed = JSON.parse(last) as CreatedOrder;
        if (parsed?.orderId && parsed?.token) {
          setOrder(parsed);
          setStep("confirmed");
        }
      }
    } catch {
      // sessionStorage não disponível
    }

    try {
      const note = localStorage.getItem("personalizarte-order-note") ?? "";
      setOrderNote(note);
    } catch {
      // localStorage indisponível
    }

    setHydrated(true);
  }, [products]);

  // Itens com produto resolvido
  const cartWithProducts = useMemo(() => {
    return cart.flatMap((item) => {
      const p = products.find((prod) => prod.id === item.productId);
      if (!p) return [];
      return [{ item, product: p }];
    });
  }, [cart, products]);

  const subtotal = useMemo(() => {
    return cartWithProducts.reduce(
      (sum, { item, product }) => sum + demoPrice(product.price) * item.quantity,
      0,
    );
  }, [cartWithProducts]);

  const total = Number((subtotal + DEMO_SHIPPING).toFixed(2));

  // Criar Pedido
  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");

    if (cartWithProducts.length === 0) {
      setErrorMessage("Seu carrinho está vazio.");
      return;
    }

    setIsSubmitting(true);
    try {
      const inputPayload: StoreCheckoutInput = {
        customer: {
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          document: document.trim(),
          address: {
            street: street.trim(),
            number: number.trim(),
            ...(complement.trim() ? { complement: complement.trim() } : {}),
            neighborhood: neighborhood.trim(),
            city: city.trim(),
            state: state.trim().toUpperCase(),
            zipcode: zipcode.trim(),
          },
        },
        items: cartWithProducts.map(({ item, product }) => ({
          sku: product.sku ?? `PA-${product.id}`,
          quantity: item.quantity,
          ...(item.personalization || item.point
            ? {
                personalization: [
                  item.personalization,
                  item.point
                    ? `Local marcado na foto: ${item.point.x.toFixed(1)}% da esquerda, ${item.point.y.toFixed(1)}% do topo`
                    : "",
                ]
                  .filter(Boolean)
                  .join("\n")
                  .slice(0, 1500),
              }
            : {}),
          ...(item.size ? { size: item.size } : {}),
          ...(item.customizationId ? { customizationId: item.customizationId } : {}),
          ...(typeof item.hasAudio === "boolean" ? { hasAudio: item.hasAudio } : {}),
        })),
        ...(orderNote.trim() ? { note: orderNote.trim() } : {}),
      };

      // Confere os dados antes de enviar, para mostrar o problema em português.
      const checked = storeCheckoutSchema.safeParse(inputPayload);
      if (!checked.success) {
        setErrorMessage(checked.error.issues[0]?.message ?? "Confira os dados informados.");
        return;
      }

      const created = await createStoreOrder({ data: inputPayload });
      setOrder(created);
      setStep("payment");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: unknown) {
      console.error(err);
      setErrorMessage(friendlyError(err, "Não foi possível criar o pedido."));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Simular Pagamento Aprovado
  const handleSimulatePayment = async () => {
    if (!order) return;
    setErrorMessage("");
    setIsPaying(true);

    try {
      await payStoreOrder({
        data: {
          orderId: order.orderId,
          token: order.token,
          method: payMethod,
        },
      });

      const confirmed = await getStoreOrder({
        data: {
          orderId: order.orderId,
          token: order.token,
        },
      });

      const finalOrder: CreatedOrder = {
        ...order,
        status: confirmed.status,
      };

      setOrder(finalOrder);
      setStep("confirmed");

      // Esvazia o carrinho pelo store compartilhado: apagar só o localStorage
      // deixava a cópia em memória da loja com os itens, que voltavam ao
      // carrinho ao navegar de volta para a vitrine.
      cartActions.clear();
      setCart([]);
      setOrderNote("");

      // Salvar em sessionStorage para recarga
      try {
        sessionStorage.setItem("personalizarte-last-order", JSON.stringify(finalOrder));
      } catch {}

      // Atualizar cache de produtos para refletir estoque novo
      void queryClient.invalidateQueries({ queryKey: ["public-products"] });

      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: unknown) {
      console.error(err);
      setErrorMessage(friendlyError(err, "Não foi possível aprovar o pagamento."));
    } finally {
      setIsPaying(false);
    }
  };

  if (!hydrated) {
    return (
      <div className="store-container py-24 text-center">
        <p className="text-muted-foreground">Carregando checkout...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-muted/20 pb-16">
      {/* Header Mínimo */}
      <header className="border-b bg-background">
        <div className="store-container flex h-16 items-center justify-between">
          <Link to="/" className="brand">
            <Gift className="brand-icon" strokeWidth={1.7} />
            <div>
              <div className="brand-name">
                Personaliz<span>Arte</span>
              </div>
              <span className="brand-tagline">Feito para ser especial</span>
            </div>
          </Link>
          <Link
            to="/catalogo"
            className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" /> Voltar à loja
          </Link>
        </div>
      </header>

      <main className="store-container py-8 max-w-5xl">
        {/* Alerta de erro */}
        {errorMessage && (
          <div className="mb-6 rounded-lg border border-destructive/20 bg-destructive/10 p-4 text-sm text-destructive font-medium">
            {errorMessage}
          </div>
        )}

        {/* ETAPA 1: FORMULÁRIO DE DADOS & CARRINHO */}
        {step === "form" && (
          <>
            {cartWithProducts.length === 0 ? (
              <div className="py-20 text-center">
                <ShoppingBag className="mx-auto size-12 text-muted-foreground opacity-50 mb-4" />
                <h2 className="text-xl font-bold">Seu carrinho está vazio</h2>
                <p className="text-sm text-muted-foreground mt-2 mb-6">
                  Adicione produtos ao carrinho antes de finalizar a compra.
                </p>
                <Button asChild size="store">
                  <Link to="/catalogo">
                    Explorar catálogo <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </div>
            ) : (
              <div className="grid gap-8 lg:grid-cols-12">
                {/* Coluna Esquerda: Formulário de Entrega e Contato */}
                <div className="lg:col-span-7 space-y-6">
                  <div>
                    <h1 className="text-2xl font-bold tracking-tight">Finalizar compra</h1>
                    <p className="text-sm text-muted-foreground mt-1">
                      Preencha seus dados para entrega do seu pedido personalizado.
                    </p>
                  </div>

                  <form id="checkout-form" onSubmit={handleCreateOrder} className="space-y-6">
                    <Card>
                      <CardHeader className="pb-4">
                        <CardTitle className="text-base">1. Dados de contato</CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="name">Nome completo *</Label>
                          <Input
                            id="name"
                            required
                            placeholder="Maria da Silva"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                          />
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                          <div className="space-y-1.5">
                            <Label htmlFor="email">E-mail *</Label>
                            <Input
                              id="email"
                              type="email"
                              required
                              placeholder="maria@exemplo.com"
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor="phone">Telefone *</Label>
                            <Input
                              id="phone"
                              type="tel"
                              inputMode="numeric"
                              autoComplete="tel-national"
                              required
                              maxLength={15}
                              placeholder="(12) 99113-0311"
                              value={phone}
                              onChange={(e) => setPhone(maskPhone(e.target.value))}
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="document">CPF *</Label>
                          <Input
                            id="document"
                            inputMode="numeric"
                            required
                            maxLength={14}
                            placeholder="000.000.000-00"
                            value={document}
                            onChange={(e) => setDocument(maskCpf(e.target.value))}
                          />
                        </div>
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader className="pb-4">
                        <CardTitle className="text-base">2. Endereço de entrega</CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <div className="grid gap-4 sm:grid-cols-3">
                          <div className="sm:col-span-1 space-y-1.5">
                            <Label htmlFor="zipcode">CEP *</Label>
                            <Input
                              id="zipcode"
                              required
                              placeholder="12400-000"
                              value={zipcode}
                              onChange={(e) => setZipcode(e.target.value)}
                            />
                          </div>
                          <div className="sm:col-span-2 space-y-1.5">
                            <Label htmlFor="street">Rua / Logradouro *</Label>
                            <Input
                              id="street"
                              required
                              placeholder="Rua das Flores"
                              value={street}
                              onChange={(e) => setStreet(e.target.value)}
                            />
                          </div>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-3">
                          <div className="space-y-1.5">
                            <Label htmlFor="number">Número *</Label>
                            <Input
                              id="number"
                              required
                              placeholder="123"
                              value={number}
                              onChange={(e) => setNumber(e.target.value)}
                            />
                          </div>
                          <div className="sm:col-span-2 space-y-1.5">
                            <Label htmlFor="complement">Complemento</Label>
                            <Input
                              id="complement"
                              placeholder="Apto 4, Bloco B"
                              value={complement}
                              onChange={(e) => setComplement(e.target.value)}
                            />
                          </div>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-3">
                          <div className="space-y-1.5">
                            <Label htmlFor="neighborhood">Bairro *</Label>
                            <Input
                              id="neighborhood"
                              required
                              placeholder="Centro"
                              value={neighborhood}
                              onChange={(e) => setNeighborhood(e.target.value)}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor="city">Cidade *</Label>
                            <Input
                              id="city"
                              required
                              placeholder="Pindamonhangaba"
                              value={city}
                              onChange={(e) => setCity(e.target.value)}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor="state">UF *</Label>
                            <Input
                              id="state"
                              required
                              maxLength={2}
                              placeholder="SP"
                              value={state}
                              onChange={(e) => setState(e.target.value.toUpperCase())}
                            />
                          </div>
                        </div>
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader className="pb-4">
                        <CardTitle className="text-base">3. Observações do pedido</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <textarea
                          id="checkout-note"
                          className="w-full rounded-md border bg-background p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                          rows={3}
                          placeholder="Instruções para embalagem, nomes, frases ou detalhes da entrega..."
                          value={orderNote}
                          onChange={(e) => setOrderNote(e.target.value)}
                          maxLength={1500}
                        />
                      </CardContent>
                    </Card>

                    <Button
                      type="submit"
                      size="lg"
                      className="w-full text-base font-semibold"
                      disabled={isSubmitting}
                    >
                      {isSubmitting ? "Criando pedido no CRM..." : "Prosseguir para pagamento"}
                      <ArrowRight className="size-4 ml-2" />
                    </Button>
                  </form>
                </div>

                {/* Coluna Direita: Resumo do Carrinho */}
                <div className="lg:col-span-5 space-y-6">
                  <Card>
                    <CardHeader className="pb-4">
                      <CardTitle className="text-base">Resumo do pedido</CardTitle>
                      <CardDescription>
                        {cartWithProducts.length} linha(s) no carrinho
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="divide-y max-h-80 overflow-y-auto pr-1">
                        {cartWithProducts.map(({ item, product }, idx) => (
                          <div key={idx} className="py-3 flex items-start gap-3 text-sm">
                            <div className="size-12 shrink-0 rounded border bg-muted overflow-hidden flex items-center justify-center">
                              {product.image ? (
                                <img
                                  src={product.image}
                                  alt={product.name}
                                  className="size-full object-cover"
                                />
                              ) : (
                                <Package className="size-5 text-muted-foreground" />
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="font-medium truncate">{product.name}</p>
                              {item.size && (
                                <p className="text-xs text-muted-foreground">
                                  Tamanho: {item.size}
                                </p>
                              )}
                              {item.personalization && (
                                <p className="text-xs text-primary font-medium line-clamp-1">
                                  {item.personalization}
                                </p>
                              )}
                              <p className="text-xs text-muted-foreground">
                                Qtd: {item.quantity} · {money(demoPrice(product.price))} cada
                              </p>
                            </div>
                            <span className="font-semibold tabular-nums text-sm">
                              {money(demoPrice(product.price) * item.quantity)}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="space-y-2 pt-2 border-t text-sm">
                        <div className="flex justify-between text-muted-foreground">
                          <span>Subtotal</span>
                          <span className="tabular-nums">{money(subtotal)}</span>
                        </div>
                        <div className="flex justify-between text-muted-foreground">
                          <span>Frete fixo</span>
                          <span className="tabular-nums">{money(DEMO_SHIPPING)}</span>
                        </div>
                        <div className="flex justify-between font-bold text-base pt-2 border-t">
                          <span>Total</span>
                          <span className="tabular-nums text-lg text-primary">{money(total)}</span>
                        </div>
                      </div>

                      <div className="rounded-lg bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-400">
                        ⚡ <strong>Demonstração local:</strong> o pedido será registrado no CRM
                        Gestech com frete fixo de R$ 19,90.
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </div>
            )}
          </>
        )}

        {/* ETAPA 2: PAGAMENTO SIMULADO */}
        {step === "payment" && order && (
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="text-center space-y-2">
              <Badge variant="secondary" className="px-3 py-1 text-xs">
                Pedido registrado: {order.number}
              </Badge>
              <h1 className="text-2xl font-bold tracking-tight">Pagamento da encomenda</h1>
              <p className="text-sm text-muted-foreground">
                Escolha a forma de pagamento abaixo para simular a aprovação instantânea.
              </p>
            </div>

            <TelegramConnect orderId={order.orderId} token={order.token} />

            <Card className="border-2 border-primary/20">
              <CardHeader className="pb-3 text-center">
                <CardDescription>Valor total a pagar</CardDescription>
                <div className="text-3xl font-extrabold text-primary tabular-nums">
                  {money(order.total)}
                </div>
                <div className="text-xs text-muted-foreground">
                  Subtotal: {money(order.subtotal)} + Frete: {money(order.shipping)}
                </div>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Abas de método */}
                <div className="flex rounded-lg border bg-muted/40 p-1">
                  <button
                    type="button"
                    onClick={() => setPayMethod("pix")}
                    className={`flex-1 flex items-center justify-center gap-2 rounded-md py-2 text-sm font-medium transition-colors ${
                      payMethod === "pix"
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <QrCode className="size-4" /> Pix instantâneo
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayMethod("credit_card")}
                    className={`flex-1 flex items-center justify-center gap-2 rounded-md py-2 text-sm font-medium transition-colors ${
                      payMethod === "credit_card"
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <CreditCard className="size-4" /> Cartão de crédito
                  </button>
                </div>

                {/* Painel do Pix */}
                {payMethod === "pix" && (
                  <div className="rounded-xl border bg-card p-6 text-center space-y-4">
                    <div className="mx-auto size-44 rounded-xl border-2 border-dashed border-primary/40 bg-muted/30 p-3 flex flex-col items-center justify-center">
                      <QrCode className="size-28 text-foreground/80 mb-1" />
                      <span className="text-[10px] text-muted-foreground">QR Code Pix Simulado</span>
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs font-semibold">Código Pix copia e cola (simulação):</p>
                      <p className="text-[11px] font-mono text-muted-foreground bg-muted p-2 rounded truncate select-all">
                        00020126580014br.gov.bcb.pix0136personalizarte-demo-{order.number}
                      </p>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Aponte a câmera do seu aplicativo de banco ou clique abaixo para simular a
                      aprovação automática via webhook.
                    </p>
                  </div>
                )}

                {/* Painel do Cartão de Crédito */}
                {payMethod === "credit_card" && (
                  <div className="rounded-xl border bg-card p-6 space-y-4">
                    <div className="rounded-lg bg-gradient-to-r from-slate-900 to-slate-800 p-4 text-white shadow-md space-y-4">
                      <div className="flex justify-between items-center text-xs text-white/70">
                        <span>Cartão fictício de demonstração</span>
                        <CreditCard className="size-5 text-white/80" />
                      </div>
                      <div className="text-lg font-mono tracking-widest">
                        •••• •••• •••• 4242
                      </div>
                      <div className="flex justify-between text-xs text-white/80">
                        <span>{name || "NOME DO CLIENTE"}</span>
                        <span>12/29</span>
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 text-sm">
                      <div className="space-y-1">
                        <Label>Número do cartão</Label>
                        <Input readOnly value="4242 •••• •••• 4242" className="bg-muted text-xs" />
                      </div>
                      <div className="space-y-1">
                        <Label>Validade / CVV</Label>
                        <Input readOnly value="12/2029 - 123" className="bg-muted text-xs" />
                      </div>
                    </div>
                  </div>
                )}

                {/* Banner Demo Mercado Pago */}
                <div className="flex items-center gap-3 rounded-lg border bg-blue-500/10 p-3 text-xs text-blue-800 dark:text-blue-300">
                  <ShieldCheck className="size-5 shrink-0" />
                  <div>
                    <span className="font-semibold">Ambiente Mercado Pago — Simulado:</span>
                    <p className="text-[11px] opacity-90">
                      Nenhum valor real será cobrado. Esta transação baixa o estoque e notifica o
                      CRM Gestech local.
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  size="lg"
                  className="w-full text-base font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                  onClick={handleSimulatePayment}
                  disabled={isPaying}
                >
                  <Sparkles className="size-5 mr-2" />
                  {isPaying ? "Processando e baixando estoque..." : "Simular pagamento aprovado"}
                </Button>
              </CardContent>
            </Card>
          </div>
        )}

        {/* ETAPA 3: CONFIRMAÇÃO DO PEDIDO */}
        {step === "confirmed" && order && (
          <div className="max-w-xl mx-auto py-6">
            <Card className="text-center p-6 sm:p-8 space-y-6 border-emerald-500/30">
              <div className="mx-auto size-16 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 grid place-items-center">
                <CheckCircle2 className="size-10" />
              </div>

              <div className="space-y-2">
                <h1 className="text-2xl font-bold tracking-tight">Pedido confirmado!</h1>
                <p className="text-sm text-muted-foreground">
                  Seu pagamento simulado foi aprovado com sucesso e o pedido já está registrado no
                  CRM da loja.
                </p>
              </div>

              <div className="rounded-xl border bg-muted/40 p-4 text-left space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Número do pedido:</span>
                  <span className="font-mono font-bold">{order.number}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Total pago:</span>
                  <span className="font-bold text-emerald-600 tabular-nums">
                    {money(order.total)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Forma de pagamento:</span>
                  <span className="font-medium">
                    {payMethod === "pix" ? "Pix Instantâneo" : "Cartão de Crédito"} (Demo)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Status do pedido:</span>
                  <Badge variant="secondary" className="bg-emerald-500/10 text-emerald-600 font-semibold">
                    Pago
                  </Badge>
                </div>
              </div>

              <TelegramConnect orderId={order.orderId} token={order.token} paid />

              <p className="text-xs text-muted-foreground">
                O estoque foi atualizado automaticamente no Gestech e uma notificação em tempo real
                foi disparada para a equipe da loja.
              </p>

              <div className="pt-2">
                <Button asChild size="lg" className="w-full">
                  <Link to="/catalogo">
                    Voltar à loja <ArrowRight className="size-4 ml-2" />
                  </Link>
                </Button>
              </div>
            </Card>
          </div>
        )}
      </main>
    </div>
  );
}
