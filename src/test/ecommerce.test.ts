import { beforeEach, describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import {
  isPurchasable,
  maxPurchasable,
  productSlug,
  sortProducts,
  stockLabel,
  products,
  type Product,
} from "@/lib/catalog";
import { CART_STORAGE_KEY, cartActions, parseStoredCart } from "@/lib/cart-store";
import {
  paymentFinancials,
  paymentMethodOf,
  mapProviderStatus,
  toMercadoPagoDate,
  verifyWebhookSignature,
  webhookManifest,
} from "@/lib/payments/mercadopago.server";

const base = products[0] as Product;

describe("regras de estoque e vitrine", () => {
  it("produto sem controle de estoque pode ser vendido sob encomenda", () => {
    expect(maxPurchasable({ ...base, trackStock: false })).toBe(999);
    expect(stockLabel({ ...base, trackStock: false }).tone).toBe("ok");
  });

  it("produto com estoque limita a quantidade e indica esgotado", () => {
    expect(maxPurchasable({ ...base, trackStock: true, stock: 4 })).toBe(4);
    expect(isPurchasable({ ...base, trackStock: true, stock: 0 })).toBe(false);
    expect(stockLabel({ ...base, trackStock: true, stock: 0 }).tone).toBe("out");
    expect(stockLabel({ ...base, trackStock: true, stock: 2, lowStockThreshold: 3 }).tone).toBe(
      "low",
    );
  });

  it("produto sob consulta não é vendido online", () => {
    expect(isPurchasable({ ...base, price: null })).toBe(false);
  });

  it("usa o slug no endereço do produto e o id como alternativa", () => {
    expect(productSlug(base)).toBe("tabua-retangular-grande");
    const { slug: _slug, ...withoutSlug } = base;
    expect(productSlug(withoutSlug)).toBe("101");
  });

  it("ordena por preço sem alterar a lista original", () => {
    const sorted = sortProducts(products, "lowest");
    expect(sorted[0]?.price).toBe(25);
    expect(products[0]?.id).toBe(101);
  });
});

describe("carrinho persistente", () => {
  beforeEach(() => {
    localStorage.clear();
    cartActions.clear();
  });

  it("descarta dados inválidos guardados no navegador", () => {
    expect(
      parseStoredCart('[{"productId":101,"quantity":2,"personalization":""},{"productId":-1}]'),
    ).toHaveLength(1);
    expect(parseStoredCart("não é json")).toEqual([]);
  });

  it("soma itens iguais, persiste e respeita o saldo disponível", () => {
    cartActions.add({ productId: 101, quantity: 2, personalization: "Ana" });
    cartActions.add({ productId: 101, quantity: 3, personalization: "Ana" });
    expect(parseStoredCart(localStorage.getItem(CART_STORAGE_KEY))).toEqual([
      { productId: 101, quantity: 5, personalization: "Ana" },
    ]);
    expect(cartActions.reconcile(new Map([[101, 3]]))).toBe(true);
    expect(parseStoredCart(localStorage.getItem(CART_STORAGE_KEY))[0]?.quantity).toBe(3);
    expect(cartActions.reconcile(new Map())).toBe(true);
    expect(parseStoredCart(localStorage.getItem(CART_STORAGE_KEY))).toEqual([]);
  });
});

describe("Mercado Pago", () => {
  it("converte status do provedor", () => {
    expect(mapProviderStatus("approved")).toBe("approved");
    expect(mapProviderStatus("in_process")).toBe("in_process");
    expect(mapProviderStatus("refunded")).toBe("refunded");
    expect(mapProviderStatus("charged_back")).toBe("charged_back");
    expect(mapProviderStatus("qualquer")).toBe("pending");
  });

  it("formata datas no fuso de Brasília", () => {
    expect(toMercadoPagoDate(new Date("2026-11-26T21:05:00.000Z"))).toBe(
      "2026-11-26T18:05:00.000-03:00",
    );
  });

  it("valida a assinatura do webhook e rejeita adulterações", async () => {
    const secret = "segredo-de-teste";
    const ts = "1764190000";
    const manifest = webhookManifest("123456", "req-1", ts);
    expect(manifest).toBe("id:123456;request-id:req-1;ts:1764190000;");
    const v1 = createHmac("sha256", secret).update(manifest).digest("hex");
    const signature = `ts=${ts},v1=${v1}`;
    await expect(
      verifyWebhookSignature({ signature, requestId: "req-1", dataId: "123456" }, secret),
    ).resolves.toBe(true);
    await expect(
      verifyWebhookSignature({ signature, requestId: "req-1", dataId: "999999" }, secret),
    ).resolves.toBe(false);
    await expect(
      verifyWebhookSignature({ signature: null, requestId: "req-1", dataId: "123456" }, secret),
    ).resolves.toBe(false);
  });
});

describe("pagamentos: método e conciliação", () => {
  const base = { id: "1", status: "approved", transaction_amount: 100 };
  it("identifica PIX, crédito e débito pelo tipo do Mercado Pago", () => {
    expect(
      paymentMethodOf({ ...base, payment_method_id: "pix", payment_type_id: "bank_transfer" }),
    ).toBe("pix");
    expect(
      paymentMethodOf({ ...base, payment_method_id: "visa", payment_type_id: "credit_card" }),
    ).toBe("credit_card");
    expect(
      paymentMethodOf({ ...base, payment_method_id: "debvisa", payment_type_id: "debit_card" }),
    ).toBe("debit_card");
  });
  it("extrai tarifa, valor líquido e reembolso", () => {
    const money = paymentFinancials({
      ...base,
      fee_details: [{ amount: 3.49 }, { amount: 0.5 }],
      transaction_details: { net_received_amount: 96.01 },
      transaction_amount_refunded: 20,
      date_approved: "2026-11-28T10:00:00.000-03:00",
    });
    expect(money).toEqual({
      feeAmount: 3.99,
      netAmount: 96.01,
      refundedAmount: 20,
      approvedAt: "2026-11-28T10:00:00.000-03:00",
    });
    expect(paymentFinancials(base).feeAmount).toBeNull();
  });
});
