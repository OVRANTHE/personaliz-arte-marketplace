import { useEffect, useRef, useState } from "react";
import {
  Crosshair,
  FileText,
  ImagePlus,
  Mic,
  ShoppingBag,
  Square,
  Trash2,
  Upload,
  Zap,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import {
  imagePoint,
  isPurchasable,
  maxPurchasable,
  productPrice,
  type CartItem,
  type PersonalizationPoint,
  type Product,
} from "@/lib/catalog";
import {
  AUDIO_ACCEPT,
  MAX_REFERENCE_IMAGES,
  validateMedia,
  withAudioType,
} from "@/lib/product-schema";
import { friendlyError } from "@/lib/error-message";

const MAX_INSTRUCTIONS = 1500;
import { savePersonalization } from "@/lib/catalog.functions";

export function MarkedPhoto({
  image,
  name,
  point,
  onPoint,
}: {
  image: string;
  name: string;
  point: PersonalizationPoint | null;
  onPoint?: (point: PersonalizationPoint) => void;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [image]);
  const photo = (
    <>
      <img src={image} alt={name} onError={() => setFailed(true)} />
      {point && (
        <svg
          className="photo-marker"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <circle className="marker-halo" cx={point.x} cy={point.y} r="3" />
          <circle className="marker-center" cx={point.x} cy={point.y} r="1" />
        </svg>
      )}
    </>
  );
  if (failed || !image)
    return (
      <div className="photo-unavailable">
        <Crosshair />
        <span>Foto indisponível</span>
      </div>
    );
  return onPoint ? (
    <Button
      type="button"
      variant="ghost"
      className="markable-photo"
      aria-label={`Marcar local de personalização em ${name}`}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        onPoint(e.detail === 0 ? { x: 50, y: 50 } : imagePoint(e.clientX, e.clientY, r));
      }}
    >
      {photo}
    </Button>
  ) : (
    <div className="markable-photo readonly-photo">{photo}</div>
  );
}

type ReferenceFile = { file: File; url: string };

export type AddMode = "cart" | "buy";

