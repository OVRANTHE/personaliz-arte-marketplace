import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, className }: { children: ReactNode; className?: string }) => (
    <a className={className}>{children}</a>
  ),
}));

import { HeroCarousel } from "@/components/store/hero-photo";

const slides = [
  {
    src: "/__l5e/assets-v1/missing/tabua-real.png",
    alt: "Tábua gravada",
    product: { slug: "tabua", name: "Tábua gravada", price: "R$ 45,00", bestSeller: true },
  },
  {
    src: "/hero/copo-gravado.jpg",
    alt: "Copo gravado",
    product: { slug: "copo", name: "Copo gravado", price: "R$ 25,00", bestSeller: false },
  },
];

const activeImage = (container: HTMLElement) => container.querySelector("img.hero-photo.is-active");

describe("HeroCarousel", () => {
  it("mostra só a primeira foto ativa e esconde as outras de leitores de tela", () => {
    const { container } = render(<HeroCarousel slides={slides} />);

    expect(activeImage(container)).toHaveAttribute("alt", "Tábua gravada");
    expect(container.querySelectorAll('img[aria-hidden="true"]')).toHaveLength(1);
  });

  it("troca de foto pelas setas e pelas bolinhas", () => {
    const { container } = render(<HeroCarousel slides={slides} />);

    fireEvent.click(screen.getByRole("button", { name: "Próxima foto" }));
    expect(activeImage(container)).toHaveAttribute("alt", "Copo gravado");

    fireEvent.click(screen.getByRole("button", { name: "Próxima foto" }));
    expect(activeImage(container)).toHaveAttribute("alt", "Tábua gravada");

    fireEvent.click(screen.getByRole("button", { name: "Mostrar foto 2 de 2" }));
    expect(activeImage(container)).toHaveAttribute("alt", "Copo gravado");
  });

  it("mostra o produto da foto atual e só chama de mais vendido quem vende", () => {
    render(<HeroCarousel slides={slides} />);
    expect(screen.getByText("Mais vendido")).toBeInTheDocument();
    expect(screen.getByText("R$ 45,00")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Próxima foto" }));
    expect(screen.getByText("Destaque")).toBeInTheDocument();
    expect(screen.queryByText("Mais vendido")).not.toBeInTheDocument();
  });

  it("usa a foto padrão quando não há produtos com foto", () => {
    const { container } = render(<HeroCarousel slides={[]} />);
    expect(activeImage(container)).toHaveAttribute("src", "/sobre/canecas-personalizadas.jpg");
    expect(screen.queryByRole("button", { name: "Próxima foto" })).not.toBeInTheDocument();
  });

  it("troca por uma foto local válida quando a imagem falha", () => {
    const { container } = render(<HeroCarousel slides={slides} />);
    const image = activeImage(container);
    expect(image).not.toBeNull();

    fireEvent.error(image!);

    expect(image).toHaveAttribute("src", "/sobre/canecas-personalizadas.jpg");
  });
});
