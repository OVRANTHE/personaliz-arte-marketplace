import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getStoreOrderTelegram } from "@/lib/checkout.functions";

const WAIT_MS = 3 * 60_000;

/**
 * Converte https://t.me/<bot>?start=<código> no link do app (tg://), que abre
 * o Telegram direto, sem a página intermediária "Open in Telegram" do t.me.
 */
export function telegramAppUrl(webUrl: string) {
  try {
    const url = new URL(webUrl);
    const bot = url.pathname.replace(/^\//, "");
    if (url.hostname !== "t.me" || !/^\w{5,32}$/.test(bot)) return null;
    const app = new URLSearchParams({ domain: bot });
    const start = url.searchParams.get("start");
    if (start) app.set("start", start);
    return `tg://resolve?${app.toString()}`;
  } catch {
    return null;
  }
}

/**
 * "Receber avisos no Telegram". Depois do toque, confere a cada 3 s se o
 * cliente já tocou em Iniciar no bot e mostra "Avisos ativados". Some
 * sozinho quando o GestECH não tem bot configurado.
 */
export function TelegramConnect({
  orderId,
  token,
  paid = false,
}: {
  orderId: string;
  token: string;
  paid?: boolean;
}) {
  const fetchStatus = useServerFn(getStoreOrderTelegram);
  const [waitingSince, setWaitingSince] = useState<number | null>(null);
  const status = useQuery({
    queryKey: ["telegram", orderId],
    queryFn: () => fetchStatus({ data: { orderId, token } }),
    retry: false,
    refetchInterval: (q) =>
      waitingSince !== null && !q.state.data?.linked && Date.now() - waitingSince < WAIT_MS
        ? 3000
        : false,
  });
  const linked = status.data?.linked ?? false;

  useEffect(() => {
    if (linked) setWaitingSince(null);
  }, [linked]);

  if (!status.data?.enabled || !status.data.url) return null;
  const webUrl = status.data.url;
  const appUrl = telegramAppUrl(webUrl);

  if (linked)
    return (
      <div className="flex items-start gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-left text-sm">
        <CheckCircle2 className="size-5 shrink-0 text-emerald-600" />
        <p>
          <strong>Avisos ativados no Telegram.</strong>{" "}
          {paid
            ? "Você vai receber por lá as próximas atualizações deste pedido."
            : "Assim que o pagamento for aprovado, você recebe a confirmação por lá."}
        </p>
      </div>
    );

  return (
    <div className="space-y-2 rounded-lg border bg-card p-4 text-left">
      <p className="text-sm font-semibold">📲 Quer acompanhar este pedido pelo Telegram?</p>
      <p className="text-xs text-muted-foreground">
        Toque no botão, depois em <strong>Iniciar</strong> no Telegram. Avisamos quando o pagamento
        for aprovado.
      </p>
      <Button asChild variant="outline" className="w-full">
        <a
          href={appUrl ?? webUrl}
          {...(appUrl ? {} : { target: "_blank", rel: "noopener noreferrer" })}
          onClick={() => setWaitingSince(Date.now())}
        >
          <Send />
          Receber avisos no Telegram
        </a>
      </Button>
      {waitingSince !== null && (
        <p role="status" className="text-xs text-muted-foreground">
          Aguardando você tocar em Iniciar no Telegram…
          {appUrl && (
            <>
              {" "}
              Não abriu?{" "}
              <a
                href={webUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2"
              >
                Abrir pelo navegador
              </a>
            </>
          )}
        </p>
      )}
    </div>
  );
}
