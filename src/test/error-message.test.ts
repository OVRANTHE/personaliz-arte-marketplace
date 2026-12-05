import { describe, expect, it } from "vitest";
import { z } from "zod";
import { friendlyError } from "@/lib/error-message";
import { storeCheckoutSchema } from "@/lib/checkout-schema";

describe("friendlyError", () => {
  it("mostra só a frase de um erro de validação vindo do servidor (JSON)", () => {
    const raw = new Error(
      JSON.stringify([{ code: "custom", message: "CPF inválido", path: ["customer", "document"] }]),
    );
    expect(friendlyError(raw, "Erro")).toBe("CPF inválido");
  });

  it("usa a primeira mensagem de um ZodError", () => {
    const result = z.string().min(3, "Muito curto").safeParse("a");
    expect(result.success).toBe(false);
    if (!result.success) expect(friendlyError(result.error, "Erro")).toBe("Muito curto");
  });

  it("mantém mensagens normais e usa o padrão quando não há mensagem", () => {
    expect(friendlyError(new Error("Pedido não encontrado."), "Erro")).toBe(
      "Pedido não encontrado.",
    );
    expect(friendlyError("qualquer coisa", "Erro")).toBe("Erro");
    expect(friendlyError(new Error("{json quebrado"), "Erro")).toBe("Erro");
  });

  it("o checkout recusa CPF inválido com mensagem em português", () => {
    const result = storeCheckoutSchema.shape.customer.shape.document.safeParse("111.111.111-12");
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe("CPF inválido");
  });
});
