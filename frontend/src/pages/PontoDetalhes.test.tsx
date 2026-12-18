import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ponto } from "../types/ponto";
import PontoDetalhes from "./PontoDetalhes";

const estado = vi.hoisted(() => ({
  get: vi.fn(),
  usuario: null as { id: number; tipoConta: string } | null,
}));

vi.mock("../services/api", () => ({ default: { get: estado.get, post: vi.fn() }, urlDoArquivo: (caminho: string) => caminho }));
vi.mock("../context/useAuth", () => ({
  useAuth: () => ({ usuario: estado.usuario, autenticado: estado.usuario !== null }),
}));
// Mapa, salvar e dados do Google têm testes próprios (ou dependem de contextos que aqui não importam).
vi.mock("../components/MapaCarregavel", () => ({ default: () => null }));
vi.mock("../components/BotaoSalvar", () => ({ default: () => null }));
vi.mock("../components/InformacoesGoogle", () => ({ default: () => null }));

function ponto(extra: Partial<Ponto> = {}): Ponto {
  return {
    id: 7,
    nome: "Mirante do Zé",
    descricao: null,
    categoria: "Mirante",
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
    status: "PUBLICADO",
    seloVerificado: false,
    idResponsavel: 99,
    ...extra,
  };
}

function abrir(dados: Ponto) {
  estado.get.mockImplementation((url: string) => {
    if (url === "/pontos/7") return Promise.resolve({ data: dados });
    if (url === "/pontos/7/avaliacoes") return Promise.resolve({ data: { dados: [], total: 0, media: null } });
    return Promise.resolve({ data: { dados: [] } });
  });

  return render(
    <MemoryRouter initialEntries={["/pontos/7"]}>
      <Routes>
        <Route path="/pontos/:id" element={<PontoDetalhes />} />
      </Routes>
    </MemoryRouter>,
  );
}

const botaoEditar = () => screen.queryByRole("link", { name: "Editar ponto e imagem" });

describe("PontoDetalhes: editar ponto e enviar imagem (administrador)", () => {
  beforeEach(() => {
    estado.get.mockReset();
    estado.usuario = null;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("o administrador vê o botão num ponto cadastrado por outra pessoa e ele leva à edição", async () => {
    estado.usuario = { id: 1, tipoConta: "ADMIN" };
    abrir(ponto());

    await screen.findByRole("heading", { name: "Mirante do Zé" });

    expect(botaoEditar()?.getAttribute("href")).toBe("/pontos/7/editar");
  });

  it("vale também para um ponto ainda em rascunho ou em análise", async () => {
    estado.usuario = { id: 1, tipoConta: "ADMIN" };
    abrir(ponto({ status: "PENDENTE_VERIFICACAO" }));

    await screen.findByRole("heading", { name: "Mirante do Zé" });

    expect(botaoEditar()).toBeTruthy();
  });

  it("usuário comum, mesmo logado, não vê o botão", async () => {
    estado.usuario = { id: 1, tipoConta: "USUARIO" };
    abrir(ponto());

    await screen.findByRole("heading", { name: "Mirante do Zé" });

    expect(botaoEditar()).toBeNull();
  });

  it("visitante sem login não vê o botão", async () => {
    abrir(ponto());

    await screen.findByRole("heading", { name: "Mirante do Zé" });

    expect(botaoEditar()).toBeNull();
  });
});
