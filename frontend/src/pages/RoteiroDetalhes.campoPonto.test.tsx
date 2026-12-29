import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ponto } from "../types/ponto";
import type { Roteiro } from "../types/roteiro";
import RoteiroDetalhes from "./RoteiroDetalhes";

// O campo "Ponto turístico": filtro por categoria, busca digitando e nome que não está na lista.

const chamadas = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }));

vi.mock("../services/api", () => ({ default: chamadas }));
vi.mock("../components/SugestoesDeCidade", () => ({ default: () => null }));
vi.mock("../components/MapaRoteiroCarregavel", () => ({ default: () => null }));
vi.mock("../components/roteiro/Colaboradores", () => ({ default: () => null }));
// O mapa de verdade tem teste próprio: aqui um botão faz as vezes do clique no mapa.
vi.mock("../components/roteiro/LocalDaParada", () => ({
  default: ({ nome, aoMudar }: { nome: string; aoMudar: (p: { latitude: number; longitude: number }) => void }) => (
    <button type="button" onClick={() => aoMudar({ latitude: -20.1, longitude: -43.2 })}>
      marcar {nome} no mapa
    </button>
  ),
}));

const ponto = (id: number, nome: string, categoria = "Cultura") => ({ id, nome, categoria, cidade: "Ouro Preto" }) as Ponto;

const roteiro: Roteiro = {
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
  itens: [],
  meuPapel: "DONO",
};

const LISTA = [ponto(1, "Casa dos Contos"), ponto(2, "Parque das Andorinhas", "Natureza"), ponto(3, "Hotel Central", "Hospedagem")];

function abrir(pontos: (params: Record<string, unknown>) => Ponto[] = () => LISTA, dados: Roteiro = roteiro) {
  chamadas.get.mockImplementation((url: string, config?: { params: Record<string, unknown> }) => {
    if (url === "/roteiros/1") return Promise.resolve({ data: dados });
    if (url === "/pontos") return Promise.resolve({ data: { dados: pontos(config?.params ?? {}) } });
    return Promise.resolve({ data: { dados: [] } });
  });
  chamadas.post.mockResolvedValue({ data: {} });

  return render(
    <MemoryRouter initialEntries={["/roteiros/1"]}>
      <Routes>
        <Route path="/roteiros/:id" element={<RoteiroDetalhes />} />
      </Routes>
    </MemoryRouter>,
  );
}

const consultas = () =>
  chamadas.get.mock.calls.filter(([url]) => url === "/pontos").map(([, config]) => config.params as Record<string, unknown>);
const campo = () => screen.getByRole("combobox", { name: "Ponto turístico *" }) as HTMLInputElement;
const opcao = (nome: string | RegExp) => screen.queryByRole("option", { name: nome });
const adicionar = () => fireEvent.click(screen.getByRole("button", { name: "Adicionar ponto" }));

async function prontoParaUsar() {
  await screen.findByRole("heading", { name: "Adicionar ao roteiro" });
  await waitFor(() => expect(consultas().length).toBeGreaterThan(0));
}

