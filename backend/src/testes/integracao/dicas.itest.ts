import "../ambiente";
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { StatusPonto, TipoConta } from "@prisma/client";
import prisma from "../../lib/prisma";
import { criarCliente, criarPonto, criarUsuario, formularioComArquivo, iniciarServidor, limparBanco, PNG_MINIMO, type ServidorDeTeste } from "../suporte";

describe("dicas", () => {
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

  const DICA = { titulo: "Pôr do sol no mirante", linkInstagram: "https://instagram.com/reel/abc/?igsh=1" };

  async function criar(dados: Record<string, unknown> = {}, publicar = true) {
    const r = await api("POST", "/admin/dicas", { token: admin.token, json: { ...DICA, ...dados } });
    assert.equal(r.status, 201, r.texto);
    if (publicar) await mudar(r.corpo.id, "PUBLICADO");
    return r.corpo as { id: number };
  }

  const mudar = (id: number, status: string) => api("PATCH", `/admin/dicas/${id}/status`, { token: admin.token, json: { status } });
  const titulos = (r: { corpo: { dados: { titulo: string }[] } }) => r.corpo.dados.map((d) => d.titulo);

  describe("curadoria", () => {
    it("cria em rascunho, edita, publica, arquiva e exclui, com auditoria", async () => {
      const { id } = await criar({ perfilOrigem: "@viajante" }, false);
      assert.equal((await api("GET", `/dicas/${id}`)).status, 404);

      const editada = await api("PATCH", `/admin/dicas/${id}`, { token: admin.token, json: { anotacao: "Chegue às 17h." } });
      assert.equal(editada.corpo.anotacao, "Chegue às 17h.");
      assert.equal(editada.corpo.titulo, DICA.titulo);
      assert.equal(editada.corpo.perfilOrigem, "viajante");

      assert.equal((await mudar(id, "PUBLICADO")).status, 200);
      const publica = await api("GET", `/dicas/${id}`);
      assert.equal(publica.corpo.linkInstagram, "https://www.instagram.com/reel/abc/");
      assert.equal(publica.corpo.idAutor, undefined);

      await mudar(id, "ARQUIVADO");
      assert.equal((await api("GET", `/dicas/${id}`)).status, 404);
      assert.equal((await api("GET", "/dicas")).corpo.total, 0);
      assert.equal((await api("GET", "/admin/dicas?status=ARQUIVADO", { token: admin.token })).corpo.total, 1);
      assert.equal((await api("GET", "/admin/dicas?busca=por do sol", { token: admin.token })).corpo.total, 1);

      assert.equal((await api("DELETE", `/admin/dicas/${id}`, { token: admin.token })).status, 204);
      const acoes = await prisma.logAuditoria.findMany({ where: { entidade: "dica" }, orderBy: { id: "asc" } });
      assert.deepEqual(acoes.map((a) => a.acao), ["dica.criar", "dica.editar", "dica.publicar", "dica.arquivar", "dica.excluir"]);
    });

    it("só o administrador entra", async () => {
      const { token } = await criarUsuario({ tipoConta: TipoConta.MODERADOR });

      assert.equal((await api("GET", "/admin/dicas", { token })).status, 403);
      assert.equal((await api("POST", "/admin/dicas", { token, json: DICA })).status, 403);
      assert.equal((await api("POST", "/admin/dicas", { json: DICA })).status, 401);
    });

    it("recusa link que não é de post, dado faltando, vínculo inexistente e roteiro privado de outra pessoa", async () => {
      const { usuario } = await criarUsuario();
      const alheio = await prisma.roteiro.create({ data: { nome: "Privado", idUsuario: usuario.id } });
      const enviar = (json: object) => api("POST", "/admin/dicas", { token: admin.token, json: { ...DICA, ...json } });
      const link = await enviar({ linkInstagram: "https://golpe.com/reel/abc" });

      assert.equal(link.status, 400);
      assert.match(link.corpo.erro, /link de um Reel/);
      assert.equal((await enviar({ titulo: " " })).status, 400);
      assert.equal((await enviar({ idPonto: 999 })).status, 404);
      assert.equal((await enviar({ idRoteiro: alheio.id })).status, 404);
      assert.equal((await api("PATCH", "/admin/dicas/999", { token: admin.token, json: {} })).status, 404);
    });

    it("a capa vem só do envio de arquivo", async () => {
      const { id } = await criar({ imagemUrl: "https://golpe.com/x.png" });
      assert.equal((await api("GET", `/dicas/${id}`)).corpo.imagemUrl, null);

      const enviar = (alvo: number, conteudo: Buffer) =>
        api("POST", `/admin/dicas/${alvo}/imagem`, {
          token: admin.token,
          form: formularioComArquivo("imagem", conteudo, "capa.png", "image/png"),
        });

      assert.match((await enviar(id, PNG_MINIMO)).corpo.imagemUrl, /^\/uploads\/dicas\/.+\.png$/);
      assert.equal((await enviar(id, Buffer.from("<html>"))).status, 415);
      assert.equal((await enviar(999, PNG_MINIMO)).status, 404);
      assert.equal((await api("POST", `/admin/dicas/${id}/imagem`, { token: admin.token, form: new FormData() })).status, 400);
    });
  });

  describe("leitura", () => {
    it("filtra por texto sem acento, ponto, vínculo e destaque, e pagina", async () => {
      const ponto = await criarPonto({ nome: "Mirante" });
      await criar({ titulo: "Café da manhã", linkInstagram: "https://instagram.com/p/1" });
      await criar({ titulo: "Mirante", idPonto: ponto.id });
      await criar({ titulo: "Destaque", destaque: true });
      await criar({ titulo: "Rascunho" }, false);

      assert.deepEqual(titulos(await api("GET", "/dicas")), ["Destaque", "Mirante", "Café da manhã"]);
      assert.deepEqual(titulos(await api("GET", "/dicas?busca=cafe")), ["Café da manhã"]);
      assert.deepEqual(titulos(await api("GET", `/dicas?pontoId=${ponto.id}`)), ["Mirante"]);
      assert.deepEqual(titulos(await api("GET", "/dicas?comPonto=true")), ["Mirante"]);
      assert.deepEqual(titulos(await api("GET", "/dicas?destaque=true")), ["Destaque"]);

      const segunda = await api("GET", "/dicas?limite=2&pagina=2");
      assert.equal(segunda.corpo.total, 3);
      assert.deepEqual(titulos(segunda), ["Café da manhã"]);
      assert.equal((await api("GET", "/dicas?limite=0")).status, 400);
      assert.equal((await api("GET", "/dicas/abc")).status, 404);
    });

    it("não mostra ponto fora do ar nem roteiro que deixou de ser compartilhado", async () => {
      const ponto = await criarPonto({ status: StatusPonto.REJEITADO });
      const roteiro = await prisma.roteiro.create({ data: { nome: "Secreto", idUsuario: admin.usuario.id } });
      const { id } = await criar({ idPonto: ponto.id, idRoteiro: roteiro.id });

      const r = await api("GET", `/dicas/${id}`);
      assert.equal(r.corpo.ponto, null);
      assert.equal(r.corpo.roteiro, null);

      await prisma.roteiro.update({ where: { id: roteiro.id }, data: { publico: true, slugPublico: "abc" } });
      assert.deepEqual((await api("GET", `/dicas/${id}`)).corpo.roteiro, { nome: "Secreto", slug: "abc" });
    });

    it("apagar o ponto ou o roteiro mantém a dica, sem o vínculo", async () => {
      const ponto = await criarPonto();
      const roteiro = await prisma.roteiro.create({ data: { nome: "R", idUsuario: admin.usuario.id } });
      const { id } = await criar({ idPonto: ponto.id, idRoteiro: roteiro.id });

      await prisma.pontoTuristico.delete({ where: { id: ponto.id } });
      await prisma.roteiro.delete({ where: { id: roteiro.id } });

      const dica = await prisma.dica.findUniqueOrThrow({ where: { id } });
      assert.equal(dica.idPonto, null);
      assert.equal(dica.idRoteiro, null);
    });
  });

  describe("dicas de um roteiro", () => {
    it("agrupa por ponto, separa as do roteiro e só responde a quem participa", async () => {
      const dono = await criarUsuario();
      const outro = await criarUsuario();
      const museu = await criarPonto({ nome: "Museu" });
      const fora = await criarPonto({ nome: "Fora do roteiro" });
      const roteiro = await prisma.roteiro.create({
        data: { nome: "Viagem", idUsuario: dono.usuario.id, itens: { create: [{ idPonto: museu.id }, { titulo: "Livre" }] } },
      });
      await criar({ titulo: "A", idPonto: museu.id });
      await criar({ titulo: "B", idPonto: museu.id });
      await criar({ titulo: "Outra", idPonto: fora.id });
      await criar({ titulo: "Rascunho", idPonto: museu.id }, false);
      const doRoteiro = await criar({ titulo: "Do roteiro" });
      await prisma.dica.update({ where: { id: doRoteiro.id }, data: { idRoteiro: roteiro.id } });

      const caminho = `/dicas?roteiroId=${roteiro.id}`;
      const r = await api("GET", caminho, { token: dono.token });

      assert.equal(r.corpo.dados.length, 1);
      assert.equal(r.corpo.dados[0].idPonto, museu.id);
      assert.deepEqual(r.corpo.dados[0].dicas.map((d: { titulo: string }) => d.titulo), ["B", "A"]);
      assert.deepEqual(r.corpo.doRoteiro.map((d: { titulo: string }) => d.titulo), ["Do roteiro"]);
      assert.equal(await prisma.itemRoteiro.count(), 2);

      assert.equal((await api("GET", caminho)).status, 404);
      assert.equal((await api("GET", caminho, { token: outro.token })).status, 404);
      await prisma.roteiro.update({ where: { id: roteiro.id }, data: { publico: true } });
      assert.equal((await api("GET", caminho)).status, 200);
    });
  });
});
