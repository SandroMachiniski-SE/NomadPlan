import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import api from "../services/api";
import { guardarConfiguracoes } from "../services/configuracoes";
import Dicas from "./Dicas";

vi.mock("../services/api", () => ({ default: { get: vi.fn() }, urlDoArquivo: (caminho: string) => caminho }));

const dica = {
  id: 7,
  titulo: "Mirante ao amanhecer",
  anotacao: "Chegue antes das seis.",
  linkInstagram: "https://www.instagram.com/reel/ABC123/",
  perfilOrigem: "viajante",
  imagemUrl: null,
  imagemCredito: null,
  destaque: false,
  dataCriacao: "2026-12-01T12:00:00.000Z",
  ponto: null,
  roteiro: null,
};
const semPerfil = { instagramUrl: null, instagramUsuario: null };
const comPerfil = { instagramUrl: "https://www.instagram.com/nomadplan/", instagramUsuario: "nomadplan" };

let dicas: () => Promise<unknown>;

const mostrar = (endereco = "/dicas") =>
  render(
    <MemoryRouter initialEntries={[endereco]}>
      <Dicas />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  dicas = () => Promise.resolve({ data: { total: 1, dados: [dica] } });
  vi.mocked(api.get).mockImplementation((caminho) =>
    caminho === "/configuracoes" ? Promise.resolve({ data: semPerfil }) : (dicas() as ReturnType<typeof api.get>),
  );
});

afterEach(() => {
  act(() => guardarConfiguracoes(semPerfil));
  vi.restoreAllMocks();
  vi.mocked(api.get).mockReset();
});

describe("aba Dicas", () => {
  it("mostra os cartões com o caminho para a dica", async () => {
    mostrar();

    expect((await screen.findByRole("link", { name: /Mirante ao amanhecer/ })).getAttribute("href")).toBe("/dicas/7");
  });

  it("avisa quando não há dica nenhuma", async () => {
    dicas = () => Promise.resolve({ data: { total: 0, dados: [] } });
    mostrar();

    expect(await screen.findByText("Ainda não há dicas por aqui.")).toBeTruthy();
  });

  it("no erro, permite tentar de novo", async () => {
    dicas = () => Promise.reject(new Error("fora do ar"));
    mostrar();
    expect(await screen.findByText("Não foi possível carregar as dicas.")).toBeTruthy();

    dicas = () => Promise.resolve({ data: { total: 1, dados: [dica] } });
    fireEvent.click(screen.getByRole("button", { name: /Tentar/ }));

    expect(await screen.findByRole("link", { name: /Mirante ao amanhecer/ })).toBeTruthy();
  });

  it("só mostra o botão do Instagram quando o perfil está cadastrado", async () => {
    mostrar();
    await screen.findByRole("link", { name: /Mirante ao amanhecer/ });
    expect(screen.queryByRole("link", { name: /Instagram/ })).toBeNull();

    act(() => guardarConfiguracoes(comPerfil));

    const botao = screen.getByRole("link", { name: /Instagram/ });
    expect(botao.getAttribute("href")).toBe(comPerfil.instagramUrl);
    expect(botao.getAttribute("rel")).toContain("noopener");
  });

  it("filtra pelas dicas do ponto que veio no endereço e pelos destaques", async () => {
    mostrar("/dicas?ponto=3");
    await screen.findByRole("link", { name: /Mirante ao amanhecer/ });
    expect(api.get).toHaveBeenCalledWith("/dicas", expect.objectContaining({ params: expect.objectContaining({ pontoId: "3" }) }));

    fireEvent.click(screen.getByRole("button", { name: "Destaques" }));
    await screen.findByRole("link", { name: /Mirante ao amanhecer/ });

    const ultima = vi.mocked(api.get).mock.lastCall;
    expect(ultima?.[1]?.params).toMatchObject({ destaque: true });
    expect(ultima?.[1]?.params).not.toHaveProperty("pontoId");
  });
});
