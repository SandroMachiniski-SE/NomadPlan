import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PainelDoBlog from "./PainelDoBlog";

const chamadas = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));

vi.mock("../../services/api", () => ({ default: chamadas, urlDoArquivo: (c: string) => c }));
vi.mock("../../context/useAuth", () => ({ useAuth: () => ({ autenticado: true, usuario: { id: 1 } }) }));

const rascunho = {
  id: 4,
  tipo: "DICA",
  titulo: "Rota do queijo",
  resumo: "Onde provar.",
  texto: "Siga pela serra.",
  idRoteiro: null,
  imagemUrl: null,
  publicada: false,
};

const campo = (nome: string) => screen.getByLabelText(nome) as HTMLInputElement;
const escrever = (nome: string, valor: string) => fireEvent.change(campo(nome), { target: { value: valor } });
const clicar = (nome: string | RegExp) => fireEvent.click(screen.getByRole("button", { name: nome }));

async function abrir(publicacoes = [rascunho]) {
  chamadas.get.mockImplementation((url: string) =>
    Promise.resolve({
      data: {
        dados:
          url === "/roteiros"
            ? [
                { id: 8, nome: "Meu fim de semana", idUsuario: 1 },
                { id: 9, nome: "De outra pessoa", idUsuario: 2 },
              ]
            : publicacoes,
      },
    }),
  );
  render(
    <MemoryRouter>
      <PainelDoBlog />
    </MemoryRouter>,
  );
  await screen.findByRole("button", { name: "Nova publicação" });
}

function preencher() {
  escrever("Título", "Serra no inverno");
  escrever("Resumo", "O que levar.");
  escrever("Texto", "Agasalho e documentos.");
}

describe("PainelDoBlog: publicações no menu Moderação", () => {
  beforeEach(() => {
    Object.values(chamadas).forEach((funcao) => funcao.mockReset());
    chamadas.post.mockResolvedValue({ data: { id: 12, publicada: true } });
    chamadas.patch.mockResolvedValue({ data: { id: 4 } });
    chamadas.delete.mockResolvedValue({});
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("cria e publica uma dica", async () => {
    await abrir([]);
    expect(screen.getByText("Nenhuma publicação ainda.")).toBeTruthy();

    clicar("Nova publicação");
    preencher();
    clicar("Publicar");

    await waitFor(() =>
      expect(chamadas.post).toHaveBeenCalledWith("/publicacoes", {
        tipo: "DICA",
        titulo: "Serra no inverno",
        resumo: "O que levar.",
        texto: "Agasalho e documentos.",
        idRoteiro: null,
        publicada: true,
      }),
    );
    expect(await screen.findByText("Publicação salva.")).toBeTruthy();
  });

  it("não salva sem título, resumo e texto", async () => {
    await abrir([]);
    clicar("Nova publicação");
    clicar("Salvar rascunho");

    expect(await screen.findByText("Preencha título, resumo e texto.")).toBeTruthy();
    expect(chamadas.post).not.toHaveBeenCalled();
  });

  it("o roteiro pronto pede um roteiro, e só oferece os seus", async () => {
    await abrir([]);
    clicar("Nova publicação");
    preencher();
    escrever("Tipo", "ROTEIRO");

    expect(screen.queryByRole("option", { name: "De outra pessoa" })).toBeNull();
    clicar("Publicar");
    expect(await screen.findByText("Escolha o roteiro que vai anexado.")).toBeTruthy();

    escrever("Roteiro anexado", "8");
    clicar("Publicar");

    await waitFor(() =>
      expect(chamadas.post).toHaveBeenCalledWith("/publicacoes", expect.objectContaining({ tipo: "ROTEIRO", idRoteiro: 8 })),
    );
  });

  it("abre um rascunho, envia a capa junto e publica", async () => {
    await abrir();
    clicar(/Rota do queijo/);
    expect(campo("Título").value).toBe("Rota do queijo");

    const capa = new File(["x"], "capa.png", { type: "image/png" });
    fireEvent.change(campo("Imagem de capa"), { target: { files: [capa] } });
    clicar("Publicar");

    await waitFor(() =>
      expect(chamadas.patch).toHaveBeenCalledWith("/publicacoes/4", expect.objectContaining({ publicada: true })),
    );
    await waitFor(() =>
      expect(chamadas.post).toHaveBeenCalledWith("/publicacoes/4/imagem", expect.any(FormData), {
        headers: { "Content-Type": "multipart/form-data" },
      }),
    );
  });

  it("uma publicada pode voltar para rascunho", async () => {
    await abrir([{ ...rascunho, publicada: true }]);
    clicar(/Rota do queijo/);
    clicar("Voltar para rascunho");

    await waitFor(() =>
      expect(chamadas.patch).toHaveBeenCalledWith("/publicacoes/4", expect.objectContaining({ publicada: false })),
    );
  });

  it("excluir pede confirmação", async () => {
    await abrir();
    clicar(/Rota do queijo/);

    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    clicar("Excluir");
    expect(chamadas.delete).not.toHaveBeenCalled();

    clicar("Excluir");
    await waitFor(() => expect(chamadas.delete).toHaveBeenCalledWith("/publicacoes/4"));
  });

  it("erro do servidor aparece e o texto digitado continua", async () => {
    chamadas.post.mockRejectedValue({ response: { data: { erro: "Falhou." } } });
    await abrir([]);
    clicar("Nova publicação");
    preencher();
    clicar("Publicar");

    expect(await screen.findByText("Falhou.")).toBeTruthy();
    expect(campo("Título").value).toBe("Serra no inverno");
  });
});
