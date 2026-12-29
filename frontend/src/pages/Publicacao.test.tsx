import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicacaoCompleta } from "../types/publicacao";
import Blog from "./Blog";
import Publicacao from "./Publicacao";

const chamadas = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const sessao = vi.hoisted(() => ({ autenticado: true }));

vi.mock("../services/api", () => ({ default: chamadas, urlDoArquivo: (c: string) => c }));
vi.mock("../context/useAuth", () => ({ useAuth: () => sessao }));

const roteiroPronto: PublicacaoCompleta = {
  id: 5,
  tipo: "ROTEIRO",
  titulo: "2 dias em Joinville",
  resumo: "Museu, parque e um camping.",
  texto: "Comece pelo centro.\n\n## Onde comer\n\nNo mercado.",
  imagemUrl: null,
  publicada: true,
  publicadaEm: "2026-12-29T00:00:00.000Z",
  cidade: "Joinville",
  dias: 2,
  paradas: 3,
  minutosDeLeitura: 1,
  roteiro: {
    cidade: "Joinville",
    paradas: [
      { id: 1, dia: 1, ordem: 1, titulo: null, periodo: "MANHA", pernoite: false, observacao: "Chegar cedo", ponto: { id: 9, nome: "Museu", cidade: "Joinville" } },
      { id: 2, dia: 2, ordem: 1, titulo: null, periodo: null, pernoite: false, observacao: null, ponto: { id: 10, nome: "Parque", cidade: "Joinville" } },
      { id: 3, dia: 2, ordem: 2, titulo: "Camping do Zé", periodo: null, pernoite: true, observacao: null, ponto: null },
    ],
  },
};

const abrir = (endereco = "/blog/5") =>
  render(
    <MemoryRouter initialEntries={[endereco]}>
      <Routes>
        <Route path="/blog" element={<Blog />} />
        <Route path="/blog/:id" element={<Publicacao />} />
        <Route path="/roteiros/:id" element={<p>roteiro copiado</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe("Publicacao: leitura de uma dica ou roteiro pronto", () => {
  beforeEach(() => {
    chamadas.get.mockReset().mockResolvedValue({ data: roteiroPronto });
    chamadas.post.mockReset().mockResolvedValue({ data: { id: 77 } });
    sessao.autenticado = true;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("mostra o texto com subtítulos e as paradas separadas por dia", async () => {
    abrir();

    expect(await screen.findByRole("heading", { level: 1, name: "2 dias em Joinville" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Onde comer" })).toBeTruthy();
    expect(screen.getByText("No mercado.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Dia 1" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Dia 2" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Museu" }).getAttribute("href")).toBe("/pontos/9");
    expect(screen.getByText("Camping do Zé")).toBeTruthy();
    expect(screen.getByText("Chegar cedo")).toBeTruthy();
  });

  it("Usar este roteiro cria a cópia e abre o roteiro novo", async () => {
    abrir();

    fireEvent.click(await screen.findByRole("button", { name: "Usar este roteiro" }));

    await waitFor(() => expect(chamadas.post).toHaveBeenCalledWith("/publicacoes/5/usar"));
    expect(await screen.findByText("roteiro copiado")).toBeTruthy();
  });

  it("quem não entrou é levado a entrar antes de usar", async () => {
    sessao.autenticado = false;
    abrir();

    const entrar = await screen.findByRole("link", { name: "Entre para usar este roteiro" });
    expect(entrar.getAttribute("href")).toBe("/login");
    expect(screen.queryByRole("button", { name: "Usar este roteiro" })).toBeNull();
  });

  it("falha ao copiar aparece na tela", async () => {
    chamadas.post.mockRejectedValue({ response: { data: { erro: "Não deu." } } });
    abrir();

    fireEvent.click(await screen.findByRole("button", { name: "Usar este roteiro" }));

    expect(await screen.findByText("Não deu.")).toBeTruthy();
  });

  it("publicação que não existe mostra o caminho de volta", async () => {
    chamadas.get.mockRejectedValue(new Error("404"));
    abrir();

    expect(await screen.findByText("Publicação não encontrada.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver as dicas e roteiros" }).getAttribute("href")).toBe("/blog");
  });

  it("a página do blog lista todas as publicações", async () => {
    chamadas.get.mockResolvedValue({ data: { dados: [roteiroPronto, { ...roteiroPronto, id: 6, titulo: "Serra" }] } });
    abrir("/blog");

    expect(await screen.findByRole("link", { name: /Serra/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /2 dias em Joinville/ })).toBeTruthy();
  });

  it("o blog vazio diz que ainda não há publicações", async () => {
    chamadas.get.mockResolvedValue({ data: { dados: [] } });
    abrir("/blog");

    expect(await screen.findByText("Ainda não há publicações.")).toBeTruthy();
  });
});
