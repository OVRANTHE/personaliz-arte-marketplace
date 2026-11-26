import { describe, expect, it } from "vitest";
import { checkoutSchema } from "@/lib/checkout-schema";

describe("checkoutSchema", () => {
  const validPayload = {
    customer: {
      name: "Maria Demo",
      email: "maria.demo@example.com",
      phone: "12991130311",
      document: "529.982.247-25",
      address: {
        street: "Rua das Flores",
        number: "123",
        complement: "Apto 4",
        neighborhood: "Centro",
        city: "Pindamonhangaba",
        state: "SP",
        zipcode: "12400-000",
      },
    },
    items: [
      {
        sku: "PA-101",
        quantity: 1,
        personalization: "Nome: Ana",
        size: "G",
      },
      {
        sku: "PA-102",
        quantity: 2,
      },
    ],
    note: "Embalar para presente",
  };

  it("aceita um payload de checkout válido", () => {
    const result = checkoutSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("rejeita item sem SKU", () => {
    const invalid = {
      ...validPayload,
      items: [{ sku: "", quantity: 1 }],
    };
    const result = checkoutSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("rejeita quantidade menor ou igual a 0", () => {
    const invalid = {
      ...validPayload,
      items: [{ sku: "PA-101", quantity: 0 }],
    };
    const result = checkoutSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("rejeita e-mail inválido", () => {
    const invalid = {
      ...validPayload,
      customer: {
        ...validPayload.customer,
        email: "email-invalido-sem-arroba",
      },
    };
    const result = checkoutSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("rejeita CPF inválido", () => {
    const invalid = {
      ...validPayload,
      customer: {
        ...validPayload.customer,
        document: "123.456.789-00",
      },
    };

    expect(checkoutSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejeita lista de itens vazia", () => {
    const invalid = {
      ...validPayload,
      items: [],
    };
    const result = checkoutSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });
});
