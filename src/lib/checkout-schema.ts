import { z } from "zod";

export function isValidCpf(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;

  const checkDigit = (base: string) => {
    const sum = [...base].reduce(
      (total, digit, index) =>
        total + Number(digit) * (base.length + 1 - index),
      0,
    );
    const remainder = (sum * 10) % 11;
    return remainder === 10 ? 0 : remainder;
  };

  return (
    checkDigit(digits.slice(0, 9)) === Number(digits[9]) &&
    checkDigit(digits.slice(0, 10)) === Number(digits[10])
  );
}

export const addressSchema = z.object({
  street: z.string().min(1, "Rua é obrigatória").max(160),
  number: z.string().min(1, "Número é obrigatório").max(20),
  complement: z.string().max(80).optional(),
  neighborhood: z.string().min(1, "Bairro é obrigatório").max(80),
  city: z.string().min(1, "Cidade é obrigatória").max(80),
  state: z.string().min(2, "UF inválida").max(2),
  zipcode: z.string().min(8, "CEP inválido").max(10),
});

export const customerSchema = z.object({
  name: z.string().min(2, "Nome deve ter ao menos 2 caracteres").max(120),
  email: z.string().email("E-mail inválido").max(160),
  phone: z.string().min(8, "Telefone inválido").max(30),
  document: z
    .string()
    .max(20)
    .optional()
    .refine((value) => !value?.trim() || isValidCpf(value), "CPF inválido"),
  address: addressSchema,
});

export const itemSchema = z.object({
  sku: z.string().min(1, "SKU é obrigatório").max(80),
  quantity: z
    .number()
    .int()
    .min(1, "Quantidade deve ser maior que zero")
    .max(999),
  personalization: z.string().max(1500).optional(),
  size: z.string().max(20).optional(),
  customizationId: z.string().uuid().optional(),
  hasAudio: z.boolean().optional(),
});

export const checkoutSchema = z.object({
  customer: customerSchema,
  items: z
    .array(itemSchema)
    .min(1, "O pedido deve ter ao menos um item")
    .max(50),
  note: z.string().max(1500).optional(),
});

export type AddressInput = z.infer<typeof addressSchema>;
export type CustomerInput = z.infer<typeof customerSchema>;
export type ItemInput = z.infer<typeof itemSchema>;
export type CheckoutInput = z.infer<typeof checkoutSchema>;
