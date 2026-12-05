import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { authorizeOrder, buildOrderView, refreshOrder, OrderError } from "./orders.server";
import {
  MAX_ADDRESSES,
  profileSchema,
  savedAddressSchema,
  type AccountOrder,
  type AccountProfile,
  type CustomerAddress,
} from "./account-schema";

function toAddress(a: {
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
  is_default: boolean;
}): CustomerAddress {
  return {
    id: a.id,
    label: a.label,
    recipient: a.recipient,
    zipcode: a.zipcode,
    street: a.street,
    number: a.number,
    complement: a.complement,
    neighborhood: a.neighborhood,
    city: a.city,
    state: a.state,
    isDefault: a.is_default,
  };
}

// Área do cliente. O servidor usa a service role, mas toda consulta é
// restrita ao usuário autenticado (user_id do token) e ao e-mail confirmado
// da conta, que é como pedidos de convidado são vinculados à conta.

async function accountUser(userId: string) {
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId);
  if (error || !data.user?.email) throw new OrderError("Sessão inválida. Entre novamente.");
  return { email: data.user.email.toLowerCase(), confirmed: !!data.user.email_confirmed_at };
}

async function findCustomer(userId: string) {
  const { data, error } = await supabaseAdmin
    .from("customers")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Cadastro do cliente da conta; cria ou vincula pelo e-mail confirmado. */
async function ensureCustomer(userId: string) {
  const existing = await findCustomer(userId);
  if (existing) return existing;
  const user = await accountUser(userId);
  if (!user.confirmed) throw new OrderError("Confirme seu e-mail para salvar seus dados.");
  const { data: byEmail } = await supabaseAdmin
    .from("customers")
    .select("*")
    .eq("email", user.email)
    .maybeSingle();
  if (byEmail) {
    if (byEmail.user_id && byEmail.user_id !== userId)
      throw new OrderError("Este e-mail já está vinculado a outra conta.");
    const { data, error } = await supabaseAdmin
      .from("customers")
      .update({ user_id: userId })
      .eq("id", byEmail.id)
      .select("*")
      .single();
    if (error) throw error;
    return data;
  }
  const { data, error } = await supabaseAdmin
    .from("customers")
    .insert({ email: user.email, user_id: userId })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function getProfile(userId: string): Promise<AccountProfile> {
  const [user, customer] = await Promise.all([accountUser(userId), findCustomer(userId)]);
  const { data: addresses } = customer
    ? await supabaseAdmin
        .from("customer_addresses")
        .select("*")
        .eq("customer_id", customer.id)
        .order("is_default", { ascending: false })
        .order("created_at")
    : { data: [] };
  return {
    email: user.email,
    emailConfirmed: user.confirmed,
    name: customer?.name ?? "",
    phone: customer?.phone ?? "",
    document: customer?.document ?? "",
    marketingOptIn: customer?.marketing_opt_in ?? false,
    hasCustomer: !!customer,
    addresses: (addresses ?? []).map(toAddress),
  };
}

export async function saveProfile(userId: string, input: z.output<typeof profileSchema>) {
  const customer = await ensureCustomer(userId);
  const { error } = await supabaseAdmin
    .from("customers")
    .update({
      name: input.name,
      phone: input.phone,
      document: input.document,
      marketing_opt_in: input.marketingOptIn,
    })
    .eq("id", customer.id);
  if (error) throw new OrderError("Não foi possível salvar seus dados.");
  return { ok: true };
}

export async function saveAddress(userId: string, input: z.output<typeof savedAddressSchema>) {
  const customer = await ensureCustomer(userId);
  const { data: current } = await supabaseAdmin
    .from("customer_addresses")
    .select("id")
    .eq("customer_id", customer.id);
  const ids = (current ?? []).map((a) => a.id);
  if (input.id && !ids.includes(input.id)) throw new OrderError("Endereço não encontrado.");
  if (!input.id && ids.length >= MAX_ADDRESSES)
    throw new OrderError(`Você pode guardar até ${MAX_ADDRESSES} endereços.`);
  // Sempre existe um endereço padrão: desmarcar o atual não deixa a conta sem padrão.
  let keepsDefault = false;
  if (input.id && !input.isDefault) {
    const { data: existing } = await supabaseAdmin
      .from("customer_addresses")
      .select("is_default")
      .eq("id", input.id)
      .eq("customer_id", customer.id)
      .maybeSingle();
    keepsDefault = !!existing?.is_default;
  }
  const isDefault =
    input.isDefault ||
    keepsDefault ||
    ids.length === 0 ||
    (ids.length === 1 && input.id === ids[0]);
  if (isDefault)
    await supabaseAdmin
      .from("customer_addresses")
      .update({ is_default: false })
      .eq("customer_id", customer.id);
  const row = {
    customer_id: customer.id,
    label: input.label,
    recipient: input.recipient,
    zipcode: input.zipcode,
    street: input.street,
    number: input.number,
    complement: input.complement ?? "",
    neighborhood: input.neighborhood,
    city: input.city,
    state: input.state,
    is_default: isDefault,
  };
  const result = input.id
    ? await supabaseAdmin
        .from("customer_addresses")
        .update(row)
        .eq("id", input.id)
        .eq("customer_id", customer.id)
    : await supabaseAdmin.from("customer_addresses").insert(row);
  if (result.error) throw new OrderError("Não foi possível salvar o endereço. Confira os campos.");
  return { ok: true };
}

export async function deleteAddress(userId: string, id: string) {
  const customer = await findCustomer(userId);
  if (!customer) throw new OrderError("Endereço não encontrado.");
  const { data } = await supabaseAdmin
    .from("customer_addresses")
    .delete()
    .eq("id", id)
    .eq("customer_id", customer.id)
    .select("is_default");
  if (!data?.length) throw new OrderError("Endereço não encontrado.");
  if (data[0]?.is_default) {
    const { data: next } = await supabaseAdmin
      .from("customer_addresses")
      .select("id")
      .eq("customer_id", customer.id)
      .order("created_at")
      .limit(1)
      .maybeSingle();
    if (next)
      await supabaseAdmin.from("customer_addresses").update({ is_default: true }).eq("id", next.id);
  }
  return { ok: true };
}

export async function getAccountOrder(userId: string, orderId: string): Promise<AccountOrder> {
  const row = await refreshOrder(await authorizeOrder(orderId, { userId }));
  const view = await buildOrderView(row);
  return {
    ...view,
    publicToken: row.public_token,
    attachments: view.items
      .filter((i) => i.personalizationId)
      .map((i) => ({ itemId: i.id, personalizationId: i.personalizationId ?? "" })),
  };
}
