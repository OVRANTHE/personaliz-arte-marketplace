import { z } from "zod";
import { pointSchema } from "./catalog";

export const productSchema = z.object({
  id: z.number().int().positive().optional(),
  sku: z.string().trim().max(80).optional(),
  name: z.string().trim().min(1, "Informe o nome").max(100),
  description: z.string().trim().min(1, "Informe a descrição").max(1000),
  category: z.string().trim().min(1, "Informe a categoria").max(80),
  price: z.number().positive("O preço deve ser maior que zero").max(99999999).nullable(),
  dimensions: z.string().trim().max(100),
  capacity: z.string().trim().max(100),
  imageNote: z.string().trim().max(200),
  published: z.boolean(),
  featured: z.boolean(),
});

/** Anexos do cliente por personalização (fotos, logos, artes e referências). */
export const MAX_REFERENCE_IMAGES = 5;
export const referenceTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export const personalizationSchema = z.object({
  productId: z.number().int().positive(),
  instructions: z.string().trim().max(1500),
  point: pointSchema.optional(),
});

export const photoTypes = ["image/jpeg", "image/png", "image/webp"];
export const audioTypes = [
  "audio/webm",
  "video/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/vnd.wave",
  "audio/x-m4a",
  "audio/m4a",
  "audio/aac",
];

const audioByExtension: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  webm: "audio/webm",
};

/** Alguns navegadores enviam .m4a/.wav sem tipo: completa pelo nome do arquivo. */
export function withAudioType(file: File): File {
  if (file.type) return file;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const type = audioByExtension[ext];
  return type ? new File([file], file.name, { type, lastModified: file.lastModified }) : file;
}

export const AUDIO_ACCEPT =
  "audio/mpeg,audio/wav,audio/x-wav,audio/ogg,audio/mp4,audio/x-m4a,audio/webm,.mp3,.wav,.ogg,.m4a,.webm";

export function validateMedia(file: File, kind: "photo" | "audio" | "reference") {
  const isAudio = kind === "audio";
  const limit = isAudio || kind === "reference" ? 10 : 5;
  if (file.size === 0 || file.size > limit * 1024 * 1024)
    throw new Error(
      isAudio
        ? "O áudio deve ter até 10 MB."
        : kind === "reference"
          ? `O arquivo "${file.name}" passa de 10 MB.`
          : "A foto deve ter até 5 MB.",
    );
  const allowed = isAudio ? audioTypes : kind === "reference" ? referenceTypes : photoTypes;
  if (!allowed.includes(file.type.split(";")[0] ?? ""))
    throw new Error(
      isAudio
        ? "Use áudio MP3, WAV, OGG, M4A ou WebM."
        : kind === "reference"
          ? "Envie imagens JPG, PNG, WebP ou arquivos PDF."
          : "Use uma imagem JPG, PNG ou WebP.",
    );
}
