import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Moderacao from "./Moderacao";

const chamadas = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock("../services/api", () => ({ default: chamadas, urlDoArquivo: (caminho: string) => caminho }));

const vazio = { data: { total: 0, dados: [] } };

describe("Moderacao: pontos aguardando publicação", () => {
  beforeEach(() => {
    chamadas.get.mockReset();
    chamadas.get.mockImplementation((url: string) =>
      url === "/pontos/moderacao"
        ? Promise.resolve({
            data: {
              total: 1,
              dados: [{ id: 7, nome: "Mirante do Zé", categoria: "Mirante", cidade: "Ouro Preto", responsavel: { id: 3, nome: "Ana" } }],
            },
          })
        : Promise.resolve(vazio),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("cada ponto da fila ganha um atalho para editar e enviar a imagem", async () => {
    render(
      <MemoryRouter>
        <Moderacao />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("link", { name: "Mirante do Zé" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Editar e enviar imagem" }).getAttribute("href")).toBe("/pontos/7/editar");
  });
});
