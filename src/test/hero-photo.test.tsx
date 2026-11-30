import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { HeroPhoto } from "@/components/store/hero-photo";

const missingPhoto = "/__l5e/assets-v1/missing/tabua-real.png";

describe("HeroPhoto", () => {
  it("não expõe a legenda da foto como texto alternativo visível", () => {
    const { container } = render(<HeroPhoto src={missingPhoto} />);

    expect(container.querySelector("img.hero-photo")).toHaveAttribute("alt", "");
  });

  it("troca por uma foto local válida quando a imagem remota falha", () => {
    const { container } = render(<HeroPhoto src={missingPhoto} />);
    const image = container.querySelector("img.hero-photo");
    expect(image).not.toBeNull();

    fireEvent.error(image!);

    expect(image).toHaveAttribute("src", "/catalogo/tabua-retangular-44cm.jpg");
  });
});
