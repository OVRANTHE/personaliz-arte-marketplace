import { describe, it, expect } from "vitest";
import {
  products,
  addCartItem,
  cartTotal,
  orderMessage,
  whatsappUrl,
  filterProducts,
  imagePoint,
  cartItemSchema,
} from "@/lib/catalog";
import { productSchema } from "@/lib/product-schema";
describe("Produtos reais e personalização", () => {
  it("exibe somente os sete produtos reais informados", () => {
    expect(products.map((p) => p.id)).toEqual([101, 102, 103, 104, 105, 106, 107]);
  });
  it("mantém a garrafa 700 ml a 35 reais", () => {
    const p = products.find((p) => p.id === 102);
    expect([p?.capacity, p?.price]).toEqual(["700 ml", 35]);
  });
  it("mantém o copo 350 ml a 25 reais", () => {
    const p = products.find((p) => p.id === 103);
    expect([p?.capacity, p?.price]).toEqual(["350 ml", 25]);
  });
  it("mantém a tábua 44,5 x 29 x 1,5 a 45 reais", () => {
    const p = products.find((p) => p.id === 101);
    expect([p?.dimensions, p?.price]).toEqual(["44,5 × 29 × 1,5 cm", 45]);
  });
  it("corrige a tábua pequena para 33,5 x 21,5 x 1,5 a 35 reais", () => {
    const p = products.find((p) => p.id === 104);
    expect([p?.dimensions, p?.price]).toEqual(["33,5 × 21,5 × 1,5 cm", 35]);
  });
  it("mantém a tábua redonda 24 x 24 a 30 reais", () => {
    const p = products.find((p) => p.id === 105);
    expect([p?.dimensions, p?.price]).toEqual(["24 × 24 cm", 30]);
  });
  it("mantém faca e garfo Caerus a 25 reais", () => {
    const p = products.find((p) => p.id === 106);
    expect([p?.name, p?.price]).toEqual(["Faca e garfo de churrasco Caerus", 25]);
  });
  it("mantém o copo térmico 473 ml a 25 reais", () => {
    const p = products.find((p) => p.id === 107);
    expect([p?.capacity, p?.price]).toEqual(["473 ml", 25]);
  });
  it("permite preço sob consulta em novos produtos sem preço", () => {
    const p = products[0];
    if (!p) throw new Error("Produto ausente");
    const text = orderMessage([{ productId: 101, quantity: 1, personalization: "" }], "", [
      { ...p, price: null },
    ]);
    expect(text).toContain("Valor do pedido: a confirmar com a loja");
    expect(text).not.toContain("R$");
  });
  it("pesquisa sem acentos e respeita categoria", () => {
    expect(filterProducts("tabua", "Tábuas").map((p) => p.id)).toEqual([101, 104, 105]);
    expect(filterProducts("copo", "Tábuas")).toEqual([]);
  });
  it("mantém marcações e áudios diferentes em itens separados", () => {
    const a = { productId: 101, quantity: 1, personalization: "Ana", point: { x: 20, y: 30 } };
    expect(addCartItem([a], { ...a, point: { x: 80, y: 30 } })).toHaveLength(2);
    expect(
      addCartItem([a], {
        ...a,
        customizationId: "9d019928-a393-47c6-89f3-a822992159dd",
        hasAudio: true,
      }),
    ).toHaveLength(2);
  });
  it("mantém localização e link do áudio na mensagem para a loja", () => {
    const text = orderMessage([
      {
        productId: 101,
        quantity: 2,
        personalization: "Ana",
        point: { x: 25, y: 50 },
        customizationId: "9d019928-a393-47c6-89f3-a822992159dd",
        hasAudio: true,
      },
    ]);
    expect(text).toContain("25.0% da esquerda, 50.0% do topo");
    expect(text).toContain(
      "Foto marcada e áudio: https://personaliz-arte-marketplace.lovable.app/personalizacao/9d019928-a393-47c6-89f3-a822992159dd",
    );
  });
  it("calcula o ponto proporcional à foto sem sair de seus limites", () => {
    expect(imagePoint(150, 300, { left: 100, top: 200, width: 200, height: 200 })).toEqual({
      x: 25,
      y: 50,
    });
    expect(imagePoint(900, -1, { left: 100, top: 200, width: 200, height: 200 })).toEqual({
      x: 100,
      y: 0,
    });
  });
  it("inclui novos produtos do catálogo no total", () => {
    const p = products[0];
    if (!p) throw new Error("Produto ausente");
    expect(
      cartTotal(
        [{ productId: 104, quantity: 2, personalization: "" }],
        [{ ...p, id: 104, price: 45 }],
      ),
    ).toBe(90);
  });
  it("valida as marcações guardadas no carrinho", () => {
    expect(
      cartItemSchema.safeParse({
        productId: 101,
        quantity: 1,
        personalization: "",
        point: { x: 101, y: 20 },
      }).success,
    ).toBe(false);
  });
  it("valida o cadastro de produtos pelo administrador", () => {
    const data = {
      name: "Tábua",
      description: "Bambu",
      category: "Tábuas",
      price: null,
      dimensions: "35,5 × 21,5 cm",
      capacity: "",
      imageNote: "Foto real",
      published: true,
      featured: true,
    };
    expect(productSchema.safeParse(data).success).toBe(true);
    expect(productSchema.safeParse({ ...data, price: -5 }).success).toBe(false);
    expect(productSchema.safeParse({ ...data, name: "" }).success).toBe(false);
  });
  it("envia para o WhatsApp informado pela loja", () => {
    expect(whatsappUrl("Olá")).toBe("https://wa.me/5512991130311?text=Ol%C3%A1");
  });
});
