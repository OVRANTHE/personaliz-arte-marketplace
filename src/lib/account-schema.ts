import { z } from "zod";
import { addressSchema, isValidCpf, onlyDigits } from "./checkout-schema";
import type { OrderView } from "./order-status";

// Área do cliente: validações e tipos seguros para o navegador.

export const profileSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome completo").max(120),
  phone: z
    .string()
    .trim()
    .transform(onlyDigits)
    .refine((v) => v === "" || (v.length >= 10 && v.length <= 13), "Telefone inválido"),
  document: z
    .string()
    .trim()
    .refine((v) => v === "" || isValidCpf(v), "CPF inválido")
    .transform(onlyDigits),
  marketingOptIn: z.boolean(),
});
export type ProfileInput = z.input<typeof profileSchema>;

export const savedAddressSchema = addressSchema.extend({
  id: z.string().uuid().optional(),
  label: z.string().trim().max(40),
  recipient: z.string().trim().min(2, "Informe quem vai receber").max(120),
  isDefault: z.boolean(),
});
export type SavedAddressInput = z.input<typeof savedAddressSchema>;

export const MAX_ADDRESSES = 10;

export type AccountProfile = {
  email: string;
  emailConfirmed: boolean;
  name: string;
  phone: string;
  document: string;
  marketingOptIn: boolean;
  hasCustomer: boolean;
  addresses: CustomerAddress[];
};

export type AccountOrder = OrderView & {
  publicToken: string;
  attachments: { itemId: number; personalizationId: string }[];
};

export type CustomerAddress = {
  id: string;
  label: string;
  recipient: string;
  zipcode: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  isDefault: boolean;
};
