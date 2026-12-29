import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ponto } from "../types/ponto";
import type { ItemRoteiro, Roteiro } from "../types/roteiro";
import RoteiroDetalhes from "./RoteiroDetalhes";

// A lista de pontos para adicionar ao roteiro: da cidade escolhida e dos arredores.

const chamadas = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }));

vi.mock("../services/api", () => ({ default: chamadas }));
vi.mock("../components/SugestoesDeCidade", () => ({ default: () => null }));
vi.mock("../components/MapaRoteiroCarregavel", () => ({ default: () => null }));
// A lista de colaboradores tem teste próprio e precisa do contexto de login.
vi.mock("../components/roteiro/Colaboradores", () => ({ default: () => null }));

const ponto = (id: number, nome: string, cidade: string) => ({ id, nome, cidade }) as Ponto;

const parada: ItemRoteiro = {
  id: 10,
  idRoteiro: 1,
  idPonto: 3,
  dia: 1,
  ordem: 0,
  titulo: null,
  periodo: null,
  pernoite: false,
  observacao: null,
  dataCriacao: "2026-11-30T00:00:00.000Z",
  ponto: {
    id: 3,
    nome: "Gruta da Lapa",
    descricao: null,
    categoria: "Aventura",
    cidade: "Ouro Preto",
    endereco: null,
    latitude: -20.38,
    longitude: -43.5,
    faixaPreco: null,
    acessibilidade: null,
    siteOficial: null,
    telefoneContato: null,
    horarioFuncionamento: null,
    imagemUrl: null,
    seloVerificado: false,
  },
  deslocamento: null,
};

function roteiro(extra: Partial<Roteiro> = {}): Roteiro {
  return {
    id: 1,
    nome: "Minas histórica",
    descricao: null,
    cidade: "Ouro Preto",
    dataInicio: null,
    dataFim: null,
    idUsuario: 1,
    publico: false,
    slugPublico: null,
    dataCriacao: "2026-11-01T00:00:00.000Z",
    dataAtualizacao: "2026-11-01T00:00:00.000Z",
    itens: [parada],
    meuPapel: "DONO",
    ...extra,
  };
}

type Resposta = { data: { dados: Ponto[] } };

/** Responde o roteiro e, para cada consulta de pontos, o que a função devolver. */
function abrir(dados: Roteiro, pontos: (params: Record<string, unknown>) => Promise<Resposta> | Resposta) {
  chamadas.get.mockImplementation((url: string, config?: { params: Record<string, unknown> }) => {
    if (url === "/roteiros/1") return Promise.resolve({ data: dados });
    if (url === "/pontos") return Promise.resolve(pontos(config?.params ?? {}));
    return Promise.resolve({ data: { dados: [] } });
  });

  return render(
    <MemoryRouter initialEntries={["/roteiros/1"]}>
      <Routes>
        <Route path="/roteiros/:id" element={<RoteiroDetalhes />} />
      </Routes>
    </MemoryRouter>,
  );
}

const consultasDePontos = () =>
  chamadas.get.mock.calls.filter(([url]) => url === "/pontos").map(([, config]) => config.params as Record<string, unknown>);
const campoCidade = () => screen.getByPlaceholderText("Todas as cidades") as HTMLInputElement;
const aguardarFormulario = () => screen.findByRole("heading", { name: "Adicionar ao roteiro" });
const abrirLista = () => fireEvent.focus(screen.getByRole("combobox", { name: "Ponto turístico *" }));

