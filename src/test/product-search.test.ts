import { describe, expect, it } from "vitest";
import { filterProducts, heroProducts, productInCategory, type Product } from "@/lib/catalog";

const make = (
  id: number,
  name: string,
  category: string,
  extra: Partial<Product> = {},
): Product => ({
  id,
  sku: `SKU-${id}`,
  slug: `p-${id}`,
  name,
  description: "",
  price: 10,
  category,
  image: "",
  dimensions: "",
  capacity: "",
  imageNote: "",
  ...extra,
});

const catalog: Product[] = [
  make(1, "Tábua retangular grande", "Tábuas", { dimensions: "44,5 × 29 × 1,5 cm" }),
  make(2, "Garrafa  térmica 700 ml", "Copos e garrafas", { capacity: "700 ml" }),
  make(3, "Copo 500 ml", "Copos e garrafas"),
  make(4, "KIt churrasco", "Churrasco", { description: "Conjunto de faca e garfo de churrasco." }),
  make(5, "Caneca Choop", "Personalizados"),
  make(6, "Copo americano", "Personalizados"),
  make(7, "Copo dose", "Personalizados"),
  make(8, "Faca churrasco", "Personalizados"),
  make(9, "Faca", "Personalizados"),
  make(10, "Carderno", "Personalizados"),
  make(11, "Velas", "Personalizados"),
];
const ids = (list: Product[]) => list.map((p) => p.id);

describe("categorias inteligentes", () => {
  it("mostra em Copos e garrafas os copos, garrafas e canecas de outras categorias", () => {
    expect(ids(filterProducts("", "Copos e garrafas", catalog))).toEqual([2, 3, 5, 6, 7]);
  });

  it("aceita o slug da categoria", () => {
    expect(ids(filterProducts("", "copos-e-garrafas", catalog))).toEqual([2, 3, 5, 6, 7]);
  });

  it("puxa facas para Churrasco e mantém o produto na categoria original", () => {
    expect(ids(filterProducts("", "Churrasco", catalog))).toEqual([4, 8, 9]);
    expect(productInCategory(catalog[8]!, "Personalizados")).toBe(true);
  });

  it("não mistura categorias sem relação", () => {
    expect(ids(filterProducts("", "Tábuas", catalog))).toEqual([1]);
  });
});

describe("busca inteligente", () => {
  it("encontra por palavras fora de ordem e com plural", () => {
    expect(ids(filterProducts("garrafa 700", "Todos", catalog))).toEqual([2]);
    // A garrafa entra por estar na categoria "Copos e garrafas", mas por último.
    expect(ids(filterProducts("copos", "Todos", catalog))).toEqual([3, 6, 7, 2]);
  });

  it("ignora acentos, maiúsculas e '700ml' junto", () => {
    expect(ids(filterProducts("TABUA", "Todos", catalog))).toEqual([1]);
    expect(ids(filterProducts("700ml", "Todos", catalog))).toEqual([2]);
  });

  it("aceita um erro de digitação em palavras longas", () => {
    expect(ids(filterProducts("caderno", "Todos", catalog))).toEqual([10]);
  });

  it("completa enquanto a pessoa digita", () => {
    expect(ids(filterProducts("can", "Todos", catalog))).toEqual([5]);
  });

  it("coloca primeiro quem tem a palavra no nome", () => {
    // O kit só cita "faca" na descrição, então vem depois.
    expect(ids(filterProducts("faca", "Todos", catalog))).toEqual([8, 9, 4]);
  });

  it("não encontra o que não existe", () => {
    expect(filterProducts("bicicleta", "Todos", catalog)).toEqual([]);
  });
});

describe("produtos do carrossel do hero", () => {
  const withPhoto = (p: Product) => ({ ...p, image: `/fotos/${p.id}.jpg` });
  const shop = catalog.map(withPhoto);

  it("coloca os mais vendidos primeiro, na ordem do ranking, e no máximo 5", () => {
    const picked = heroProducts(shop, [7, 3, 999]);
    expect(picked.map((r) => r.product.id)).toEqual([7, 3, 1, 2, 4]);
    expect(picked.map((r) => r.bestSeller)).toEqual([true, true, false, false, false]);
  });

  it("sem vendas usa os destaques antes do resto", () => {
    const featured = shop.map((p) => (p.id === 9 ? { ...p, featured: true } : p));
    expect(heroProducts(featured, []).map((r) => r.product.id)).toEqual([9, 1, 2, 3, 4]);
  });

  it("ignora produtos sem foto", () => {
    const partial = [...shop.slice(0, 2), ...catalog.slice(2)];
    expect(heroProducts(partial, [5]).map((r) => r.product.id)).toEqual([1, 2]);
  });
});
