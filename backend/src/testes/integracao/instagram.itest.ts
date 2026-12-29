import "../ambiente";
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { TipoConta } from "@prisma/client";
import prisma from "../../lib/prisma";
import { criarCliente, criarUsuario, iniciarServidor, limparBanco, PNG_MINIMO, type ServidorDeTeste } from "../suporte";
import { instalarInstagramFalso, type RespostaFalsa } from "../instagramFalso";
import { renovarSePreciso } from "../../lib/instagram";
import { decifrar } from "../../lib/criptografia";

describe("Reels da conta do NomadPlan", () => {
  let servidor: ServidorDeTeste;
  let api: ReturnType<typeof criarCliente>;
  let admin: Awaited<ReturnType<typeof criarUsuario>>;

  before(async () => {
    servidor = await iniciarServidor();
    api = criarCliente(servidor.base);
  });

  beforeEach(async () => {
    await limparBanco();
    admin = await criarUsuario({ nome: "Admin", tipoConta: TipoConta.ADMIN });
  });

  after(async () => {
    await servidor.fechar();
  });

  const TOKEN = "IGAAtoken-de-teste-1234567890";
  const DIA = 24 * 60 * 60 * 1000;
  const reel = (id: string, extra: object = {}) => ({
    id,
    media_type: "VIDEO",
    permalink: `https://www.instagram.com/reel/R${id}/`,
    thumbnail_url: "https://scontent.cdninstagram.com/capa.png",
    timestamp: "2026-12-20T12:00:00+0000",
    username: "nomadplan",
    caption: "Nascer do sol na serra\nLeve casaco.\n#serra #frio",
    ...extra,
  });

  async function comInstagram(responder: (url: URL) => RespostaFalsa, testar: (chamadas: URL[]) => Promise<void>) {
    const falso = instalarInstagramFalso(
      (url) => responder(url) ?? (url.pathname.endsWith("/me") ? { corpo: { user_id: "1", username: "nomadplan" } } : undefined),
      PNG_MINIMO,
    );
    try {
      await testar(falso.chamadas);
    } finally {
      falso.desinstalar();
    }
  }

  const conectar = (token = TOKEN) => api("PUT", "/admin/instagram", { token: admin.token, json: { token } });
  const listar = (filtro = "") => api("GET", `/admin/instagram/reels${filtro}`, { token: admin.token });
  const importar = (...ids: string[]) => api("POST", "/admin/instagram/reels/importar", { token: admin.token, json: { ids } });

  it("sem conta conectada, avisa em vez de quebrar", async () => {
    const situacao = await api("GET", "/admin/instagram", { token: admin.token });

    assert.deepEqual(situacao.corpo, { conectado: false, usuario: null, expiraEm: null });
    assert.equal((await listar()).status, 409);
    assert.equal(await renovarSePreciso(), false);
  });

  it("guarda o token criptografado, nunca o devolve, e desconecta", async () => {
    await comInstagram(
      () => undefined,
      async () => {
        const r = await conectar();

        assert.equal(r.corpo.conectado, true);
        assert.equal(r.corpo.usuario, "nomadplan");
        assert.ok(!r.texto.includes(TOKEN));
        const { tokenCifrado } = await prisma.conexaoInstagram.findFirstOrThrow();
        assert.ok(!tokenCifrado.includes(TOKEN));
        assert.equal(decifrar(tokenCifrado), TOKEN);

        assert.equal((await api("DELETE", "/admin/instagram", { token: admin.token })).status, 204);
        assert.equal((await listar()).status, 409);
      },
    );
  });

  it("recusa token inválido e quem não é administrador", async () => {
    const { token } = await criarUsuario({ tipoConta: TipoConta.MODERADOR });

    await comInstagram(
      () => ({ status: 400, corpo: { error: { code: 190 } } }),
      async () => {
        const r = await conectar();
        assert.equal(r.status, 409);
        assert.match(r.corpo.erro, /recusou o token/);
        assert.equal((await conectar("curto")).status, 400);
        assert.equal(await prisma.conexaoInstagram.count(), 0);
      },
    );
    assert.equal((await api("GET", "/admin/instagram", { token })).status, 403);
    assert.equal((await api("GET", "/admin/instagram/reels", { token })).status, 403);
  });

  it("lista só os Reels e o escolhido vira rascunho com capa, título e anotação, uma vez só", async () => {
    const midias = [
      reel("11"),
      reel("12", { media_type: "IMAGE", permalink: "https://www.instagram.com/p/foto/" }),
      reel("13", { thumbnail_url: "https://golpe.com/capa.png", caption: undefined }),
    ];

    await comInstagram(
      (url) => {
        if (url.pathname.endsWith("/me/media")) return { corpo: { data: midias, paging: { cursors: { after: "abc" }, next: "https://x" } } };
        const midia = midias.find((m) => url.pathname.endsWith(`/${m.id}`));
        return midia && { corpo: midia };
      },
      async () => {
        await conectar();
        const lista = await listar();
        assert.deepEqual(lista.corpo.dados.map((r: { id: string }) => r.id), ["11", "13"]);
        assert.equal(lista.corpo.proxima, "abc");
        assert.ok(!lista.texto.includes(TOKEN));

        const r = await importar("11", "12", "13", "11");
        assert.equal(r.status, 201, r.texto);
        assert.equal(r.corpo.total, 2);
        const [primeira, segunda] = r.corpo.dados;
        assert.equal(primeira.status, "RASCUNHO");
        assert.equal(primeira.titulo, "Nascer do sol na serra");
        assert.equal(primeira.anotacao, "Leve casaco.");
        assert.equal(primeira.perfilOrigem, "nomadplan");
        assert.match(primeira.imagemUrl, /^\/uploads\/dicas\/.+\.png$/);
        // Capa fora dos endereços da Meta não é baixada.
        assert.equal(segunda.imagemUrl, null);
        assert.equal((await api("GET", "/dicas")).corpo.total, 0);

        assert.equal((await importar("11")).corpo.total, 0);
        assert.equal((await listar()).corpo.dados[0].idDica, primeira.id);
      },
    );
  });

  it("se a API não aceitar o campo da legenda, lista sem ela", async () => {
    await comInstagram(
      (url) => {
        if (!url.pathname.endsWith("/me/media")) return undefined;
        return url.searchParams.get("fields")?.includes("caption")
          ? { status: 400, corpo: { error: { code: 100 } } }
          : { corpo: { data: [reel("11", { caption: undefined })] } };
      },
      async () => {
        await conectar();
        const r = await listar();
        assert.equal(r.status, 200, r.texto);
        assert.equal(r.corpo.dados[0].legenda, null);
        assert.equal(r.corpo.proxima, null);
      },
    );
  });

  it("Instagram fora do ar vira 502 com mensagem", async () => {
    await comInstagram(
      (url) => (url.pathname.endsWith("/me/media") ? { status: 500, corpo: {} } : undefined),
      async () => {
        await conectar();
        assert.equal((await listar()).status, 502);
      },
    );
  });

  it("renova o token só perto do vencimento", async () => {
    await comInstagram(
      (url) => (url.pathname === "/refresh_access_token" ? { corpo: { access_token: "token-novo", expires_in: 5_184_000 } } : undefined),
      async (chamadas) => {
        await conectar();
        assert.equal(await renovarSePreciso(new Date(Date.now() + 5 * DIA)), false);

        const depois = new Date(Date.now() + 40 * DIA);
        assert.equal(await renovarSePreciso(depois), true);
        const conexao = await prisma.conexaoInstagram.findFirstOrThrow();
        assert.equal(decifrar(conexao.tokenCifrado), "token-novo");
        assert.equal(conexao.expiraEm.getTime(), depois.getTime() + 60 * DIA);
        assert.equal(chamadas.filter((c) => c.pathname === "/refresh_access_token").length, 1);
      },
    );
  });
});
