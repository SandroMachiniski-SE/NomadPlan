import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ItemRoteiro, Roteiro } from "../types/roteiro";
import RoteiroDetalhes from "./RoteiroDetalhes";

const chamadas = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }));

vi.mock("../services/api", () => ({ default: chamadas }));
vi.mock("../services/cidades", () => ({
  useCidadesDisponiveis: () => [{ cidade: "Ouro Preto", pontos: 12 }],
  localizarEndereco: vi.fn().mockResolvedValue(null),
}));
vi.mock("../components/SugestoesDeCidade", () => ({ default: () => null }));
// A lista de colaboradores tem teste próprio e precisa do contexto de login.
vi.mock("../components/roteiro/Colaboradores", () => ({ default: () => null }));

// Os mapas de verdade são conferidos no navegador; aqui basta saber o que a página entrega a eles.
vi.mock("../components/MapaRoteiroCarregavel", () => ({
  default: ({ paradas }: { paradas: { nome: string; idPonto: number | null }[] }) => (
    <ul data-testid="mapa-roteiro">
      {paradas.map((parada) => (
        <li key={`${parada.idPonto}-${parada.nome}`}>{parada.nome}</li>
      ))}
    </ul>
  ),
}));

vi.mock("../components/roteiro/LocalDaParada", () => ({
  default: ({
    nome,
    cidade,
    posicao,
    aoMudar,
  }: {
    nome: string;
    cidade: string;
    posicao: { latitude: number; longitude: number } | null;
    aoMudar: (p: { latitude: number; longitude: number } | null) => void;
  }) => (
    <div>
      <span data-testid="local-nome">{nome}</span>
      <span data-testid="local-cidade">{cidade}</span>
      <span data-testid="local-posicao">{posicao ? `${posicao.latitude},${posicao.longitude}` : "sem local"}</span>
      <button type="button" onClick={() => aoMudar({ latitude: -20.4, longitude: -43.5 })}>
        marcar no mapa
      </button>
    </div>
  ),
}));

function parada(extra: Partial<ItemRoteiro> = {}): ItemRoteiro {
  return {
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
    ...extra,
  };
}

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
    itens: [parada()],
    meuPapel: "DONO",
    numeroPessoas: 1,
    ...extra,
  };
}

function abrir(dados: Roteiro) {
  chamadas.get.mockImplementation((url: string) =>
    url === "/roteiros/1" ? Promise.resolve({ data: dados }) : Promise.resolve({ data: { dados: [] } }),
  );

  return render(
    <MemoryRouter initialEntries={["/roteiros/1"]}>
      <Routes>
        <Route path="/roteiros/:id" element={<RoteiroDetalhes />} />
      </Routes>
    </MemoryRouter>,
  );
}

const modo = (nome: string) => fireEvent.click(screen.getByRole("button", { name: nome }));

