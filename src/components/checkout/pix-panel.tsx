import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, ExternalLink, Loader2, QrCode, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { startPix } from "@/lib/orders.functions";
import type { PaymentView } from "@/lib/order-status";
import { friendlyError } from "@/lib/error-message";

function useCountdown(target: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!target) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [target]);
  if (!target) return null;
  const remaining = Math.max(0, new Date(target).getTime() - now);
  const minutes = Math.floor(remaining / 60_000);
  const seconds = Math.floor((remaining % 60_000) / 1000);
  return {
    remaining,
    label: `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`,
  };
}

export function PixPanel({
  orderId,
  token,
  existing,
  onCreated,
}: {
  orderId: string;
  token: string | undefined;
  existing: PaymentView | null;
  onCreated: () => void;
}) {
  const generate = useServerFn(startPix);
  const usable =
    existing?.method === "pix" &&
    existing.status === "pending" &&
    existing.pix &&
    (!existing.pix.expiresAt || new Date(existing.pix.expiresAt).getTime() > Date.now())
      ? existing
      : null;
  const [payment, setPayment] = useState<PaymentView | null>(usable);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const requested = useRef(false);
  const countdown = useCountdown(payment?.pix?.expiresAt ?? null);

  async function create() {
    setBusy(true);
    setError("");
    try {
      const result = await generate({ data: { orderId, ...(token ? { token } : {}) } });
      setPayment(result);
      onCreated();
    } catch (err) {
      setError(friendlyError(err, "Não foi possível gerar o PIX."));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (payment || requested.current) return;
    requested.current = true;
    void create();
    // Gera o PIX uma única vez ao abrir o painel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function copy() {
    if (!payment?.pix) return;
    try {
      await navigator.clipboard.writeText(payment.pix.qrCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Não foi possível copiar. Selecione o código e copie manualmente.");
    }
  }

  if (busy && !payment) {
    return (
      <div className="pix-panel pix-loading" role="status">
        <Loader2 className="spin" />
        Gerando QR Code PIX…
      </div>
    );
  }

  if (!payment?.pix) {
    return (
      <div className="pix-panel">
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <Button onClick={() => void create()} disabled={busy}>
          <QrCode />
          Gerar PIX
        </Button>
      </div>
    );
  }

  const expired = countdown?.remaining === 0;
  return (
    <div className="pix-panel">
      {expired ? (
        <div className="pix-expired">
          <p>Este código PIX expirou.</p>
          <Button variant="outline" onClick={() => void create()} disabled={busy}>
            <RefreshCw />
            Gerar novo código
          </Button>
        </div>
      ) : (
        <>
          {payment.pix.qrCodeBase64 ? (
            <img
              className="pix-qr"
              src={`data:image/png;base64,${payment.pix.qrCodeBase64}`}
              alt="QR Code PIX para pagamento"
              width={220}
              height={220}
            />
          ) : (
            <QrCode className="pix-qr-placeholder" />
          )}
          <ol className="pix-steps">
            <li>Abra o app do seu banco e escolha pagar com PIX.</li>
            <li>Escaneie o QR Code ou use o código copia e cola.</li>
            <li>A confirmação aparece aqui automaticamente.</li>
          </ol>
          <label className="pix-code-label" htmlFor="pix-code">
            PIX copia e cola
          </label>
          <div className="pix-code">
            <input
              id="pix-code"
              readOnly
              value={payment.pix.qrCode}
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button type="button" onClick={() => void copy()}>
              {copied ? <Check /> : <Copy />}
              {copied ? "Copiado" : "Copiar"}
            </Button>
          </div>
          {countdown && <p className="pix-timer">Expira em {countdown.label}</p>}
          {payment.pix.ticketUrl && (
            <a
              className="section-link"
              href={payment.pix.ticketUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Abrir comprovante de cobrança
              <ExternalLink size={13} />
            </a>
          )}
          <p className="pix-waiting" role="status">
            <Loader2 className="spin" size={15} />
            Aguardando confirmação do pagamento…
          </p>
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
