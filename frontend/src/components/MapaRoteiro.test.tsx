import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import MapaRoteiro, { type ParadaNoMapa } from "./MapaRoteiro";

// O Leaflet de verdade roda no jsdom: não desenha os mapas, mas cria os marcadores e abre os balões.

const ponto: ParadaNoMapa = {
  idPonto: 3,
  nome: "Gruta da Lapa",
  categoria: "Aventura",
  dia: 1,
  numero: 1,
  latitude: -20.38,
  longitude: -43.5,
};

const hospedagem: ParadaNoMapa = {
  idPonto: null,
  nome: "Pousada do Zé",
  categoria: "Hospedagem",
  dia: 1,
  numero: 999,
  pernoite: true,
  latitude: -20.39,
  longitude: -43.51,
};

function montar(paradas: ParadaNoMapa[], comLinks = true) {
  return render(
    <MemoryRouter>
      <MapaRoteiro paradas={paradas} comLinks={comLinks} />
    </MemoryRouter>,
  );
}

const marcadores = () => [...document.querySelectorAll<HTMLElement>(".leaflet-marker-icon")];

describe("MapaRoteiro", () => {
  it("mostra um marcador para cada parada com posição, inclusive a hospedagem digitada (sem ponto)", () => {
    montar([ponto, hospedagem, { ...ponto, idPonto: 4, nome: "Sem posição", latitude: null, longitude: null }]);

    expect(marcadores()).toHaveLength(2);
  });

  it("o balão do ponto cadastrado liga para a página do ponto", () => {
    montar([ponto]);
    fireEvent.click(marcadores()[0]);

    expect(screen.getByText("Ver detalhes").getAttribute("href")).toBe("/pontos/3");
  });

  it("o balão da hospedagem digitada mostra o nome e não tem link (não há página)", () => {
    montar([hospedagem]);
    fireEvent.click(marcadores()[0]);

    expect(screen.getByText(/Pernoite: Pousada do Zé/)).toBeTruthy();
    expect(screen.queryByText("Ver detalhes")).toBeNull();
  });

  it("no link público (sem links) nenhum balão liga para páginas", () => {
    montar([ponto], false);
    fireEvent.click(marcadores()[0]);

    expect(screen.getByText(/1\. Gruta da Lapa/)).toBeTruthy();
    expect(screen.queryByText("Ver detalhes")).toBeNull();
  });

  it("paradas livres com o mesmo nome em números diferentes do dia ganham um marcador cada", () => {
    montar([
      { ...hospedagem, numero: 1, pernoite: false, nome: "Rolê" },
      { ...hospedagem, numero: 2, pernoite: false, nome: "Rolê", latitude: -20.5, longitude: -43.6 },
    ]);

    expect(marcadores()).toHaveLength(2);
  });
});