describe("RoteiroDetalhes: campo Ponto turístico", () => {
  beforeEach(() => {
    Object.values(chamadas).forEach((funcao) => funcao.mockReset());
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("os botões de categoria filtram a lista, e clicar de novo tira o filtro", async () => {
    abrir();
    await prontoParaUsar();
    const natureza = screen.getByRole("button", { name: "Natureza" });

    fireEvent.click(natureza);
    await waitFor(() => expect(consultas().at(-1)?.categoria).toBe("Natureza"));
    expect(natureza.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(natureza);
    await waitFor(() => expect(consultas().at(-1)).not.toHaveProperty("categoria"));
    expect(natureza.getAttribute("aria-pressed")).toBe("false");
  });

  it("não oferece Hospedagem: nem como botão nem na lista (tem a aba Onde dormir)", async () => {
    abrir();
    await prontoParaUsar();

    expect(screen.queryByRole("button", { name: "Hospedagem" })).toBeNull();
    fireEvent.focus(campo());

    await waitFor(() => expect(opcao("Casa dos Contos - Ouro Preto")).toBeTruthy());
    expect(opcao("Hotel Central - Ouro Preto")).toBeNull();
  });

  it("digitar busca no servidor e escolher um resultado adiciona o ponto cadastrado", async () => {
    abrir((params) => (params.busca ? [LISTA[1]] : LISTA));
    await prontoParaUsar();

    fireEvent.change(campo(), { target: { value: "andor" } });
    await waitFor(() => expect(consultas().at(-1)?.busca).toBe("andor"), { timeout: 2000 });
    await waitFor(() => expect(opcao("Casa dos Contos - Ouro Preto")).toBeNull());

    fireEvent.click(screen.getByRole("option", { name: "Parque das Andorinhas - Ouro Preto" }));
    expect(campo().value).toBe("Parque das Andorinhas - Ouro Preto");
    expect(screen.queryByRole("listbox")).toBeNull();
    adicionar();

    await waitFor(() => expect(chamadas.post).toHaveBeenCalledWith("/roteiros/1/itens", { idPonto: 2 }));
  });

  it("nome que não está na lista pode ser usado como está, com o local no mapa", async () => {
    abrir((params) => (params.busca ? [] : LISTA));
    await prontoParaUsar();

    fireEvent.change(campo(), { target: { value: "Mirante do Seu Zé" } });
    // Só depois de escolher "usar o nome" é que o mapa aparece.
    expect(screen.queryByRole("button", { name: /no mapa/ })).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: "Usar “Mirante do Seu Zé” como está" }));
    fireEvent.click(screen.getByRole("button", { name: "marcar Mirante do Seu Zé no mapa" }));
    adicionar();

    await waitFor(() =>
      expect(chamadas.post).toHaveBeenCalledWith("/roteiros/1/itens", {
        titulo: "Mirante do Seu Zé",
        latitude: -20.1,
        longitude: -43.2,
      }),
    );
    await waitFor(() => expect(campo().value).toBe(""));
  });

  it("o mapa é opcional: o nome digitado entra sozinho", async () => {
    abrir(() => []);
    await prontoParaUsar();

    fireEvent.change(campo(), { target: { value: "Cachoeira escondida" } });
    fireEvent.click(screen.getByRole("option", { name: "Usar “Cachoeira escondida” como está" }));
    adicionar();

    await waitFor(() => expect(chamadas.post).toHaveBeenCalledWith("/roteiros/1/itens", { titulo: "Cachoeira escondida" }));
  });

  it("texto digitado sem escolher nada não é adicionado", async () => {
    abrir();
    await prontoParaUsar();

    fireEvent.change(campo(), { target: { value: "Casa" } });
    adicionar();

    expect(await screen.findByText("Escolha um ponto da lista ou use o nome digitado.")).toBeTruthy();
    expect(chamadas.post).not.toHaveBeenCalled();
  });

  it("dá para escolher pelo teclado, e Escape fecha a lista", async () => {
    abrir();
    await prontoParaUsar();
    fireEvent.focus(campo());
    await waitFor(() => expect(opcao("Casa dos Contos - Ouro Preto")).toBeTruthy());

    fireEvent.keyDown(campo(), { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();

    fireEvent.keyDown(campo(), { key: "ArrowDown" });
    fireEvent.keyDown(campo(), { key: "ArrowDown" });
    fireEvent.keyDown(campo(), { key: "ArrowDown" });
    fireEvent.keyDown(campo(), { key: "ArrowUp" });
    fireEvent.keyDown(campo(), { key: "Enter" });

    expect(campo().value).toBe("Casa dos Contos - Ouro Preto");
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});

describe("RoteiroDetalhes: cartões dos pontos da cidade", () => {
  const MUITOS = Array.from({ length: 14 }, (_, i) => ponto(100 + i, `Lugar ${i + 1}`));
  const cartoes = () => screen.queryAllByRole("button", { name: /^Adicionar: / });

  beforeEach(() => {
    Object.values(chamadas).forEach((funcao) => funcao.mockReset());
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("mostra 6 por vez, e Ver mais traz os próximos", async () => {
    abrir(() => MUITOS);
    await prontoParaUsar();

    await waitFor(() => expect(cartoes()).toHaveLength(6));
    expect(screen.getByText("Mostrando 6 de 14")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Ver mais 6" }));
    expect(cartoes()).toHaveLength(12);

    // Sobram 2: o botão diz quantos faltam e depois some.
    fireEvent.click(screen.getByRole("button", { name: "Ver mais 2" }));
    expect(cartoes()).toHaveLength(14);
    expect(screen.queryByRole("button", { name: /Ver mais/ })).toBeNull();
  });

  it("o botão do cartão adiciona o ponto no dia escolhido", async () => {
    abrir(() => LISTA, { ...roteiro, dataInicio: "2026-12-30", dataFim: "2026-12-31" });
    await prontoParaUsar();
    await waitFor(() => expect(cartoes().length).toBeGreaterThan(0));

    fireEvent.change(screen.getByRole("combobox", { name: "Dia da nova parada" }), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar: Casa dos Contos" }));

    await waitFor(() => expect(chamadas.post).toHaveBeenCalledWith("/roteiros/1/itens", { idPonto: 1, dia: 2 }));
  });

  it("o ponto que já está no roteiro aparece marcado e não é adicionado de novo", async () => {
    const itens = [{ id: 9, idRoteiro: 1, idPonto: 1, dia: 1, ordem: 0, pernoite: false, ponto: { ...LISTA[0] } }];
    abrir(() => LISTA, { ...roteiro, itens: itens as unknown as Roteiro["itens"] });
    await prontoParaUsar();

    const marcado = await screen.findByRole("button", { name: "No dia 1: Casa dos Contos" });
    expect((marcado as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Adicionar: Casa dos Contos" })).toBeNull();
    expect(screen.getByRole("button", { name: "Adicionar: Parque das Andorinhas" })).toBeTruthy();
  });

  it("os cartões não trazem hospedagem e somem fora da aba de ponto turístico", async () => {
    abrir();
    await prontoParaUsar();
    await waitFor(() => expect(cartoes()).toHaveLength(2));

    fireEvent.click(screen.getByRole("button", { name: "Onde dormir" }));
    expect(cartoes()).toHaveLength(0);
  });

  it("o botão Todos vem marcado e tira o filtro de categoria", async () => {
    abrir();
    await prontoParaUsar();
    const todos = screen.getByRole("button", { name: "Todos" });
    expect(todos.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Natureza" }));
    await waitFor(() => expect(consultas().at(-1)?.categoria).toBe("Natureza"));
    expect(todos.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(todos);
    await waitFor(() => expect(consultas().at(-1)).not.toHaveProperty("categoria"));
  });
});
