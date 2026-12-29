import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "../../services/api";
import PainelConfiguracoes from "./PainelConfiguracoes";
import PainelDicas from "./PainelDicas";
import PainelInteresses from "./PainelInteresses";
import PainelParceiros from "./PainelParceiros";
import PainelPasseios from "./PainelPasseios";

vi.mock("../../services/api", () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
  urlDoArquivo: (caminho: string) => caminho,
}));
vi.mock("../../context/useAuth", () => ({ useAuth: () => ({ usuario: { id: 1 } }) }));

const rascunho = {
  id: 7,
  titulo: "Mirante ao amanhecer",
  anotacao: null,
  linkInstagram: "https://www.instagram.com/reel/ABC123/",
  perfilOrigem: null,
  imagemUrl: null,
  imagemCredito: null,
  destaque: false,
  status: "RASCUNHO",
  ponto: null,
  roteiro: null,
};
const parceiro = {
  id: 2,
  nome: "Serra Viva",
  descricao: null,
  contatoNome: null,
  contatoEmail: "contato@serraviva.com",
  contatoTelefone: null,
  site: null,
  ativo: true,
  observacoes: null,
  passeios: 0,
};
const interesse = {
  id: 9,
  nome: "Ana Souza",
  email: "ana@exemplo.com",
  telefone: null,
  periodoPretendido: null,
  quantidadePessoas: 2,
  mensagem: "Aceita crianças?",
  status: "NOVO",
  consentimentoEm: "2026-12-01T12:00:00.000Z",
  enviadoAoParceiroEm: null,
  dataCriacao: "2026-12-01T12:00:00.000Z",
  passeio: { id: 5, titulo: "Travessia da serra", parceiro: { id: 2, nome: "Serra Viva" } },
};
const reel = { id: "r1", link: "https://www.instagram.com/reel/R1/", capaUrl: null, legenda: "Praia vazia", publicadoEm: null, usuario: "nomadplan", idDica: null };

let respostas: Record<string, unknown>;
const buscas = (caminho: string) => vi.mocked(api.get).mock.calls.filter(([url]) => url === caminho).length;
const mostrar = (painel: React.ReactNode) => render(<MemoryRouter>{painel}</MemoryRouter>);

beforeEach(() => {
  respostas = {
    "/admin/dicas": { dados: [rascunho] },
    "/admin/instagram": { conectado: false, usuario: null, expiraEm: null },
    "/roteiros": { dados: [] },
    "/admin/parceiros": { dados: [parceiro] },
    "/admin/passeios": { dados: [] },
    "/admin/interesses": { dados: [interesse] },
    "/configuracoes": { instagramUrl: null, instagramUsuario: null },
    "/admin/instagram/reels": { dados: [reel], proxima: null },
  };
  vi.mocked(api.get).mockReset().mockImplementation((url) => Promise.resolve({ data: respostas[url] }));
  for (const metodo of [api.post, api.patch, api.put, api.delete]) vi.mocked(metodo).mockReset().mockResolvedValue({ data: { id: 7 } });
});

