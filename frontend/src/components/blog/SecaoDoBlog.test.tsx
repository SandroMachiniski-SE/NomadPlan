import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Publicacao } from "../../types/publicacao";
import SecaoDoBlog from "./SecaoDoBlog";

const chamadas = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("../../services/api", () => ({ default: chamadas, urlDoArquivo: (c: string) => `http://api${c}` }));

const publicacao = (id: number, extra: Partial<Publicacao> = {}): Publicacao => ({
  id,
  tipo: "DICA",
  titulo: `Publicação ${id}`,
  resumo: "Resumo curto.",
  imagemUrl: null,
  publicada: true,
  publicadaEm: "2026-12-29T00:00:00.000Z",
  cidade: null,
  dias: 0,
  paradas: 0,
  minutosDeLeitura: 4,
  ...extra,
});

const abrir = (dados: Publicacao[]) => {
  chamadas.get.mockResolvedValue({ data: { dados } });

  return render(
    <MemoryRouter>
      <SecaoDoBlog />
    </MemoryRouter>,
  );
};

describe("SecaoDoBlog: dicas e roteiros na página inicial", () => {
  // Com chaves: o que o beforeEach devolve é chamado como limpeza, e o mock seria chamado de novo.
  beforeEach(() => {
    chamadas.get.mockReset();
  });

  it("mostra as três mais novas, cada uma levando à leitura, e o atalho para todas", async () => {
    abrir([1, 2, 3, 4].map((id) => publicacao(id)));

    expect(await screen.findByRole("heading", { name: "Dicas e roteiros prontos" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Publicação 1/ }).getAttribute("href")).toBe("/blog/1");
    expect(screen.getByRole("link", { name: /Publicação 3/ })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Publicação 4/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Ver todas" }).getAttribute("href")).toBe("/blog");
  });

  it("o roteiro pronto mostra a duração; a dica, o tempo de leitura", async () => {
    abrir([publicacao(1, { tipo: "ROTEIRO", dias: 3, paradas: 9, imagemUrl: "/uploads/publicacoes/a.png" }), publicacao(2)]);

    expect(await screen.findByText("3 dias, 9 paradas")).toBeTruthy();
    expect(screen.getByText("Roteiro pronto")).toBeTruthy();
    expect(screen.getByText("4 min de leitura")).toBeTruthy();
    expect(document.querySelector("img")?.getAttribute("src")).toBe("http://api/uploads/publicacoes/a.png");
  });

  it("sem publicação, ou se a busca falhar, a seção não aparece", async () => {
    const semNada = abrir([]);
    await waitFor(() => expect(chamadas.get).toHaveBeenCalledWith("/publicacoes"));
    expect(semNada.container.textContent).toBe("");
    semNada.unmount();

    vi.spyOn(console, "error").mockImplementation(() => undefined);
    chamadas.get.mockRejectedValue(new Error("fora do ar"));
    const comErro = render(
      <MemoryRouter>
        <SecaoDoBlog />
      </MemoryRouter>,
    );
    await waitFor(() => expect(console.error).toHaveBeenCalled());
    expect(comErro.container.textContent).toBe("");
  });
});
