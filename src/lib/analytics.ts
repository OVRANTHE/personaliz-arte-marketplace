import { trackEvent } from "./analytics.functions";

// Captura anônima do funil (visita → produto → carrinho → checkout) para o BI.
// Só um id aleatório de sessão (expira após 30 min sem atividade), sem dados
// pessoais. Cada etapa é enviada uma vez por sessão (e por produto/caminho),
// para não inflar os números. Nunca lança erro nem atrasa a loja.

type FunnelEvent = "page_view" | "product_view" | "add_to_cart" | "checkout_start";

const SESSION_KEY = "pa-bi-session";
const SENT_KEY = "pa-bi-sent";
const IDLE_MS = 30 * 60_000;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function sessionId(): string | null {
  const store = storage();
  if (!store) return null;
  try {
    const now = Date.now();
    const saved = JSON.parse(store.getItem(SESSION_KEY) ?? "null") as { id: string; at: number } | null;
    if (saved && typeof saved.id === "string" && now - saved.at < IDLE_MS) {
      store.setItem(SESSION_KEY, JSON.stringify({ id: saved.id, at: now }));
      return saved.id;
    }
    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${now.toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    store.setItem(SESSION_KEY, JSON.stringify({ id, at: now }));
    store.removeItem(SENT_KEY);
    return id;
  } catch {
    return null;
  }
}

function firstTime(session: string, marker: string): boolean {
  const store = storage();
  if (!store) return true;
  try {
    const sent = JSON.parse(store.getItem(SENT_KEY) ?? "{}") as { s?: string; k?: string[] };
    const keys = sent.s === session && Array.isArray(sent.k) ? sent.k : [];
    if (keys.includes(marker)) return false;
    store.setItem(SENT_KEY, JSON.stringify({ s: session, k: [...keys, marker].slice(-200) }));
    return true;
  } catch {
    return true;
  }
}

export function track(event: FunnelEvent, options: { path?: string; productId?: number | null } = {}) {
  if (typeof window === "undefined") return;
  const path = (options.path ?? window.location.pathname).slice(0, 300);
  // Área administrativa e área do cliente não entram no funil da loja.
  if (path.startsWith("/admin") || path.startsWith("/cliente")) return;
  const session = sessionId();
  if (!session) return;
  const marker =
    event === "page_view" ? `pv:${path}` : event === "checkout_start" ? "co" : `${event}:${options.productId ?? path}`;
  if (!firstTime(session, marker)) return;
  void trackEvent({
    data: { sessionId: session, event, path, productId: options.productId ?? null },
  }).catch(() => undefined);
}
