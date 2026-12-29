import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import EscolherCidade from "./EscolherCidade";

const chamadas = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock("../services/api", () => ({ default: chamadas }));
vi.mock("../context/useAuth", () => ({ useAuth: () => ({ autenticado: true }) }));

const cusco = {
  cidade: "Cusco", uf: null, pais: "PE", regiao: "Cuzco", latitude: -13.5, longitude: -71.9, codigoIbge: 103941584,
  pontos: 40, disponivel: true, preparo: null,
};

function abrir(props: Partial<Parameters<typeof EscolherCidade>[0]> = {}) {
  const aoEscolher = vi.fn();
  render(
    <MemoryRouter>
      <EscolherCidade aoEscolher={aoEscolher} aoFechar={vi.fn()} {...props} />
    </MemoryRouter>,
  );
  return aoEscolher;
}

function buscar(texto: string) {
  fireEvent.change(screen.getByLabelText("Nome da cidade"), { target: { value: texto } });
  fireEvent.click(screen.getByRole("button", { name: "Buscar cidade" }));
}

describe("EscolherCidade", () => {
  beforeEach(() => {
    chamadas.get.mockReset().mockResolvedValue({ data: { dados: [cusco], semServidorDeMapas: false } });
    chamadas.post.mockReset().mockResolvedValue({ data: { estado: "pronta" } });
  });

  it("começa no Brasil e procura no país do botão marcado", async () => {
    const aoEscolher = abrir();
    expect(screen.getByRole("button", { name: "Brasil" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Peru" }));
    buscar("Cusco");

    expect(await screen.findByText("Cusco, Cuzco")).toBeTruthy();
    expect(chamadas.get).toHaveBeenCalledWith("/cidades/buscar", { params: { q: "Cusco", pais: "PE" } });

    fireEvent.click(screen.getByRole("button", { name: "Ver lugares" }));
    expect(aoEscolher).toHaveBeenCalledWith("Cusco", cusco);
  });

  it("trocar de país tira da tela os resultados do anterior", async () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "Peru" }));
    buscar("Cusco");
    await screen.findByText("Cusco, Cuzco");

    fireEvent.click(screen.getByRole("button", { name: "Chile" }));
    expect(screen.queryByText("Cusco, Cuzco")).toBeNull();
  });

  it("com o país escolhido fora do painel, não repete os botões e já procura o texto digitado", async () => {
    abrir({ pais: "PE", textoInicial: "Cusco" });

    expect(screen.queryByRole("group", { name: "País do destino" })).toBeNull();
    await waitFor(() => expect(chamadas.get).toHaveBeenCalledWith("/cidades/buscar", { params: { q: "Cusco", pais: "PE" } }));
  });

  it("cidade de fora ainda sem lugares é preparada pelo código", async () => {
    chamadas.get.mockResolvedValue({ data: { dados: [{ ...cusco, pontos: 0, disponivel: false }], semServidorDeMapas: false } });
    const aoEscolher = abrir({ pais: "PE" });
    buscar("Cusco");

    fireEvent.click(await screen.findByRole("button", { name: "Carregar esta cidade" }));
    await waitFor(() => expect(aoEscolher).toHaveBeenCalled());
    expect(chamadas.post).toHaveBeenCalledWith("/cidades/preparar", { codigoIbge: 103941584 });
  });
});
