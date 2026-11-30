import { useSyncExternalStore } from "react";
import { addCartItem, cartItemSchema, type CartItem } from "./catalog";
import { track } from "./analytics";

// Carrinho compartilhado entre vitrine, página de produto, carrinho e checkout.
// Persiste no navegador (mesmas chaves da versão anterior, para não perder
// carrinhos já montados) e sincroniza entre abas.

export const CART_STORAGE_KEY = "personalizarte-cart";
export const NOTE_STORAGE_KEY = "personalizarte-order-note";
const MAX_LINES = 50;

export type CartState = { items: CartItem[]; note: string; hydrated: boolean };

const SERVER_SNAPSHOT: CartState = { items: [], note: "", hydrated: false };
let state: CartState = SERVER_SNAPSHOT;
const listeners = new Set<() => void>();
let storageListenerAttached = false;

export function parseStoredCart(raw: string | null): CartItem[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .flatMap((entry: unknown) => {
        const item = cartItemSchema.safeParse(entry);
        return item.success ? [item.data] : [];
      })
      .slice(0, MAX_LINES);
  } catch {
    return [];
  }
}

function readStorage(): CartState {
  try {
    return {
      items: parseStoredCart(localStorage.getItem(CART_STORAGE_KEY)),
      note: (localStorage.getItem(NOTE_STORAGE_KEY) ?? "").slice(0, 1500),
      hydrated: true,
    };
  } catch {
    return { items: [], note: "", hydrated: true };
  }
}

function persist() {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state.items));
    if (state.note) localStorage.setItem(NOTE_STORAGE_KEY, state.note);
    else localStorage.removeItem(NOTE_STORAGE_KEY);
  } catch {
    // A compra continua funcionando sem armazenamento do navegador.
  }
}

function setState(next: Omit<CartState, "hydrated">) {
  state = { ...next, hydrated: true };
  persist();
  listeners.forEach((listener) => listener());
}

function getSnapshot(): CartState {
  if (!state.hydrated && typeof window !== "undefined") state = readStorage();
  return state;
}

function getServerSnapshot(): CartState {
  return SERVER_SNAPSHOT;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!storageListenerAttached && typeof window !== "undefined") {
    storageListenerAttached = true;
    window.addEventListener("storage", (event) => {
      if (event.key !== CART_STORAGE_KEY && event.key !== NOTE_STORAGE_KEY && event.key !== null)
        return;
      state = readStorage();
      listeners.forEach((l) => l());
    });
  }
  return () => {
    listeners.delete(listener);
  };
}

export const cartActions = {
  add(item: CartItem) {
    const current = getSnapshot();
    const items = addCartItem(current.items, item);
    if (items.length > MAX_LINES)
      throw new Error(`O carrinho aceita até ${MAX_LINES} itens diferentes.`);
    setState({ items, note: current.note });
    track("add_to_cart", { productId: item.productId });
  },
  setQuantity(index: number, quantity: number) {
    const current = getSnapshot();
    const items = current.items
      .map((item, n) =>
        n === index
          ? { ...item, quantity: Math.max(0, Math.min(999, Math.trunc(quantity))) }
          : item,
      )
      .filter((item) => item.quantity > 0);
    setState({ items, note: current.note });
  },
  remove(index: number) {
    const current = getSnapshot();
    setState({ items: current.items.filter((_, n) => n !== index), note: current.note });
  },
  setNote(note: string) {
    setState({ items: getSnapshot().items, note: note.slice(0, 1500) });
  },
  /** Remove itens de produtos que não existem mais e limita ao saldo disponível. */
  reconcile(limits: Map<number, number>) {
    const current = getSnapshot();
    let changed = false;
    const items = current.items.flatMap((item) => {
      const limit = limits.get(item.productId);
      if (limit === undefined || limit <= 0) {
        changed = true;
        return [];
      }
      if (item.quantity > limit) {
        changed = true;
        return [{ ...item, quantity: limit }];
      }
      return [item];
    });
    if (changed) setState({ items, note: current.note });
    return changed;
  },
  clear() {
    setState({ items: [], note: "" });
  },
};

export function useCart() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return { ...snapshot, ...cartActions };
}
