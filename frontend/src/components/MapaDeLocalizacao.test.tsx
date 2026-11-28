import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import L from "leaflet";
import { afterEach, describe, expect, it, vi } from "vitest";
import MapaDeLocalizacaoCarregavel from "./MapaDeLocalizacaoCarregavel";
import type { MapaDeLocalizacaoProps, Posicao } from "./MapaDeLocalizacao";

// O Leaflet de verdade roda no jsdom: não desenha o mapa (não há tamanho de tela), mas trata os cliques
// e as mudanças de posição, que é o que este componente faz.

const esperar = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));

async function mapaNaTela() {
  await waitFor(() => expect(document.querySelector(".mapa-localizacao .leaflet-container")).not.toBeNull());

  return document.querySelector(".mapa-localizacao .leaflet-container") as HTMLElement;
}

/** O mapa ligado a um estado, como no formulário: o que o mapa marca volta como posição. */
function ComEstado({ aoMarcar, foco = null }: { aoMarcar?: (latitude: number, longitude: number) => void; foco?: MapaDeLocalizacaoProps["foco"] }) {
  const [posicao, setPosicao] = useState<Posicao | null>(null);

  return (
    <>
      <button type="button" onClick={() => setPosicao({ latitude: -26.3, longitude: -48.8 })}>
        posição digitada
      </button>
      <MapaDeLocalizacaoCarregavel
        posicao={posicao}
        foco={foco}
        aoMarcar={(latitude, longitude) => {
          aoMarcar?.(latitude, longitude);
          setPosicao({ latitude, longitude });
        }}
      />
    </>
  );
}

describe("MapaDeLocalizacao", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("mostra o aviso de carregamento enquanto o Leaflet chega e depois o mapa sem pino", async () => {
    render(<MapaDeLocalizacaoCarregavel posicao={null} foco={null} aoMarcar={() => undefined} />);

    expect(screen.getByText("Carregando mapa...")).toBeTruthy();
    await mapaNaTela();
    expect(document.querySelector(".leaflet-marker-icon")).toBeNull();
  });

  it("com posição, mostra o pino", async () => {
    render(<MapaDeLocalizacaoCarregavel posicao={{ latitude: -26.3, longitude: -48.8 }} foco={null} aoMarcar={() => undefined} />);

    await mapaNaTela();
    expect(document.querySelector(".leaflet-marker-icon")).not.toBeNull();
  });

  it("um clique marca o lugar, com 6 casas decimais, depois da espera do duplo clique", async () => {
    const aoMarcar = vi.fn();
    render(<MapaDeLocalizacaoCarregavel posicao={null} foco={null} aoMarcar={aoMarcar} />);
    const mapa = await mapaNaTela();

    fireEvent.click(mapa, { clientX: 10, clientY: 10 });
    expect(aoMarcar).not.toHaveBeenCalled();

    await waitFor(() => expect(aoMarcar).toHaveBeenCalledTimes(1));
    const [latitude, longitude] = aoMarcar.mock.calls[0];
    expect(Number.isFinite(latitude) && Number.isFinite(longitude)).toBe(true);
    expect(latitude).toBe(Math.round(latitude * 1e6) / 1e6);
  });

  it("duplo clique só aproxima: não marca nada", async () => {
    const aoMarcar = vi.fn();
    render(<MapaDeLocalizacaoCarregavel posicao={null} foco={null} aoMarcar={aoMarcar} />);
    const mapa = await mapaNaTela();

    fireEvent.click(mapa, { clientX: 10, clientY: 10 });
    fireEvent.click(mapa, { clientX: 10, clientY: 10 });
    fireEvent.dblClick(mapa, { clientX: 10, clientY: 10 });
    await esperar(400);

    expect(aoMarcar).not.toHaveBeenCalled();
  });

  it("posição que vem de fora leva o mapa até ela; a marcada no próprio mapa não move o mapa", async () => {
    const aoMarcar = vi.fn();
    render(<ComEstado aoMarcar={aoMarcar} />);
    const mapa = await mapaNaTela();
    const setView = vi.spyOn(L.Map.prototype, "setView");

    fireEvent.click(screen.getByRole("button", { name: "posição digitada" }));
    await waitFor(() => expect(setView).toHaveBeenCalledWith([-26.3, -48.8], 17));

    setView.mockClear();
    fireEvent.click(mapa, { clientX: 10, clientY: 10 });
    await waitFor(() => expect(aoMarcar).toHaveBeenCalledTimes(1));
    await esperar(50);

    expect(setView).not.toHaveBeenCalled();
  });

  it("um foco novo leva o mapa até a cidade, no zoom pedido", async () => {
    const { rerender } = render(<ComEstado />);
    await mapaNaTela();
    const setView = vi.spyOn(L.Map.prototype, "setView");

    rerender(<ComEstado foco={{ latitude: -26.3045, longitude: -48.8487, zoom: 13, pedido: 1 }} />);

    await waitFor(() => expect(setView).toHaveBeenCalledWith([-26.3045, -48.8487], 13));
  });
});
