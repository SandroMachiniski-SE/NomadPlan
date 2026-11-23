import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MapaDeLocalizacaoProps } from "../components/MapaDeLocalizacao";
import PontoFormulario from "./PontoFormulario";

const servicos = vi.hoisted(() => ({ localizarEndereco: vi.fn(), cidadePerto: vi.fn() }));

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() }, urlDoArquivo: (c: string) => c }));
vi.mock("../services/cidades", () => servicos);

// O Leaflet não roda no jsdom: o mapa de mentira mostra o pino e tem um botão que "clica" no mapa.
vi.mock("../components/MapaDeLocalizacaoCarregavel", () => ({
  default: ({ posicao, aoMarcar }: MapaDeLocalizacaoProps) => (
    <div>
      <p>{posicao ? `pino: ${posicao.latitude}, ${posicao.longitude}` : "sem pino"}</p>
      <button type="button" onClick={() => aoMarcar(-26.3, -48.84)}>
        clicar no mapa
      </button>
    </div>
  ),
}));

const NO_ENDERECO = {
  latitude: -26.30451,
  longitude: -48.84553,
  descricao: "Rua do Príncipe, 123, Centro, Joinville/SC",
  precisao: "endereco",
};

function abrir() {
  render(
    <MemoryRouter initialEntries={["/pontos/novo"]}>
      <Routes>
        <Route path="/pontos/novo" element={<PontoFormulario />} />
      </Routes>
    </MemoryRouter>,
  );
}

function preencher(rotulo: string, valor: string) {
  fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });
}

function sairDoEndereco(endereco = "Rua do Príncipe, 123") {
  preencher("Cidade *", "Joinville");
  preencher("Endereço", endereco);
  fireEvent.blur(screen.getByLabelText("Endereço"));
}

const valor = (rotulo: string) => (screen.getByLabelText(rotulo) as HTMLInputElement).value;

describe("PontoFormulario: localização", () => {
  beforeEach(() => {
    servicos.localizarEndereco.mockReset();
    servicos.cidadePerto.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("sair do endereço sem posição preenche as coordenadas", async () => {
    servicos.localizarEndereco.mockResolvedValue(NO_ENDERECO);
    abrir();

    sairDoEndereco();

    expect(
      await screen.findByText("Encontrado: Rua do Príncipe, 123, Centro, Joinville/SC. Confira no mapa e arraste o pino se precisar."),
    ).toBeTruthy();
    expect(servicos.localizarEndereco).toHaveBeenCalledWith("Rua do Príncipe, 123", "Joinville");
    expect(valor("Latitude")).toBe("-26.30451");
    expect(valor("Longitude")).toBe("-48.84553");
  });

  it("não sobrescreve coordenadas digitadas", () => {
    abrir();
    preencher("Latitude", "-26.1");
    preencher("Longitude", "-48.6");

    sairDoEndereco();

    expect(servicos.localizarEndereco).not.toHaveBeenCalled();
    expect(valor("Latitude")).toBe("-26.1");
  });

  it("endereço não achado leva o mapa à cidade sem preencher", async () => {
    servicos.localizarEndereco.mockResolvedValue({ latitude: -26.3045, longitude: -48.8487, descricao: "Joinville/SC", precisao: "cidade" });
    abrir();

    sairDoEndereco();

    expect(await screen.findByText("Não achamos o endereço exato; o mapa foi para Joinville/SC. Clique no lugar exato.")).toBeTruthy();
    expect(valor("Latitude")).toBe("");
  });

  it("endereço e cidade não achados pedem para navegar no mapa", async () => {
    servicos.localizarEndereco.mockResolvedValue(null);
    abrir();

    sairDoEndereco();

    expect(await screen.findByText("Não encontramos esse endereço. Navegue no mapa e clique no lugar exato.")).toBeTruthy();
  });

  it("falha na consulta explica como marcar", async () => {
    servicos.localizarEndereco.mockRejectedValue(new Error("Network Error"));
    abrir();

    sairDoEndereco();

    expect(
      await screen.findByText("Não foi possível consultar o endereço agora. Clique no mapa no lugar exato ou digite as coordenadas."),
    ).toBeTruthy();
  });

  it("clicar no mapa preenche as coordenadas", () => {
    abrir();

    fireEvent.click(screen.getByRole("button", { name: "clicar no mapa" }));

    expect(valor("Latitude")).toBe("-26.3");
    expect(valor("Longitude")).toBe("-48.84");
    expect(screen.getByText("pino: -26.3, -48.84")).toBeTruthy();
  });

  it("resposta que chega depois de marcar no mapa é ignorada", async () => {
    let responder: (resposta: unknown) => void = () => undefined;
    servicos.localizarEndereco.mockReturnValue(new Promise((resolver) => (responder = resolver)));
    abrir();

    sairDoEndereco();
    fireEvent.click(screen.getByRole("button", { name: "clicar no mapa" }));
    responder({ ...NO_ENDERECO, latitude: -26.9 });

    await waitFor(() => expect(screen.getByRole("button", { name: "Localizar endereço no mapa" })).not.toHaveProperty("disabled", true));
    expect(valor("Latitude")).toBe("-26.3");
  });

  it("coordenada inválida deixa o mapa sem pino", () => {
    abrir();

    preencher("Latitude", "200");
    preencher("Longitude", "-48");

    expect(screen.getByText("sem pino")).toBeTruthy();
  });

  it("o botão sem cidade pede a cidade", () => {
    abrir();

    fireEvent.click(screen.getByRole("button", { name: "Localizar endereço no mapa" }));

    expect(screen.getByText("Preencha a cidade para localizar no mapa.")).toBeTruthy();
    expect(servicos.localizarEndereco).not.toHaveBeenCalled();
  });

  it("o botão localiza de novo mesmo com posição marcada", async () => {
    servicos.localizarEndereco.mockResolvedValue(NO_ENDERECO);
    abrir();
    preencher("Latitude", "-26.1");
    preencher("Longitude", "-48.6");
    preencher("Cidade *", "Joinville");
    preencher("Endereço", "Rua do Príncipe, 123");

    fireEvent.click(screen.getByRole("button", { name: "Localizar endereço no mapa" }));

    await waitFor(() => expect(valor("Latitude")).toBe("-26.30451"));
  });
});
