// Carregamento do SDK JS v2 do Mercado Pago (tokenização do cartão no navegador).
// Os dados do cartão nunca passam pelo nosso servidor: recebemos só o token.

export type CardBrickFormData = {
  token: string;
  payment_type_id?: string;
  issuer_id?: string | number | null;
  payment_method_id: string;
  transaction_amount: number;
  installments: number;
  payer: { email: string; identification?: { type: string; number: string } | null };
};

type BrickController = { unmount: () => void };

type BricksBuilder = {
  create: (
    brick: "cardPayment",
    containerId: string,
    settings: {
      initialization: { amount: number; payer?: { email?: string } };
      customization?: {
        paymentMethods?: {
          creditCard?: "all";
          debitCard?: "all";
          maxInstallments?: number;
          minInstallments?: number;
        };
        visual?: {
          style?: { theme?: "default" | "dark" | "bootstrap" | "flat" };
          hidePaymentButton?: boolean;
        };
      };
      callbacks: {
        onReady?: () => void;
        onSubmit: (formData: CardBrickFormData) => Promise<void>;
        onError?: (error: unknown) => void;
      };
    },
  ) => Promise<BrickController>;
};

type MercadoPagoInstance = { bricks: () => BricksBuilder };

declare global {
  interface Window {
    MercadoPago?: new (publicKey: string, options?: { locale?: string }) => MercadoPagoInstance;
  }
}

const SDK_URL = "https://sdk.mercadopago.com/js/v2";
let loading: Promise<void> | null = null;

export function loadMercadoPagoSdk(): Promise<void> {
  if (typeof window === "undefined")
    return Promise.reject(new Error("Disponível apenas no navegador."));
  if (window.MercadoPago) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SDK_URL}"]`);
    const script = existing ?? document.createElement("script");
    script.addEventListener("load", () => resolve(), { once: true });
    script.addEventListener(
      "error",
      () => {
        loading = null;
        reject(new Error("Não foi possível carregar o Mercado Pago. Verifique sua conexão."));
      },
      { once: true },
    );
    if (!existing) {
      script.src = SDK_URL;
      script.async = true;
      document.head.appendChild(script);
    }
  });
  return loading;
}

export async function createCardBrick(
  publicKey: string,
  containerId: string,
  options: {
    amount: number;
    email: string;
    maxInstallments: number;
    onReady: () => void;
    onSubmit: (formData: CardBrickFormData) => Promise<void>;
    onError: (error: unknown) => void;
  },
) {
  await loadMercadoPagoSdk();
  const MercadoPago = window.MercadoPago;
  if (!MercadoPago) throw new Error("Mercado Pago indisponível.");
  const mp = new MercadoPago(publicKey, { locale: "pt-BR" });
  return mp.bricks().create("cardPayment", containerId, {
    initialization: { amount: options.amount, payer: { email: options.email } },
    customization: {
      // Crédito e débito (o débito aparece para bandeiras/emissores que o Mercado Pago suporta).
      paymentMethods: {
        creditCard: "all",
        debitCard: "all",
        maxInstallments: options.maxInstallments,
        minInstallments: 1,
      },
      visual: { style: { theme: "default" } },
    },
    callbacks: { onReady: options.onReady, onSubmit: options.onSubmit, onError: options.onError },
  });
}
