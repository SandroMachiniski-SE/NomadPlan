import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ItemRoteiro } from "../../types/roteiro";
import DetalhesDaParada from "./DetalhesDaParada";

const chamadas = vi.hoisted(() => ({
  patch: vi.fn(),
  get: vi.fn(() => Promise.resolve({ data: { dados: [
    { moeda: "ARS", porReal: 260.5, data: "2026-12-29" },
    { moeda: "USD", porReal: 0.2, data: "2026-12-29" },
  ] } })),
}));

vi.mock("../../services/api", () => ({ default: chamadas }));

// O mapa de verdade é conferido no navegador; aqui basta saber o que ele recebe e devolve.
vi.mock("./LocalDaParada", () => ({
  default: ({ posicao, cidade, aoMudar }: { posicao: { latitude: number; longitude: number } | null; cidade: string; aoMudar: (p: { latitude: number; longitude: number } | null) => void }) => (
    <div>
      <span data-testid="local">{posicao ? `${posicao.latitude},${posicao.longitude}` : "sem local"}</span>
      <span data-testid="cidade-do-mapa">{cidade}</span>
      <button type="button" onClick={() => aoMudar({ latitude: -20.4, longitude: -43.5 })}>
        marcar
      </button>
      <button type="button" onClick={() => aoMudar(null)}>
        tirar
      </button>
    </div>
  ),
}));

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

const abrir = () => fireEvent.click(screen.getByRole("button", { name: /(Período, o|O)bservação e custo|Editar detalhes/ }));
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

  describe("local da hospedagem digitada", () => {
    const hospedagem = (extra: Partial<ItemRoteiro> = {}) =>
      item({ idPonto: null, ponto: null, titulo: "Pousada do Zé", pernoite: true, ...extra });

    it("uma hospedagem digitada pode ter o lugar editado; o salvamento leva a posição", async () => {
      render(<DetalhesDaParada idRoteiro={1} item={hospedagem({ latitude: -26.3, longitude: -48.8 })} aoSalvar={vi.fn()} cidadeDoMapa="Ouro Preto" />);
      abrir();

      expect(screen.getByTestId("local").textContent).toBe("-26.3,-48.8");
      expect(screen.getByTestId("cidade-do-mapa").textContent).toBe("Ouro Preto");

      fireEvent.click(screen.getByRole("button", { name: "marcar" }));
      fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

      await waitFor(() => expect(chamadas.patch).toHaveBeenCalled());
      expect(chamadas.patch).toHaveBeenCalledWith(
        "/roteiros/1/itens/7",
        expect.objectContaining({ latitude: -20.4, longitude: -43.5 }),
      );
    });

    it("tirar do mapa envia nulos; sem posição nenhuma também", async () => {
      render(<DetalhesDaParada idRoteiro={1} item={hospedagem({ latitude: -26.3, longitude: -48.8 })} aoSalvar={vi.fn()} />);
      abrir();
      fireEvent.click(screen.getByRole("button", { name: "tirar" }));
      fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

      await waitFor(() => expect(chamadas.patch).toHaveBeenCalled());
      expect(chamadas.patch).toHaveBeenCalledWith("/roteiros/1/itens/7", expect.objectContaining({ latitude: null, longitude: null }));
    });

    it("um ponto digitado que já tem local marcado também pode ter o lugar movido", () => {
      const digitado = item({ idPonto: null, ponto: null, titulo: "Mirante do Zé", latitude: -26.3, longitude: -48.8 });
      render(<DetalhesDaParada idRoteiro={1} item={digitado} aoSalvar={vi.fn()} />);
      abrir();

      expect(screen.getByTestId("local").textContent).toBe("-26.3,-48.8");
    });

    it("ponto cadastrado e atividade livre sem local não ganham o mapa nem enviam posição", async () => {
      const { unmount } = render(<DetalhesDaParada idRoteiro={1} item={item()} aoSalvar={vi.fn()} />);
      abrir();

      expect(screen.queryByTestId("local")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

      await waitFor(() => expect(chamadas.patch).toHaveBeenCalled());
      expect(chamadas.patch.mock.calls[0][1]).not.toHaveProperty("latitude");
      unmount();

      render(<DetalhesDaParada idRoteiro={1} item={item({ idPonto: null, ponto: null, titulo: "Rolê" })} aoSalvar={vi.fn()} />);
      abrir();

      expect(screen.queryByTestId("local")).toBeNull();
    });
  });
});

describe("DetalhesDaParada: parada em outro país", () => {
  it("mostra o custo em reais com o valor na moeda de lá", async () => {
    render(<DetalhesDaParada idRoteiro={1} item={item({ pais: "AR", custoCentavos: 5000, custoPorPessoa: true })} aoSalvar={vi.fn()} />);

    expect(await screen.findByText(/Cerca de ARS 13\.025 por pessoa \(1 real = 260,5 ARS em 29\/12\/2026\)/)).toBeTruthy();
    expect(screen.getByText(/R\$\s*50,00/)).toBeTruthy();

    abrir();
    fireEvent.change(custo(), { target: { value: "10" } });
    expect(screen.getByText(/Cerca de ARS 2\.605\./)).toBeTruthy();
  });

  it("no Brasil só aparece o valor em reais", () => {
    render(<DetalhesDaParada idRoteiro={1} item={item({ pais: "BR", custoCentavos: 5000 })} aoSalvar={vi.fn()} />);

    expect(screen.queryByText(/Cerca de/)).toBeNull();
  });
});
