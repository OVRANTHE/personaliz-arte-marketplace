import { describe, expect, it } from "vitest";
import {
  checkoutSchema,
  couponCodeSchema,
  formatCpf,
  formatPhone,
  formatZipcode,
  isValidCpf,
  quoteSchema,
} from "@/lib/checkout-schema";

describe("checkoutSchema", () => {
  const validPayload = {
    customer: {
      name: "Maria Demo",
      email: "Maria.Demo@Example.com",
      phone: "(12) 99113-0311",
      document: "529.982.247-25",
    },
    shippingMethod: "delivery" as const,
    address: {
      zipcode: "12400-000",
      street: "Rua das Flores",
      number: "123",
      complement: "Apto 4",
      neighborhood: "Centro",
      city: "Pindamonhangaba",
      state: "sp",
    },
    items: [
      {
        productId: 101,
        quantity: 1,
        personalization: "Nome: Ana",
        personalizationId: "9d019928-a393-47c6-89f3-a822992159dd",
      },
      { productId: 102, quantity: 2 },
    ],
    paymentMethod: "pix" as const,
    couponCode: "bemvindo10",
    note: "Embalar para presente",
  };

  it("aceita um payload válido e normaliza os campos", () => {
    const result = checkoutSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.customer.email).toBe("maria.demo@example.com");
    expect(result.data.customer.phone).toBe("12991130311");
    expect(result.data.customer.document).toBe("52998224725");
    expect(result.data.address?.zipcode).toBe("12400000");
    expect(result.data.address?.state).toBe("SP");
    expect(result.data.couponCode).toBe("BEMVINDO10");
  });

  it("aceita retirada sem endereço", () => {
    const { address: _address, ...pickup } = validPayload;
    expect(checkoutSchema.safeParse({ ...pickup, shippingMethod: "pickup" }).success).toBe(true);
  });

  it("exige endereço para entrega", () => {
    const { address: _address, ...withoutAddress } = validPayload;
    const result = checkoutSchema.safeParse(withoutAddress);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(["address"]);
  });

  it("rejeita item sem produto", () => {
    expect(
      checkoutSchema.safeParse({ ...validPayload, items: [{ productId: 0, quantity: 1 }] }).success,
    ).toBe(false);
  });

  it("rejeita quantidade menor ou igual a 0", () => {
    expect(
      checkoutSchema.safeParse({ ...validPayload, items: [{ productId: 101, quantity: 0 }] })
        .success,
    ).toBe(false);
  });

  it("rejeita e-mail inválido", () => {
    const invalid = {
      ...validPayload,
      customer: { ...validPayload.customer, email: "email-invalido-sem-arroba" },
    };
    expect(checkoutSchema.safeParse(invalid).success).toBe(false);
  });

  it("exige CPF válido", () => {
    expect(
      checkoutSchema.safeParse({
        ...validPayload,
        customer: { ...validPayload.customer, document: "123.456.789-00" },
      }).success,
    ).toBe(false);
    expect(
      checkoutSchema.safeParse({
        ...validPayload,
        customer: { ...validPayload.customer, document: "" },
      }).success,
    ).toBe(false);
  });

  it("rejeita UF inexistente e CEP incompleto", () => {
    expect(
      checkoutSchema.safeParse({
        ...validPayload,
        address: { ...validPayload.address, state: "XX" },
      }).success,
    ).toBe(false);
    expect(
      checkoutSchema.safeParse({
        ...validPayload,
        address: { ...validPayload.address, zipcode: "1240" },
      }).success,
    ).toBe(false);
  });

  it("rejeita lista de itens vazia e forma de pagamento desconhecida", () => {
    expect(checkoutSchema.safeParse({ ...validPayload, items: [] }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...validPayload, paymentMethod: "boleto" }).success).toBe(
      false,
    );
  });

  it("valida cupons e cotação", () => {
    expect(couponCodeSchema.safeParse("a").success).toBe(false);
    expect(couponCodeSchema.safeParse("frete gratis").success).toBe(false);
    expect(
      quoteSchema.safeParse({ items: [{ productId: 101, quantity: 2 }], shippingMethod: "pickup" })
        .success,
    ).toBe(true);
  });
});

describe("formatação de campos brasileiros", () => {
  it("valida CPF", () => {
    expect(isValidCpf("529.982.247-25")).toBe(true);
    expect(isValidCpf("111.111.111-11")).toBe(false);
  });

  it("formata CPF, telefone e CEP enquanto o cliente digita", () => {
    expect(formatCpf("52998224725")).toBe("529.982.247-25");
    expect(formatPhone("12991130311")).toBe("(12) 99113-0311");
    expect(formatPhone("1231234567")).toBe("(12) 3123-4567");
    expect(formatZipcode("12400000")).toBe("12400-000");
  });
});
