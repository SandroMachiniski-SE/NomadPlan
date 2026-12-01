import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import L from "leaflet";
import { afterEach, describe, expect, it, vi } from "vitest";
import MapaPontos from "./MapaPontos";

// O Leaflet de verdade roda no jsdom; o que se confere aqui é o botão "Minha localização".

function definirGeolocalizacao(valor: unknown) {
  Object.defineProperty(navigator, "geolocation", { value: valor, configurable: true });
}

function mapaDeExploracao() {
  return render(
    <MemoryRouter>
      <MapaPontos pontos={[]} aoBuscarNestaArea={() => undefined} />
    </MemoryRouter>,
  );
}

describe("MapaPontos: botão Minha localização", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, "geolocation");
  });

  it("aparece só no modo de exploração", () => {
    const { unmount } = mapaDeExploracao();

    expect(screen.getByRole("button", { name: "Ir para a minha localização" })).toBeTruthy();
    unmount();

    render(
      <MemoryRouter>
        <MapaPontos pontos={[]} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("button", { name: "Ir para a minha localização" })).toBeNull();
  });

  it("leva o mapa até a posição da pessoa, aproxima e marca o lugar", async () => {
    const getCurrentPosition = vi.fn((sucesso: PositionCallback) =>
      sucesso({ coords: { latitude: -26.3, longitude: -48.85 } } as GeolocationPosition),
    );
    definirGeolocalizacao({ getCurrentPosition });
    const flyTo = vi.spyOn(L.Map.prototype, "flyTo").mockReturnThis();

    mapaDeExploracao();
    fireEvent.click(screen.getByRole("button", { name: "Ir para a minha localização" }));

    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(flyTo).toHaveBeenCalledWith([-26.3, -48.85], 15));
    expect(document.querySelector("path.leaflet-interactive, .leaflet-overlay-pane path")).not.toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("não afasta o mapa se a pessoa já está bem mais perto que o zoom padrão", async () => {
    definirGeolocalizacao({
      getCurrentPosition: (sucesso: PositionCallback) => sucesso({ coords: { latitude: -26.3, longitude: -48.85 } } as GeolocationPosition),
    });
    vi.spyOn(L.Map.prototype, "getZoom").mockReturnValue(17);
    const flyTo = vi.spyOn(L.Map.prototype, "flyTo").mockReturnThis();

    mapaDeExploracao();
    fireEvent.click(screen.getByRole("button", { name: "Ir para a minha localização" }));

    await waitFor(() => expect(flyTo).toHaveBeenCalledWith([-26.3, -48.85], 17));
  });

  it("avisa quando o navegador não tem geolocalização", () => {
    definirGeolocalizacao(undefined);
    Reflect.deleteProperty(navigator, "geolocation");

    mapaDeExploracao();
    fireEvent.click(screen.getByRole("button", { name: "Ir para a minha localização" }));

    expect(screen.getByRole("alert").textContent).toBe("Seu navegador não suporta geolocalização.");
  });

  it("avisa quando a pessoa nega a permissão e libera o botão de novo", async () => {
    definirGeolocalizacao({
      getCurrentPosition: (_sucesso: PositionCallback, falha: PositionErrorCallback) =>
        falha({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError),
    });
    const flyTo = vi.spyOn(L.Map.prototype, "flyTo").mockReturnThis();

    mapaDeExploracao();
    const botao = screen.getByRole("button", { name: "Ir para a minha localização" }) as HTMLButtonElement;

    fireEvent.click(botao);

    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Permita o acesso à localização"));
    expect(flyTo).not.toHaveBeenCalled();
    expect(botao.disabled).toBe(false);
  });

  it("fica desabilitado enquanto espera a resposta do aparelho", () => {
    definirGeolocalizacao({ getCurrentPosition: vi.fn() });

    mapaDeExploracao();
    const botao = screen.getByRole("button", { name: "Ir para a minha localização" }) as HTMLButtonElement;

    fireEvent.click(botao);

    expect(botao.disabled).toBe(true);
  });
});
