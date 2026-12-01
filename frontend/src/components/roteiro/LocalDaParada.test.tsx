import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalizacaoDoEndereco } from "../../services/cidades";
import LocalDaParada from "./LocalDaParada";

const servico = vi.hoisted(() => ({ localizarEndereco: vi.fn() }));

vi.mock("../../services/cidades", () => ({ localizarEndereco: servico.localizarEndereco }));

// O mapa de verdade é conferido no navegador; aqui ele só mostra o que recebe e deixa "clicar".
vi.mock("../MapaDeLocalizacaoCarregavel", () => ({
  default: ({
    posicao,
    foco,
    aoMarcar,
  }: {
    posicao: { latitude: number; longitude: number } | null;
    foco: { latitude: number; longitude: number; zoom: number } | null;
    aoMarcar: (latitude: number, longitude: number) => void;
  }) => (
    <div>
      <span data-testid="pino">{posicao ? `${posicao.latitude},${posicao.longitude}` : "sem pino"}</span>
      <span data-testid="foco">{foco ? `${foco.latitude},${foco.longitude},${foco.zoom}` : "sem foco"}</span>
      <button type="button" onClick={() => aoMarcar(-20.4, -43.5)}>
        clicar no mapa
      </button>
    </div>
  ),
}));

const achado = (extra: Partial<LocalizacaoDoEndereco> = {}): LocalizacaoDoEndereco => ({
  latitude: -20.38,
  longitude: -43.51,
  descricao: "Rua das Flores, Ouro Preto",
  precisao: "endereco",
  ...extra,
});

function montar(props: Partial<Parameters<typeof LocalDaParada>[0]> = {}) {
  const aoMudar = vi.fn();

  render(<LocalDaParada nome="" cidade="" posicao={null} aoMudar={aoMudar} {...props} />);

  return { aoMudar };
}

const procurar = () => fireEvent.click(screen.getByRole("button", { name: "Procurar no mapa" }));
const campoEndereco = () => screen.getByPlaceholderText("Ex.: Rua das Flores, 120");

