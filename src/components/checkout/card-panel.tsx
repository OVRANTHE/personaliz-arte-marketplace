import { useEffect, useId, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, ShieldCheck } from "lucide-react";
import { payCard } from "@/lib/orders.functions";
import { createCardBrick } from "./mercadopago-sdk";
import { friendlyError } from "@/lib/error-message";

export function CardPanel({
  orderId,
  token,
  amount,
  email,
  publicKey,
  maxInstallments,
  onResult,
}: {
  orderId: string;
  token: string | undefined;
  amount: number;
  email: string;
  publicKey: string;
  maxInstallments: number;
  onResult: (result: { status: string; message: string }) => void;
}) {
  const pay = useServerFn(payCard);
  const reactId = useId();
  const containerId = `card-brick-${reactId.replace(/[^a-zA-Z0-9]/g, "")}`;
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  useEffect(() => {
    let cancelled = false;
    let controller: { unmount: () => void } | null = null;
    setReady(false);
    setError("");
    createCardBrick(publicKey, containerId, {
      amount,
      email,
      maxInstallments,
      onReady: () => {
        if (!cancelled) setReady(true);
      },
      onError: (err) => console.error("[Mercado Pago] Brick", err),
      onSubmit: async (formData) => {
        setError("");
        try {
          const identification = formData.payer.identification;
          const result = await pay({
            data: {
              orderId,
              ...(token ? { token } : {}),
              card: {
                token: formData.token,
                installments: formData.installments,
                paymentMethodId: formData.payment_method_id,
                ...(formData.issuer_id != null && formData.issuer_id !== ""
                  ? { issuerId: String(formData.issuer_id) }
                  : {}),
                payerEmail: formData.payer.email || email,
                ...(identification?.number
                  ? {
                      identificationType: identification.type,
                      identificationNumber: identification.number.replace(/\D/g, ""),
                    }
                  : {}),
              },
            },
          });
          onResultRef.current(result);
          if (result.status === "rejected" || result.status === "cancelled") {
            setError(result.message);
            throw new Error(result.message);
          }
        } catch (err) {
          const message =
            friendlyError(err, "Não foi possível processar o cartão.");
          setError(message);
          throw err instanceof Error ? err : new Error(message);
        }
      },
    })
      .then((created) => {
        if (cancelled) created.unmount();
        else controller = created;
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(
            friendlyError(err, "Não foi possível abrir o formulário do cartão."),
          );
      });
    return () => {
      cancelled = true;
      controller?.unmount();
    };
    // Recria o formulário somente se o valor ou a chave mudarem.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publicKey, amount, maxInstallments, containerId]);

  return (
    <div className="card-panel">
      {!ready && !error && (
        <p className="pix-loading" role="status">
          <Loader2 className="spin" />
          Carregando pagamento seguro…
        </p>
      )}
      <div id={containerId} />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <p className="cart-secure">
        <ShieldCheck size={15} />
        Os dados do cartão são enviados direto ao Mercado Pago; a PersonalizArte não os recebe nem
        armazena.
      </p>
    </div>
  );
}