export function PersonalizationForm({
  product,
  onAdd,
}: {
  product: Product;
  onAdd: (item: CartItem, mode: AddMode) => void;
}) {
  const allowsPersonalization = product.allowsPersonalization ?? true;
  const limit = maxPurchasable(product);
  const purchasable = isPurchasable(product);
  const [point, setPoint] = useState<PersonalizationPoint | null>(null);
  const [instructions, setInstructions] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [audio, setAudio] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState("");
  const [references, setReferences] = useState<ReferenceFile[]>([]);
  const [recording, setRecording] = useState(false);
  const [starting, setStarting] = useState(false);
  const [busy, setBusy] = useState<AddMode | null>(null);
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const alive = useRef(true);
  const referencesRef = useRef<ReferenceFile[]>([]);
  const save = useServerFn(savePersonalization);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
      referencesRef.current.forEach((r) => URL.revokeObjectURL(r.url));
    };
  }, []);
  useEffect(() => {
    referencesRef.current = references;
  }, [references]);
  useEffect(() => {
    if (!audio) {
      setAudioUrl("");
      return;
    }
    const url = URL.createObjectURL(audio);
    setAudioUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [audio]);
  useEffect(() => {
    setQuantity((q) => Math.max(1, Math.min(Math.max(limit, 1), q)));
  }, [limit]);

  async function startRecording() {
    setError("");
    setStarting(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined")
        throw new Error("Este navegador não permite gravar. Você pode anexar um áudio.");
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = media;
      const mime = ["audio/webm", "audio/mp4", "audio/ogg"].find((t) =>
        MediaRecorder.isTypeSupported(t),
      );
      const rec = new MediaRecorder(media, mime ? { mimeType: mime } : {});
      recorder.current = rec;
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = () => {
        media.getTracks().forEach((t) => t.stop());
        if (!alive.current) return;
        setRecording(false);
        const file = new File(chunks, "personalizacao-audio", { type: rec.mimeType });
        try {
          validateMedia(file, "audio");
          setAudio(file);
        } catch (err) {
          setError(friendlyError(err, "Áudio inválido."));
        }
      };
      rec.onerror = () => {
        media.getTracks().forEach((t) => t.stop());
        if (alive.current) {
          setRecording(false);
          setError("Não foi possível gravar o áudio. Você pode anexar um arquivo.");
        }
      };
      rec.start();
      setRecording(true);
    } catch (err) {
      setError(
        err instanceof Error && err.name === "NotAllowedError"
          ? "Microfone bloqueado. Permita o acesso ou anexe um áudio."
          : friendlyError(err, "Não foi possível acessar o microfone."),
      );
    } finally {
      if (alive.current) setStarting(false);
    }
  }

  function addReferences(files: FileList | null) {
    if (!files?.length) return;
    const incoming = [...files];
    if (references.length + incoming.length > MAX_REFERENCE_IMAGES) {
      setError(`Envie no máximo ${MAX_REFERENCE_IMAGES} arquivos.`);
      return;
    }
    try {
      incoming.forEach((file) => validateMedia(file, "reference"));
      setReferences((current) => [
        ...current,
        ...incoming.map((file) => ({ file, url: URL.createObjectURL(file) })),
      ]);
      setError("");
    } catch (err) {
      setError(friendlyError(err, "Imagem inválida."));
    }
  }

  function removeReference(index: number) {
    setReferences((current) => {
      const target = current[index];
      if (target) URL.revokeObjectURL(target.url);
      return current.filter((_, n) => n !== index);
    });
  }

  async function submit(mode: AddMode) {
    setError("");
    setBusy(mode);
    try {
      if (!purchasable)
        throw new Error(
          product.price === null
            ? "Este produto é sob consulta. Fale com a loja pelo WhatsApp."
            : "Produto esgotado no momento.",
        );
      if (quantity > limit) throw new Error(`Só há ${limit} unidade(s) disponível(is).`);
      let customizationId: string | undefined;
      if (allowsPersonalization && (point || audio || references.length)) {
        const data = new FormData();
        data.set(
          "details",
          JSON.stringify({ productId: product.id, instructions, ...(point ? { point } : {}) }),
        );
        if (audio) data.set("audio", audio);
        references.forEach((r) => data.append("references", r.file));
        // Guardar foto marcada/áudio/anexos é opcional: se o armazenamento não
        // estiver disponível, o produto entra no carrinho mesmo assim, com o
        // texto e o ponto marcado.
        try {
          const result = await save({ data });
          customizationId = result.id;
        } catch (err) {
          console.warn("[personalização] Não foi possível guardar os anexos.", err);
        }
      }
      onAdd(
        {
          productId: product.id,
          quantity,
          personalization: allowsPersonalization ? instructions.trim() : "",
          ...(allowsPersonalization && point ? { point } : {}),
          ...(customizationId
            ? { customizationId, hasAudio: !!audio, hasReferences: references.length > 0 }
            : {}),
        },
        mode,
      );
    } catch (err) {
      setError(friendlyError(err, "Não foi possível adicionar. Sua personalização foi mantida."));
    } finally {
      if (alive.current) setBusy(null);
    }
  }

  const disabled = !!busy || recording || starting;
  return (
    <form
      className="product-form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit("cart");
      }}
    >
      {allowsPersonalization && (
        <>
          <div className="personalization-photo-heading">
            <strong>1. Marque o local da personalização (opcional)</strong>
            {point && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title="Remover marcação"
                aria-label="Remover marcação"
                onClick={() => setPoint(null)}
              >
                <Trash2 />
              </Button>
            )}
          </div>
          <MarkedPhoto image={product.image} name={product.name} point={point} onPoint={setPoint} />
          {product.imageNote && <p className="photo-caption">{product.imageNote}</p>}
          {point && (
            <p className="point-summary">
              Local marcado: {point.x.toFixed(1)}% da esquerda · {point.y.toFixed(1)}% do topo
            </p>
          )}
          <label>
            2. Escreva sua ideia
            <textarea
              aria-label="Detalhes da personalização"
              aria-describedby="personalization-counter"
              placeholder="Nome, frase, data, fonte, cores e detalhes da sua ideia"
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              maxLength={MAX_INSTRUCTIONS}
            />
            <span
              id="personalization-counter"
              className={`char-counter${instructions.length >= MAX_INSTRUCTIONS * 0.9 ? " is-near" : ""}`}
              aria-live="polite"
            >
              {instructions.length}/{MAX_INSTRUCTIONS} caracteres
            </span>
          </label>
          <div className="audio-panel">
            <strong>3. Prefere falar? Grave ou anexe um áudio</strong>
            <div className="audio-actions">
              <Button
                type="button"
                variant={recording ? "destructive" : "outline"}
                disabled={!!busy || starting}
                onClick={() => (recording ? recorder.current?.stop() : void startRecording())}
              >
                {recording ? <Square /> : <Mic />}
                {recording
                  ? "Parar gravação"
                  : starting
                    ? "Acessando microfone…"
                    : audio
                      ? "Regravar áudio"
                      : "Gravar áudio explicando"}
              </Button>
              <label className="audio-upload">
                <Upload />
                Anexar áudio
                <input
                  type="file"
                  aria-label="Anexar áudio (MP3, WAV, OGG ou M4A)"
                  accept={AUDIO_ACCEPT}
                  disabled={recording || !!busy || starting}
                  onChange={(e) => {
                    const picked = e.target.files?.[0];
                    if (!picked) return;
                    const file = withAudioType(picked);
                    try {
                      validateMedia(file, "audio");
                      setAudio(file);
                      setError("");
                    } catch (err) {
                      setError(friendlyError(err, "Áudio inválido."));
                    }
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
            {recording && (
              <p role="status" className="recording-status">
                Gravação em andamento
              </p>
            )}
            <p className="photo-caption">
              Grave pelo microfone ou anexe MP3, WAV, OGG ou M4A (até 10 MB). Ouça antes de
              adicionar ao carrinho e regrave se quiser.
            </p>
            {audioUrl && (
              <div className="audio-preview">
                <audio controls src={audioUrl} aria-label="Ouvir o áudio antes de enviar" />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Remover áudio"
                  title="Remover áudio"
                  onClick={() => setAudio(null)}
                >
                  <Trash2 />
                </Button>
              </div>
            )}
          </div>
          <div className="audio-panel">
            <strong>
              4. Anexe fotos, logos, artes ou referências (até {MAX_REFERENCE_IMAGES})
            </strong>
            <p className="photo-caption">
              Logotipo, foto, arte pronta ou uma referência do resultado que você imagina. JPG, PNG,
              WebP ou PDF até 10 MB cada.
            </p>
            {references.length < MAX_REFERENCE_IMAGES && (
              <label className="audio-upload">
                <ImagePlus />
                Adicionar arquivo
                <input
                  type="file"
                  aria-label="Anexar arquivo"
                  accept="image/jpeg,image/png,image/webp,application/pdf,.pdf"
                  multiple
                  disabled={!!busy}
                  onChange={(e) => {
                    addReferences(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
            {references.length > 0 && (
              <div className="reference-grid">
                {references.map((r, index) => (
                  <figure key={r.url} className="reference-thumb" title={r.file.name}>
                    {r.file.type === "application/pdf" ? (
                      <span className="reference-file">
                        <FileText />
                        <small>{r.file.name}</small>
                      </span>
                    ) : (
                      <img src={r.url} alt={`Anexo ${index + 1}: ${r.file.name}`} />
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remover ${r.file.name}`}
                      onClick={() => removeReference(index)}
                    >
                      <Trash2 />
                    </Button>
                  </figure>
                ))}
              </div>
            )}
          </div>
        </>
      )}
      <label>
        Quantidade
        <input
          type="number"
          aria-label="Quantidade"
          min={1}
          max={Math.max(1, limit)}
          required
          value={quantity}
          disabled={!purchasable}
          onChange={(e) =>
            setQuantity(Math.max(1, Math.min(Math.max(1, limit), Number(e.target.value) || 1)))
          }
        />
      </label>
      {allowsPersonalization && (
        <p className="cart-disclaimer">
          Marcação, áudio e arquivos anexados ficam guardados com seu pedido em link privado. A arte
          é confirmada pela loja antes da produção.
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="product-form-actions">
        <Button type="submit" size="store" disabled={disabled || !purchasable}>
          {busy === "cart" ? (
            "Guardando personalização…"
          ) : (
            <>
              <ShoppingBag />
              Adicionar ao carrinho ·{" "}
              {productPrice(product.price === null ? null : product.price * quantity)}
            </>
          )}
        </Button>
        <Button
          type="button"
          size="store"
          variant="outline"
          disabled={disabled || !purchasable}
          onClick={() => void submit("buy")}
        >
          {busy === "buy" ? (
            "Preparando…"
          ) : (
            <>
              <Zap />
              Comprar agora
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
