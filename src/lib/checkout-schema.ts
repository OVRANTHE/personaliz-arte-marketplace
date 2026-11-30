import { z } from "zod";

export const onlyDigits = (value: string) => value.replace(/\D/g, "");

export function isValidCpf(value: string): boolean {
  const digits = onlyDigits(value);
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;

  const checkDigit = (base: string) => {
    const sum = [...base].reduce(
      (total, digit, index) => total + Number(digit) * (base.length + 1 - index),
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

export const UFS = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
] as const;

export const addressSchema = z.object({
  zipcode: z
    .string()
    .trim()
    .transform(onlyDigits)
    .refine((value) => value.length === 8, "CEP inválido"),
  street: z.string().trim().min(1, "Rua é obrigatória").max(160),
  number: z.string().trim().min(1, "Número é obrigatório").max(20),
  complement: z.string().trim().max(80).optional(),
  neighborhood: z.string().trim().min(1, "Bairro é obrigatório").max(80),
  city: z.string().trim().min(1, "Cidade é obrigatória").max(80),
  state: z
    .string()
    .trim()
    .transform((value) => value.toUpperCase())
    .refine((value) => (UFS as readonly string[]).includes(value), "UF inválida"),
});

export const customerSchema = z.object({
  name: z.string().trim().min(2, "Nome deve ter ao menos 2 caracteres").max(120),
  email: z.string().trim().toLowerCase().email("E-mail inválido").max(160),
  phone: z
    .string()
    .trim()
    .transform(onlyDigits)
    .refine((value) => value.length >= 10 && value.length <= 13, "Telefone inválido"),
  document: z
    .string()
    .trim()
    .refine((value) => isValidCpf(value), "CPF inválido")
    .transform(onlyDigits),
});

export const checkoutItemSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().int().min(1, "Quantidade deve ser maior que zero").max(999),
  personalization: z.string().max(1500).optional(),
  personalizationId: z.string().uuid().optional(),
});
/** Nome mantido por compatibilidade com o código anterior. */
export const itemSchema = checkoutItemSchema;

export const couponCodeSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .refine((value) => /^[A-Z0-9_-]{3,30}$/.test(value), "Cupom inválido");

export const shippingMethodSchema = z.enum(["delivery", "pickup"]);
export const paymentMethodSchema = z.enum(["pix", "credit_card"]);

export const checkoutSchema = z
  .object({
    customer: customerSchema,
    shippingMethod: shippingMethodSchema,
    address: addressSchema.optional(),
    items: z.array(checkoutItemSchema).min(1, "O pedido deve ter ao menos um item").max(50),
    couponCode: couponCodeSchema.optional(),
    paymentMethod: paymentMethodSchema,
    note: z.string().trim().max(1500).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.shippingMethod === "delivery" && !value.address) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["address"],
        message: "Informe o endereço de entrega",
      });
    }
  });

export const quoteSchema = z.object({
  items: z
    .array(checkoutItemSchema.pick({ productId: true, quantity: true }))
    .min(1)
    .max(50),
  shippingMethod: shippingMethodSchema,
  couponCode: couponCodeSchema.optional(),
  email: z.string().trim().toLowerCase().email().max(160).optional(),
});

export type AddressInput = z.infer<typeof addressSchema>;
export type CustomerInput = z.infer<typeof customerSchema>;
export type ItemInput = z.infer<typeof checkoutItemSchema>;
export type CheckoutInput = z.input<typeof checkoutSchema>;
export type CheckoutData = z.output<typeof checkoutSchema>;
export type QuoteInput = z.input<typeof quoteSchema>;

/** Formata 12991130311 → (12) 99113-0311. */
export function formatPhone(value: string) {
  const d = onlyDigits(value).slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** Formata 52998224725 → 529.982.247-25. */
export function formatCpf(value: string) {
  const d = onlyDigits(value).slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
}

/** Formata 12400000 → 12400-000. */
export function formatZipcode(value: string) {
  const d = onlyDigits(value).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}
