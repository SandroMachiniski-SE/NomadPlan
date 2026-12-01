import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ItemRoteiro } from "../../types/roteiro";
import DetalhesDaParada from "./DetalhesDaParada";

const chamadas = vi.hoisted(() => ({ patch: vi.fn() }));

vi.mock("../../services/api", () => ({ default: { patch: chamadas.patch } }));

function item(extra: Partial<ItemRoteiro> = {}): ItemRoteiro {
  return {
    id: 7,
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

const abrir = () => fireEvent.click(screen.getByRole("button", { name: /Período, observação e custo|Editar detalhes/ }));
const custo = () => screen.getByPlaceholderText("0,00") as HTMLInputElement;
const total = () => screen.getByLabelText("Custo total do local") as HTMLInputElement;
const porPessoa = () => screen.getByLabelText("Custo por pessoa") as HTMLInputElement;

describe("DetalhesDaParada: custo total do local ou por pessoa", () => {
  beforeEach(() => {
    chamadas.patch.mockReset().mockResolvedValue({ data: {} });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("oferece as duas opções, com o total do local marcado; só uma vale por vez", () => {
    render(<DetalhesDaParada idRoteiro={1} item={item()} aoSalvar={vi.fn()} />);
    abrir();

    expect(total().checked).toBe(true);
    expect(porPessoa().checked).toBe(false);

    fireEvent.click(porPessoa());

    expect(porPessoa().checked).toBe(true);
    expect(total().checked).toBe(false);

    fireEvent.click(total());

    expect(total().checked).toBe(true);
    expect(porPessoa().checked).toBe(false);
  });

  it("salva o valor com o tipo escolhido", async () => {
    const aoSalvar = vi.fn();
    render(<DetalhesDaParada idRoteiro={1} item={item()} aoSalvar={aoSalvar} />);
    abrir();

    fireEvent.change(custo(), { target: { value: "50" } });
    fireEvent.click(porPessoa());
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(aoSalvar).toHaveBeenCalled());
    expect(chamadas.patch).toHaveBeenCalledWith(
      "/roteiros/1/itens/7",
      expect.objectContaining({ custoCentavos: 5000, custoPorPessoa: true }),
    );
  });

  it("sem escolher nada, o custo vale para o local inteiro", async () => {
    render(<DetalhesDaParada idRoteiro={1} item={item()} aoSalvar={vi.fn()} />);
    abrir();

    fireEvent.change(custo(), { target: { value: "120" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(chamadas.patch).toHaveBeenCalled());
    expect(chamadas.patch).toHaveBeenCalledWith(
      "/roteiros/1/itens/7",
      expect.objectContaining({ custoCentavos: 12_000, custoPorPessoa: false }),
    );
  });

  it("ao reabrir, mostra o tipo que estava salvo", () => {
    render(<DetalhesDaParada idRoteiro={1} item={item({ custoCentavos: 5000, custoPorPessoa: true })} aoSalvar={vi.fn()} />);
    abrir();

    expect(porPessoa().checked).toBe(true);
    expect(custo().value).toBe("50,00");
  });

  it("na lista, o valor por pessoa mostra também o total das pessoas do roteiro", () => {
    render(
      <DetalhesDaParada
        idRoteiro={1}
        item={item({ custoCentavos: 5000, custoPorPessoa: true })}
        aoSalvar={vi.fn()}
        numeroPessoas={4}
      />,
    );

    const selo = screen.getByTitle("Custo previsto por pessoa");

    expect(selo.textContent).toContain("por pessoa");
    expect(selo.textContent).toContain("200,00");
  });

  it("o custo do local inteiro aparece só com o valor", () => {
    render(<DetalhesDaParada idRoteiro={1} item={item({ custoCentavos: 5000 })} aoSalvar={vi.fn()} numeroPessoas={4} />);

    const selo = screen.getByTitle("Custo previsto do local inteiro");

    expect(selo.textContent).toContain("50,00");
    expect(selo.textContent).not.toContain("por pessoa");
  });

  it("com uma pessoa só, avisa para informar quantas são no Orçamento", () => {
    render(<DetalhesDaParada idRoteiro={1} item={item()} aoSalvar={vi.fn()} />);
    abrir();
    fireEvent.click(porPessoa());

    expect(screen.getByText(/Informe o nº de pessoas no Orçamento/)).toBeTruthy();
  });
});