describe("painel de dicas", () => {
  it("publicar chama a rota de situação e recarrega a lista", async () => {
    mostrar(<PainelDicas />);
    const publicar = await screen.findByRole("button", { name: "Publicar: Mirante ao amanhecer" });
    const antes = buscas("/admin/dicas");

    respostas["/admin/dicas"] = { dados: [{ ...rascunho, status: "PUBLICADO" }] };
    fireEvent.click(publicar);

    expect(api.patch).toHaveBeenCalledExactlyOnceWith("/admin/dicas/7/status", { status: "PUBLICADO" });
    await waitFor(() => expect(buscas("/admin/dicas")).toBe(antes + 1));
    expect(await screen.findByText("Publicado")).toBeTruthy();
  });

  it("cria a dica e envia a capa em seguida", async () => {
    mostrar(<PainelDicas />);
    await screen.findByText("Mirante ao amanhecer");

    fireEvent.change(screen.getByLabelText("Link do Reel"), { target: { value: "https://www.instagram.com/reel/XYZ/" } });
    fireEvent.change(screen.getByLabelText("Título"), { target: { value: "Trilha curta" } });
    fireEvent.change(screen.getByLabelText("Capa"), { target: { files: [new File(["x"], "capa.png", { type: "image/png" })] } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar dica" }));

    expect(await screen.findByText(/Dica salva como rascunho/)).toBeTruthy();
    expect(api.post).toHaveBeenNthCalledWith(
      1,
      "/admin/dicas",
      expect.objectContaining({ titulo: "Trilha curta", linkInstagram: "https://www.instagram.com/reel/XYZ/", idPonto: null, idRoteiro: null }),
    );
    expect(vi.mocked(api.post).mock.calls[1][0]).toBe("/admin/dicas/7/imagem");
  });

  it("se só a capa falhar, salvar de novo edita em vez de duplicar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(api.post).mockResolvedValueOnce({ data: { id: 7 } }).mockRejectedValueOnce(new Error("arquivo grande"));
    mostrar(<PainelDicas />);

    fireEvent.change(screen.getByLabelText("Link do Reel"), { target: { value: "https://www.instagram.com/reel/XYZ/" } });
    fireEvent.change(screen.getByLabelText("Título"), { target: { value: "Trilha curta" } });
    fireEvent.change(screen.getByLabelText("Capa"), { target: { files: [new File(["x"], "capa.png", { type: "image/png" })] } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar dica" }));
    expect(await screen.findByRole("alert")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Salvar dica" }));
    expect(api.patch).toHaveBeenCalledWith("/admin/dicas/7", expect.objectContaining({ titulo: "Trilha curta" }));
  });

  it("com a conta conectada, transforma os Reels marcados em rascunhos", async () => {
    respostas["/admin/instagram"] = { conectado: true, usuario: "nomadplan", expiraEm: "2027-02-01T00:00:00.000Z" };
    mostrar(<PainelDicas />);

    fireEvent.click(await screen.findByRole("button", { name: "Ver meus Reels" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Praia vazia" }));
    fireEvent.click(screen.getByRole("button", { name: /Trazer para as dicas/ }));

    expect(api.post).toHaveBeenCalledExactlyOnceWith("/admin/instagram/reels/importar", { ids: ["r1"] });
    expect(await screen.findByText("Já é dica")).toBeTruthy();
  });

  it("sem conta conectada, não oferece a escolha de Reels", async () => {
    mostrar(<PainelDicas />);

    expect(await screen.findByText(/Conecte a conta do NomadPlan em Configurações/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ver meus Reels" })).toBeNull();
  });
});

describe("painéis de parceiros e passeios", () => {
  it("cadastra um parceiro", async () => {
    mostrar(<PainelParceiros />);
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Rota Sul" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar parceiro" }));

    expect(api.post).toHaveBeenCalledWith("/admin/parceiros", expect.objectContaining({ nome: "Rota Sul" }));
    expect(await screen.findByText("Parceiro salvo.")).toBeTruthy();
  });

  it("manda o preço em centavos e as etiquetas separadas", async () => {
    mostrar(<PainelPasseios />);
    await screen.findByRole("option", { name: "Serra Viva" });
    fireEvent.change(screen.getByLabelText("Parceiro"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Título"), { target: { value: "Travessia" } });
    fireEvent.change(screen.getByLabelText("Resumo"), { target: { value: "Dois dias" } });
    fireEvent.change(screen.getByLabelText("Destino"), { target: { value: "Urubici" } });
    fireEvent.change(screen.getByLabelText(/Preço a partir de/), { target: { value: "450,50" } });
    fireEvent.change(screen.getByLabelText(/Etiquetas/), { target: { value: "trilha, serra," } });
    fireEvent.change(screen.getByLabelText("Quem organiza e cobra"), { target: { value: "Serra Viva" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar passeio" }));

    expect(api.post).toHaveBeenCalledWith(
      "/admin/passeios",
      expect.objectContaining({ idParceiro: 2, precoDesdeCentavos: 45050, etiquetas: ["trilha", "serra"], duracaoDias: null }),
    );
  });
});

describe("painel de interesses", () => {
  it("mostra o contato, filtra e marca como enviado ao parceiro", async () => {
    mostrar(<PainelInteresses />);
    expect(await screen.findByRole("link", { name: "ana@exemplo.com" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Marcar como enviado ao parceiro" }));
    expect(api.patch).toHaveBeenCalledWith("/admin/interesses/9/status", { status: "ENVIADO_AO_PARCEIRO" });

    fireEvent.click(within(screen.getByRole("group", { name: "Situação dos interesses" })).getByRole("button", { name: "Novo" }));
    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith("/admin/interesses", expect.objectContaining({ params: expect.objectContaining({ status: "NOVO" }) })),
    );
  });
});

describe("painel de configurações", () => {
  it("salva o perfil, mostra o botão e depois limpa", async () => {
    vi.mocked(api.patch).mockResolvedValueOnce({ data: { instagramUrl: "https://www.instagram.com/nomadplan/", instagramUsuario: "nomadplan" } });
    mostrar(<PainelConfiguracoes />);
    expect(await screen.findByText(/O botão fica oculto/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Perfil/, { selector: "input" }), { target: { value: "@nomadplan" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(api.patch).toHaveBeenCalledWith("/admin/configuracoes", { instagramUrl: "@nomadplan" });
    expect((await screen.findByRole("link", { name: /Instagram/ })).getAttribute("href")).toBe("https://www.instagram.com/nomadplan/");

    vi.mocked(api.patch).mockResolvedValueOnce({ data: { instagramUrl: null, instagramUsuario: null } });
    fireEvent.click(screen.getByRole("button", { name: "Limpar" }));
    expect(api.patch).toHaveBeenLastCalledWith("/admin/configuracoes", { instagramUrl: "" });
    expect(await screen.findByText(/O botão fica oculto/)).toBeTruthy();
  });

  it("conecta a conta com o token colado", async () => {
    mostrar(<PainelConfiguracoes />);
    fireEvent.change(await screen.findByLabelText(/Token de acesso/), { target: { value: " IGtoken " } });
    fireEvent.click(screen.getByRole("button", { name: "Conectar" }));

    expect(api.put).toHaveBeenCalledWith("/admin/instagram", { token: "IGtoken" });
  });
});
