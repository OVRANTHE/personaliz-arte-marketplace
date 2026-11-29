// Biblioteca de fotos reais da loja, servidas de /public/catalogo.
// Origem: pasta "imagem produtos/" (fotos de WhatsApp de 23/11/2026).
// O painel usa esta lista para importar as fotos para o Storage do produto;
// a vitrine nunca lê daqui (só do Storage), então trocar a lista é seguro.

export type LibraryImage = {
  file: string;
  title: string;
  /** SKUs dos produtos a que a foto pertence. */
  skus: string[];
  /** Foto principal sugerida para o primeiro SKU da lista. */
  main: boolean;
  note?: string;
};

export const imageLibrary: LibraryImage[] = [
  {
    file: "tabua-retangular-44cm.jpg",
    title: "Tábua de corte bambu 44,5 cm",
    skus: ["TAB-RET-G"],
    main: true,
  },
  {
    file: "tabua-retangular-33cm.jpg",
    title: "Tábua de corte bambu 33,5 cm",
    skus: ["TAB-RET-P"],
    main: true,
  },
  {
    file: "tabua-redonda-24cm.jpg",
    title: "Tábua redonda bambu 24 × 24 cm",
    skus: ["TAB-RED"],
    main: true,
  },
  {
    file: "tabuas-gravadas.jpg",
    title: "Tábuas gravadas (exemplo de personalização)",
    skus: ["TAB-RET-G", "TAB-RET-P"],
    main: false,
  },
  {
    file: "garrafas-termicas-mori.jpg",
    title: "Garrafas térmicas com alça (branca e azul)",
    skus: ["GAR-700"],
    main: true,
  },
  {
    file: "copo-termico-taca.jpg",
    title: "Copo térmico taça com tampa (branco e pink)",
    skus: ["COP-350"],
    main: true,
  },
  {
    file: "copos-termicos-pequenos.jpg",
    title: "Copos térmicos pequenos (verde, azul e rosa)",
    skus: ["COP-350"],
    main: false,
    note: "Confirme a capacidade antes de usar.",
  },
  {
    file: "copos-termicos-473ml.jpg",
    title: "Copos térmicos 473 ml (preto, vermelho, amarelo e pink)",
    skus: ["COP-TER-473"],
    main: true,
  },
  {
    file: "copo-termico-gravado.jpg",
    title: "Copo térmico gravado (exemplo de personalização)",
    skus: ["COP-TER-473"],
    main: false,
  },
  {
    file: "kit-churrasco-caerus.jpg",
    title: 'Kit churrasco Caerus (faca 7" e garfo 5")',
    skus: ["CHU-FGC"],
    main: true,
  },
];

export const libraryUrl = (file: string) => `/catalogo/${file}`;

/** Fotos sugeridas para um produto, principal primeiro. */
export function suggestedImages(sku: string) {
  return imageLibrary
    .filter((image) => image.skus.includes(sku))
    .sort((a, b) => Number(b.main && b.skus[0] === sku) - Number(a.main && a.skus[0] === sku));
}

/** Baixa a foto da biblioteca no navegador e devolve um File pronto para upload. */
export async function libraryFile(image: LibraryImage): Promise<File> {
  const response = await fetch(libraryUrl(image.file));
  if (!response.ok) throw new Error(`Não foi possível abrir ${image.file}.`);
  const blob = await response.blob();
  return new File([blob], image.file, { type: blob.type || "image/jpeg" });
}