describe("LocalDaParada", () => {
  beforeEach(() => {
    servico.localizarEndereco.mockReset().mockResolvedValue(null);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("leva o mapa para o centro da cidade escolhida, sem aviso nenhum", async () => {
    servico.localizarEndereco.mockResolvedValue(achado({ precisao: "cidade", descricao: "Ouro Preto" }));
    montar({ cidade: "Ouro Preto" });

    await waitFor(() => expect(screen.getByTestId("foco").textContent).toBe("-20.38,-43.51,13"), { timeout: 2000 });
    expect(servico.localizarEndereco).toHaveBeenCalledWith("", "Ouro Preto");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("sem cidade, ou com a posição já marcada, o mapa não vai para a cidade", async () => {
    const { aoMudar } = montar({ cidade: "" });

    await new Promise((resolver) => setTimeout(resolver, 800));
    expect(servico.localizarEndereco).not.toHaveBeenCalled();
    expect(aoMudar).not.toHaveBeenCalled();
  });

  it("editando uma parada que já tem lugar, o mapa fica nele", async () => {
    montar({ cidade: "Ouro Preto", posicao: { latitude: -26.3, longitude: -48.8 } });

    expect(screen.getByTestId("pino").textContent).toBe("-26.3,-48.8");
    await new Promise((resolver) => setTimeout(resolver, 800));
    expect(servico.localizarEndereco).not.toHaveBeenCalled();
    expect(screen.getByTestId("foco").textContent).toBe("sem foco");
  });

  it("falha ao levar o mapa para a cidade é silenciosa", async () => {
    servico.localizarEndereco.mockRejectedValue(new Error("fora do ar"));
    montar({ cidade: "Ouro Preto" });

    await waitFor(() => expect(servico.localizarEndereco).toHaveBeenCalled(), { timeout: 2000 });
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByTestId("foco").textContent).toBe("sem foco");
  });

  it("procura pelo endereço, marca o pino e avisa que achou", async () => {
    const { aoMudar } = montar({ cidade: "Ouro Preto", nome: "Pousada do Zé" });

    servico.localizarEndereco.mockResolvedValueOnce(achado());
    fireEvent.change(campoEndereco(), { target: { value: "Rua das Flores, 120" } });
    procurar();

    await waitFor(() => expect(aoMudar).toHaveBeenCalledWith({ latitude: -20.38, longitude: -43.51 }));
    expect(servico.localizarEndereco).toHaveBeenCalledWith("Rua das Flores, 120", "Ouro Preto");
    expect(screen.getByRole("status").textContent).toContain("Encontrado: Rua das Flores, Ouro Preto");
    expect(screen.getByTestId("foco").textContent).toBe("-20.38,-43.51,17");
  });

  it("sem endereço, procura pelo nome da hospedagem; Enter no campo também procura", async () => {
    const { aoMudar } = montar({ cidade: "Ouro Preto", nome: "  Pousada do Zé  " });

    servico.localizarEndereco.mockResolvedValue(achado());
    fireEvent.keyDown(campoEndereco(), { key: "Enter" });

    await waitFor(() => expect(aoMudar).toHaveBeenCalled());
    expect(servico.localizarEndereco).toHaveBeenCalledWith("Pousada do Zé", "Ouro Preto");
  });

  it("achou só a cidade: leva o mapa até ela e pede o clique no lugar exato", async () => {
    const { aoMudar } = montar({ cidade: "Ouro Preto", nome: "Pousada do Zé" });

    servico.localizarEndereco.mockResolvedValueOnce(achado({ precisao: "cidade", descricao: "Ouro Preto, MG" }));
    procurar();

    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Clique onde fica"));
    expect(aoMudar).not.toHaveBeenCalled();
    expect(screen.getByTestId("foco").textContent).toBe("-20.38,-43.51,13");
  });

  it("não achou nada, ou a consulta falhou: orienta a clicar no mapa", async () => {
    montar({ cidade: "Ouro Preto", nome: "Pousada do Zé" });

    servico.localizarEndereco.mockResolvedValueOnce(null);
    procurar();
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Não encontramos esse lugar"));

    servico.localizarEndereco.mockRejectedValueOnce(new Error("fora do ar"));
    procurar();
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Não foi possível procurar agora"));
  });

  it("pede a cidade e o que procurar antes de consultar", () => {
    const { aoMudar } = montar({ cidade: "", nome: "" });

    procurar();
    expect(screen.getByRole("status").textContent).toContain("Escolha a cidade");

    montar({ cidade: "Ouro Preto", nome: "  " });
    fireEvent.click(screen.getAllByRole("button", { name: "Procurar no mapa" })[1]);
    expect(screen.getAllByRole("status")[1].textContent).toContain("Digite o endereço ou o nome");

    expect(servico.localizarEndereco).not.toHaveBeenCalled();
    expect(aoMudar).not.toHaveBeenCalled();
  });

  it("clicar no mapa marca o lugar", () => {
    const { aoMudar } = montar({ cidade: "Ouro Preto" });

    fireEvent.click(screen.getByRole("button", { name: "clicar no mapa" }));
    expect(aoMudar).toHaveBeenCalledWith({ latitude: -20.4, longitude: -43.5 });
  });

  it("com o lugar marcado, mostra as coordenadas e o botão Tirar do mapa", () => {
    const { aoMudar } = montar({ posicao: { latitude: -26.30442, longitude: -48.84865 } });

    expect(screen.getByText(/Marcado: -26.30442, -48.84865/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Tirar do mapa" }));
    expect(aoMudar).toHaveBeenCalledWith(null);
  });

  it("sem lugar marcado, não mostra Tirar do mapa", () => {
    montar();

    expect(screen.queryByRole("button", { name: "Tirar do mapa" })).toBeNull();
  });

  it("uma procura em andamento não tira o pino de onde a pessoa clicou", async () => {
    const { aoMudar } = montar({ cidade: "Ouro Preto", nome: "Pousada do Zé" });
    let responder: (valor: LocalizacaoDoEndereco) => void = () => undefined;

    servico.localizarEndereco.mockReturnValueOnce(new Promise<LocalizacaoDoEndereco>((resolver) => (responder = resolver)));
    procurar();
    expect(screen.getByRole("button", { name: "Procurando..." })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "clicar no mapa" }));
    responder(achado());

    await waitFor(() => expect(screen.getByRole("button", { name: "Procurar no mapa" })).toBeTruthy());
    expect(aoMudar).toHaveBeenCalledTimes(1);
    expect(aoMudar).toHaveBeenCalledWith({ latitude: -20.4, longitude: -43.5 });
  });
});
