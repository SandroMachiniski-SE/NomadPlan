import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DocumentosDoPais } from "../../types/roteiro";
import DocumentosDaViagem from "./DocumentosDaViagem";

const chamadas = vi.hoisted(() => ({ put: vi.fn() }));

vi.mock("../../services/api", () => ({ default: chamadas }));

const fonte = { nome: "Polícia Federal", url: "https://www.gov.br/pf" };
const paises: DocumentosDoPais[] = [
  {
    pais: "UY",
    nome: "Uruguai",
    itens: [
      { codigo: "UY-identidade", texto: "Identidade", detalhe: "Menos de 10 anos.", quando: "sempre", confirmar: false, fonte, feito: true },
      { codigo: "UY-carro-seguro", texto: "Carta Verde", detalhe: "Seguro.", quando: "carro", confirmar: true, fonte, feito: false },
    ],
  },
];

describe("DocumentosDaViagem", () => {
  beforeEach(() => {
    chamadas.put.mockReset().mockResolvedValue({});
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("não aparece quando o roteiro não sai do Brasil", () => {
    const { container } = render(<DocumentosDaViagem idRoteiro={3} paises={[]} aoMudar={vi.fn()} />);

    expect(container.innerHTML).toBe("");
  });

  it("lista por país com a fonte; o que depende do carro não entra na conta e o não oficial pede confirmação", () => {
    render(<DocumentosDaViagem idRoteiro={3} paises={paises} conferidoEm="2026-12-29" aoMudar={vi.fn()} />);

    expect(screen.getByRole("heading", { name: "Uruguai" })).toBeTruthy();
    expect(screen.getByText("1 de 1")).toBeTruthy();
    expect(screen.getByText("Se for de carro.")).toBeTruthy();
    expect(screen.getAllByText("Confirme antes de viajar")).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: "Polícia Federal" })).toHaveLength(2);
    expect(screen.getByText(/revisada em 29\/12\/2026/)).toBeTruthy();
  });

  it("marcar avisa a API e recarrega o roteiro; a falha aparece na tela", async () => {
    const aoMudar = vi.fn();
    render(<DocumentosDaViagem idRoteiro={3} paises={paises} aoMudar={aoMudar} />);

    fireEvent.click(screen.getByLabelText("Carta Verde"));
    await waitFor(() => expect(aoMudar).toHaveBeenCalled());
    expect(chamadas.put).toHaveBeenCalledWith("/roteiros/3/documentos/UY-carro-seguro", { feito: true });

    chamadas.put.mockRejectedValue(new Error("sem rede"));
    fireEvent.click(screen.getByLabelText("Identidade"));
    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  it("quem só lê não marca", () => {
    render(<DocumentosDaViagem idRoteiro={3} paises={paises} aoMudar={vi.fn()} somenteLeitura />);

    expect((screen.getByLabelText("Identidade") as HTMLInputElement).disabled).toBe(true);
  });
});
