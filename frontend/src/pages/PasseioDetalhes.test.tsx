import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "../services/api";
import PasseioDetalhes from "./PasseioDetalhes";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn() }, urlDoArquivo: (caminho: string) => caminho }));

const passeio = {
  id: 5,
  titulo: "Travessia da serra",
  resumo: "Dois dias de caminhada.",
  descricao: null,
  destino: "Urubici",
  duracaoDias: 2,
  duracaoTexto: null,
  precoDesdeCentavos: 45000,
  precoObservacao: "por pessoa",
  etiquetas: ["trilha"],
  incluso: "Guia",
  naoIncluso: null,
  organizadorTexto: "A Serra Viva organiza e cobra o passeio.",
  imagemUrl: null,
  imagemCredito: null,
  imagemFonte: null,
  destaque: false,
  parceiro: { id: 2, nome: "Serra Viva" },
};

async function abrirFormulario() {
  render(
    <MemoryRouter initialEntries={["/passeios/5"]}>
      <Routes>
        <Route path="/passeios/:id" element={<PasseioDetalhes />} />
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Quero saber mais" }));

  return screen.getByRole("button", { name: "Enviar pedido de informação" });
}

beforeEach(() => {
  vi.mocked(api.get).mockReset().mockResolvedValue({ data: passeio });
  vi.mocked(api.post).mockReset().mockResolvedValue({ data: {} });
});

describe("detalhe do passeio", () => {
  it("mostra o preço, quem organiza e que não é uma reserva", async () => {
    await abrirFormulario();

    expect(screen.getByText(/450,00/)).toBeTruthy();
    expect(screen.getByText("A Serra Viva organiza e cobra o passeio.")).toBeTruthy();
    expect(screen.getByText(/não uma reserva/)).toBeTruthy();
  });

  it("não deixa enviar sem o consentimento", async () => {
    const enviar = await abrirFormulario();

    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Ana Souza" } });
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "ana@exemplo.com" } });
    expect((enviar as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(enviar);
    expect(api.post).not.toHaveBeenCalled();
  });

  it("com o consentimento, envia os campos do formulário e confirma", async () => {
    const enviar = await abrirFormulario();

    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Ana Souza" } });
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "ana@exemplo.com" } });
    fireEvent.change(screen.getByLabelText(/Quantas pessoas/), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText(/Mensagem/), { target: { value: "Aceita crianças?" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(enviar);

    expect((await screen.findByRole("status")).textContent).toBe("Recebemos seu interesse. A empresa entra em contato.");
    expect(api.post).toHaveBeenCalledExactlyOnceWith("/passeios/5/interesses", {
      nome: "Ana Souza",
      email: "ana@exemplo.com",
      telefone: "",
      periodoPretendido: "",
      quantidadePessoas: 3,
      mensagem: "Aceita crianças?",
      consentimento: true,
    });
    expect((enviar as HTMLButtonElement).disabled).toBe(true);
  });

  it("se o envio falhar, avisa e mantém o que foi digitado", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("sem rede"));
    const enviar = await abrirFormulario();

    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Ana Souza" } });
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "ana@exemplo.com" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(enviar);

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect((screen.getByLabelText("Nome") as HTMLInputElement).value).toBe("Ana Souza");
  });
});