describe("RoteiroDetalhes: pontos da cidade e dos arredores", () => {
  beforeEach(() => {
    Object.values(chamadas).forEach((funcao) => funcao.mockReset());
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("começa pela cidade da última parada, com o raio dos arredores, e avisa o que está mostrando", async () => {
    abrir(roteiro(), () => ({ data: { dados: [ponto(1, "Casa dos Contos", "Ouro Preto"), ponto(2, "Basílica", "Mariana")] } }));

    await aguardarFormulario();

    await waitFor(() => expect(screen.getByText(/Pontos de Ouro Preto e dos arredores \(até 30 km\)/)).toBeTruthy());
    expect(campoCidade().value).toBe("Ouro Preto");
    // Só uma consulta: a da cidade já preenchida (nada de pedir "tudo" antes).
    expect(consultasDePontos()).toEqual([{ limite: 100, cidade: "Ouro Preto", arredoresKm: 30 }]);
    abrirLista();
    expect(screen.getByRole("option", { name: "Basílica - Mariana" })).toBeTruthy();
  });

  it("sem cidade nenhuma no roteiro, pede os pontos mais relevantes, sem raio", async () => {
    abrir(roteiro({ cidade: null, itens: [] }), () => ({ data: { dados: [ponto(1, "Casa dos Contos", "Ouro Preto")] } }));

    await aguardarFormulario();

    await waitFor(() => expect(consultasDePontos()).toEqual([{ limite: 100 }]));
    expect(screen.queryByText(/dos arredores/)).toBeNull();
  });

  it("espera a pessoa parar de digitar antes de consultar a nova cidade", async () => {
    abrir(roteiro(), (params) => ({
      data: { dados: [ponto(5, `Ponto de ${String(params.cidade)}`, String(params.cidade))] },
    }));

    await aguardarFormulario();
    await waitFor(() => expect(consultasDePontos()).toHaveLength(1));

    fireEvent.change(campoCidade(), { target: { value: "M" } });
    fireEvent.change(campoCidade(), { target: { value: "Ma" } });
    fireEvent.change(campoCidade(), { target: { value: "Mariana" } });

    await waitFor(() => expect(consultasDePontos()).toHaveLength(2), { timeout: 2000 });
    expect(consultasDePontos()[1]).toEqual({ limite: 100, cidade: "Mariana", arredoresKm: 30 });
    abrirLista();
    expect(await screen.findByRole("option", { name: "Ponto de Mariana - Mariana" })).toBeTruthy();
  });

  it("sem pontos nem nos arredores, orienta a escolher outra cidade", async () => {
    abrir(roteiro(), () => ({ data: { dados: [] } }));

    await aguardarFormulario();

    expect((await screen.findByText(/Nenhum ponto em Ouro Preto nem num raio de 30 km/)).textContent).toContain("Escolha outra cidade");
  });

  it("para a hospedagem, pede a categoria e fala em lugar para dormir", async () => {
    abrir(roteiro(), () => ({ data: { dados: [] } }));

    await aguardarFormulario();
    await screen.findByText(/Nenhum ponto em Ouro Preto/);
    fireEvent.click(screen.getByRole("button", { name: "Onde dormir" }));

    expect(await screen.findByText(/Nenhum lugar para dormir em Ouro Preto nem num raio de 30 km/)).toBeTruthy();
    await waitFor(() => expect(consultasDePontos().at(-1)).toEqual({ limite: 100, cidade: "Ouro Preto", arredoresKm: 30, categoria: "Hospedagem" }));
  });

  it("limpar a cidade volta a pedir os mais relevantes", async () => {
    abrir(roteiro(), () => ({ data: { dados: [ponto(1, "Casa dos Contos", "Ouro Preto")] } }));

    await aguardarFormulario();
    await waitFor(() => expect(consultasDePontos()).toHaveLength(1));

    fireEvent.change(campoCidade(), { target: { value: "" } });

    await waitFor(() => expect(consultasDePontos()).toHaveLength(2), { timeout: 2000 });
    expect(consultasDePontos()[1]).toEqual({ limite: 100 });
  });

  it("a resposta de uma cidade antiga não sobrescreve a lista da cidade atual", async () => {
    let responderAntiga: (resposta: Resposta) => void = () => undefined;

    abrir(roteiro(), (params) =>
      params.cidade === "Ouro Preto"
        ? (new Promise<Resposta>((resolver) => (responderAntiga = resolver)) as unknown as Resposta)
        : { data: { dados: [ponto(2, "Basílica", "Mariana")] } },
    );

    await aguardarFormulario();
    await waitFor(() => expect(consultasDePontos()).toHaveLength(1));

    fireEvent.change(campoCidade(), { target: { value: "Mariana" } });
    abrirLista();
    expect(await screen.findByRole("option", { name: "Basílica - Mariana" }, { timeout: 2000 })).toBeTruthy();

    responderAntiga({ data: { dados: [ponto(1, "Casa dos Contos", "Ouro Preto")] } });
    await new Promise((resolver) => setTimeout(resolver, 50));

    expect(screen.queryByRole("option", { name: "Casa dos Contos - Ouro Preto" })).toBeNull();
    expect(screen.getByRole("option", { name: "Basílica - Mariana" })).toBeTruthy();
  });

  it("falha ao buscar os pontos não derruba a página", async () => {
    abrir(roteiro(), () => {
      throw new Error("fora do ar");
    });

    await aguardarFormulario();

    await waitFor(() => expect(consultasDePontos()).toHaveLength(1));
    abrirLista();
    expect(screen.getByText("Nenhum ponto para mostrar.")).toBeTruthy();
  });
});