describe("RoteiroDetalhes: hospedagem digitada no mapa e custo por pessoa", () => {
  beforeEach(() => {
    Object.values(chamadas).forEach((funcao) => funcao.mockReset());
    chamadas.post.mockResolvedValue({ data: {} });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("a hospedagem digitada com lugar marcado entra no mapa do roteiro", async () => {
    abrir(
      roteiro({
        itens: [
          parada(),
          parada({ id: 11, idPonto: null, ponto: null, titulo: "Pousada do Zé", pernoite: true, ordem: 1, latitude: -20.39, longitude: -43.51 }),
          parada({ id: 12, idPonto: null, ponto: null, titulo: "Rolê sem lugar", ordem: 2 }),
        ],
      }),
    );

    const mapa = await screen.findByTestId("mapa-roteiro");

    expect(mapa.textContent).toContain("Gruta da Lapa");
    expect(mapa.textContent).toContain("Pousada do Zé");
    expect(mapa.textContent).not.toContain("Rolê sem lugar");
  });

  it("só hospedagens digitadas com lugar já bastam para mostrar a seção do mapa", async () => {
    abrir(
      roteiro({
        itens: [parada({ idPonto: null, ponto: null, titulo: "Pousada do Zé", pernoite: true, latitude: -20.39, longitude: -43.51 })],
      }),
    );

    expect(await screen.findByRole("heading", { name: "Mapa do roteiro" })).toBeTruthy();
  });

  it("sem nenhum lugar marcado, a seção do mapa não aparece", async () => {
    abrir(roteiro({ itens: [parada({ idPonto: null, ponto: null, titulo: "Pousada do Zé", pernoite: true })] }));

    await screen.findByRole("heading", { name: "Adicionar ao roteiro" });
    expect(screen.queryByRole("heading", { name: "Mapa do roteiro" })).toBeNull();
  });

  it("ao adicionar uma hospedagem digitada, envia o nome e o lugar marcado no mapa", async () => {
    abrir(roteiro());

    await screen.findByRole("heading", { name: "Adicionar ao roteiro" });
    modo("Onde dormir");

    expect(screen.getByTestId("local-cidade").textContent).toBe("Ouro Preto");
    expect(screen.getByTestId("local-posicao").textContent).toBe("sem local");

    fireEvent.change(screen.getByPlaceholderText("Ex.: Acampamento na serra"), { target: { value: "Pousada do Zé" } });
    expect(screen.getByTestId("local-nome").textContent).toBe("Pousada do Zé");

    fireEvent.click(screen.getByRole("button", { name: "marcar no mapa" }));
    expect(screen.getByTestId("local-posicao").textContent).toBe("-20.4,-43.5");

    fireEvent.click(screen.getByRole("button", { name: "Definir onde dormir" }));

    await waitFor(() => expect(chamadas.post).toHaveBeenCalled());
    expect(chamadas.post).toHaveBeenCalledWith("/roteiros/1/itens", {
      titulo: "Pousada do Zé",
      pernoite: true,
      latitude: -20.4,
      longitude: -43.5,
    });
    // Depois de adicionar, o formulário volta limpo.
    await waitFor(() => expect(screen.getByTestId("local-posicao").textContent).toBe("sem local"));
  });

  it("sem marcar o lugar, a hospedagem digitada vai só com o nome", async () => {
    abrir(roteiro());

    await screen.findByRole("heading", { name: "Adicionar ao roteiro" });
    modo("Onde dormir");
    fireEvent.change(screen.getByPlaceholderText("Ex.: Acampamento na serra"), { target: { value: "Camping" } });
    fireEvent.click(screen.getByRole("button", { name: "Definir onde dormir" }));

    await waitFor(() => expect(chamadas.post).toHaveBeenCalled());
    expect(chamadas.post).toHaveBeenCalledWith("/roteiros/1/itens", { titulo: "Camping", pernoite: true });
  });

  it("trocar o tipo da parada descarta o lugar já marcado", async () => {
    abrir(roteiro());

    await screen.findByRole("heading", { name: "Adicionar ao roteiro" });
    modo("Onde dormir");
    fireEvent.click(screen.getByRole("button", { name: "marcar no mapa" }));
    modo("Atividade livre");
    modo("Onde dormir");

    expect(screen.getByTestId("local-posicao").textContent).toBe("sem local");
  });

  it("sem nome nem hospedagem escolhida, pede para escolher ou escrever", async () => {
    abrir(roteiro());

    await screen.findByRole("heading", { name: "Adicionar ao roteiro" });
    modo("Onde dormir");
    fireEvent.click(screen.getByRole("button", { name: "Definir onde dormir" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Escolha uma hospedagem da lista ou escreva onde vai dormir");
    expect(chamadas.post).not.toHaveBeenCalled();
  });

  it("atividade livre não leva lugar nenhum", async () => {
    abrir(roteiro());

    await screen.findByRole("heading", { name: "Adicionar ao roteiro" });
    modo("Atividade livre");
    fireEvent.change(screen.getByPlaceholderText(/Rolê pelo centro histórico/), { target: { value: "Rolê no centro" } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar atividade" }));

    await waitFor(() => expect(chamadas.post).toHaveBeenCalled());
    expect(chamadas.post).toHaveBeenCalledWith("/roteiros/1/itens", { titulo: "Rolê no centro" });
    expect(screen.queryByTestId("local-posicao")).toBeNull();
  });

  it("falha ao adicionar mostra o erro e mantém o que foi digitado", async () => {
    chamadas.post.mockRejectedValue(new Error("fora do ar"));
    abrir(roteiro());

    await screen.findByRole("heading", { name: "Adicionar ao roteiro" });
    modo("Onde dormir");
    fireEvent.change(screen.getByPlaceholderText("Ex.: Acampamento na serra"), { target: { value: "Camping" } });
    fireEvent.click(screen.getByRole("button", { name: "Definir onde dormir" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Não foi possível adicionar ao roteiro");
    expect((screen.getByPlaceholderText("Ex.: Acampamento na serra") as HTMLInputElement).value).toBe("Camping");
  });

  it("o custo por pessoa mostra o total das pessoas do roteiro na lista", async () => {
    abrir(roteiro({ numeroPessoas: 3, itens: [parada({ custoCentavos: 5000, custoPorPessoa: true })] }));

    const selo = await screen.findByTitle("Custo previsto por pessoa");

    expect(selo.textContent).toContain("por pessoa");
    expect(selo.textContent).toContain("150,00");
  });

  it("a hospedagem digitada ganha o mapa na edição, com a cidade das paradas do dia", async () => {
    abrir(
      roteiro({
        cidade: "Mariana",
        itens: [
          parada(),
          parada({ id: 11, idPonto: null, ponto: null, titulo: "Pousada do Zé", pernoite: true, ordem: 1, latitude: -20.39, longitude: -43.51 }),
        ],
      }),
    );

    await screen.findByTestId("mapa-roteiro");
    fireEvent.click(screen.getAllByRole("button", { name: /Editar detalhes|Observação e custo/ }).at(-1)!);

    expect(screen.getAllByTestId("local-cidade").some((elemento) => elemento.textContent === "Ouro Preto")).toBe(true);
  });
});
