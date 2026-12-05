import { z } from "zod";

/**
 * Mensagem amigável para mostrar ao cliente. Erros de validação (zod) chegam
 * do servidor como texto JSON com a lista de problemas; aqui só a primeira
 * frase ("CPF inválido") é aproveitada, nunca o JSON cru.
 */
export function friendlyError(err: unknown, fallback: string): string {
  if (err instanceof z.ZodError) return err.issues[0]?.message ?? fallback;
  if (!(err instanceof Error) || !err.message) return fallback;
  const text = err.message.trim();
  if (text.startsWith("[") || text.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(text);
      const list: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
      const first = list.find(
        (item): item is { message: string } =>
          typeof item === "object" &&
          item !== null &&
          typeof (item as { message?: unknown }).message === "string",
      );
      return first?.message ?? fallback;
    } catch {
      return fallback;
    }
  }
  return text;
}
