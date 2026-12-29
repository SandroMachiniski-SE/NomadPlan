import "../ambiente";
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { StatusPonto, TipoConta } from "@prisma/client";
import prisma from "../../lib/prisma";
import {
  criarCliente,
  criarPonto,
  criarUsuario,
  formularioComArquivo,
  iniciarServidor,
  limparBanco,
  PNG_MINIMO,
  type ServidorDeTeste,
} from "../suporte";

describe("blog: dicas e roteiros prontos", () => {
  let servidor: ServidorDeTeste;
  let api: ReturnType<typeof criarCliente>;

  before(async () => {
    servidor = await iniciarServidor();
    api = criarCliente(servidor.base);
  });

  beforeEach(async () => {
    await limparBanco();
  });

  after(async () => {
    await servidor.fechar();
  });

  const moderador = () => criarUsuario({ nome: "Moderadora", tipoConta: TipoConta.MODERADOR });
  const DICA = { tipo: "DICA", titulo: "O que levar para a serra", resumo: "Roupas e documentos.", texto: "Leve agasalho." };

  async function publicar(token: string, dados: Record<string, unknown> = {}) {
    const r = await api("POST", "/publicacoes", { token, json: { ...DICA, publicada: true, ...dados } });
    assert.equal(r.status, 201, r.texto);
    return r.corpo as { id: number };
  }

  /** Um roteiro do autor com duas paradas em dias diferentes e um ponto despublicado. */
  async function roteiroDe(idUsuario: number) {
    const museu = await criarPonto({ nome: "Museu", cidade: "Joinville" });
    const parque = await criarPonto({ nome: "Parque", cidade: "Joinville" });
    const fechado = await criarPonto({ nome: "Fechado", status: StatusPonto.REJEITADO });
    const roteiro = await prisma.roteiro.create({
      data: {
        nome: "Joinville em 2 dias",
        cidade: "Joinville",
        idUsuario,
        notas: "senha do portão 1234",
        orcamentoCentavos: 50_000,
        itens: {
          create: [
            { idPonto: museu.id, dia: 1, ordem: 1, observacao: "Chegar cedo", custoCentavos: 3000 },
            { idPonto: fechado.id, dia: 1, ordem: 2 },
            { idPonto: parque.id, dia: 2, ordem: 1 },
            { titulo: "Camping do Zé", dia: 2, ordem: 2, pernoite: true, latitude: -26.3, longitude: -48.8 },
          ],
        },
      },
    });

    return { roteiro, museu, parque };
  }

  describe("quem pode escrever", () => {
    it("só moderador e administrador criam, editam e excluem", async () => {
      const { token } = await criarUsuario();
      const { token: tokenModerador } = await moderador();
      const { id } = await publicar(tokenModerador);

      assert.equal((await api("POST", "/publicacoes", { json: DICA })).status, 401);
      assert.equal((await api("POST", "/publicacoes", { token, json: DICA })).status, 403);
      assert.equal((await api("PATCH", `/publicacoes/${id}`, { token, json: { titulo: "Outro" } })).status, 403);
      assert.equal((await api("DELETE", `/publicacoes/${id}`, { token })).status, 403);
      assert.equal((await api("GET", "/publicacoes/moderacao", { token })).status, 403);
    });

    it("recusa dados incompletos", async () => {
      const { token } = await moderador();

      const semTitulo = await api("POST", "/publicacoes", { token, json: { ...DICA, titulo: " " } });
      const tipoErrado = await api("POST", "/publicacoes", { token, json: { ...DICA, tipo: "NOTICIA" } });

      assert.equal(semTitulo.status, 400);
      assert.equal(tipoErrado.status, 400);
    });
  });

  describe("o que o público vê", () => {
    it("só as publicadas, da mais nova para a mais antiga, sem precisar entrar", async () => {
      const { token } = await moderador();
      await publicar(token, { titulo: "Primeira" });
      await publicar(token, { titulo: "Rascunho", publicada: false });
      await publicar(token, { titulo: "Segunda" });

      const r = await api("GET", "/publicacoes");

      assert.equal(r.status, 200);
      assert.deepEqual(r.corpo.dados.map((p: { titulo: string }) => p.titulo), ["Segunda", "Primeira"]);
      assert.equal(r.corpo.dados[0].minutosDeLeitura, 1);
    });

    it("rascunho não abre pelo endereço, mas a moderação enxerga", async () => {
      const { token } = await moderador();
      const { id } = await publicar(token, { publicada: false });

      assert.equal((await api("GET", `/publicacoes/${id}`)).status, 404);
      const lista = await api("GET", "/publicacoes/moderacao", { token });
      assert.equal(lista.corpo.dados[0].publicada, false);
      assert.equal(lista.corpo.dados[0].texto, DICA.texto);

      await api("PATCH", `/publicacoes/${id}`, { token, json: { publicada: true } });
      assert.equal((await api("GET", `/publicacoes/${id}`)).status, 200);
    });

    it("o roteiro pronto mostra dias e paradas, sem notas, custos nem pontos fora do ar", async () => {
      const { usuario, token } = await moderador();
      const { roteiro } = await roteiroDe(usuario.id);
      const { id } = await publicar(token, { tipo: "ROTEIRO", idRoteiro: roteiro.id });

      const r = await api("GET", `/publicacoes/${id}`);

      assert.deepEqual(
        r.corpo.roteiro.paradas.map((p: { dia: number; titulo: string | null; ponto: { nome: string } | null }) => [p.dia, p.ponto?.nome ?? p.titulo]),
        [[1, "Museu"], [2, "Parque"], [2, "Camping do Zé"]],
      );
      assert.doesNotMatch(r.texto, /1234|custo|orcamento/);

      const lista = await api("GET", "/publicacoes");
      assert.equal(lista.corpo.dados[0].dias, 2);
      assert.equal(lista.corpo.dados[0].paradas, 3);
    });

    it("roteiro pronto exige um roteiro de quem publica", async () => {
      const { token } = await moderador();
      const { usuario: outra } = await criarUsuario();
      const { roteiro } = await roteiroDe(outra.id);

      const sem = await api("POST", "/publicacoes", { token, json: { ...DICA, tipo: "ROTEIRO", publicada: true } });
      const alheio = await api("POST", "/publicacoes", { token, json: { ...DICA, tipo: "ROTEIRO", idRoteiro: roteiro.id } });

      assert.equal(sem.status, 400);
      assert.equal(alheio.status, 404);
    });
  });

  describe("usar este roteiro", () => {
    it("cria uma cópia na conta de quem usa, sem notas, custos nem datas", async () => {
      const { usuario, token } = await moderador();
      const { roteiro, museu } = await roteiroDe(usuario.id);
      const { id } = await publicar(token, { tipo: "ROTEIRO", titulo: "3 dias em Joinville", idRoteiro: roteiro.id });
      const leitor = await criarUsuario();

      const r = await api("POST", `/publicacoes/${id}/usar`, { token: leitor.token });

      assert.equal(r.status, 201, r.texto);
      const copia = await prisma.roteiro.findUniqueOrThrow({
        where: { id: r.corpo.id },
        include: { itens: { orderBy: [{ dia: "asc" }, { ordem: "asc" }] } },
      });
      assert.equal(copia.idUsuario, leitor.usuario.id);
      assert.equal(copia.nome, "3 dias em Joinville");
      assert.equal(copia.notas, null);
      assert.equal(copia.orcamentoCentavos, null);
      assert.equal(copia.publico, false);
      assert.equal(copia.itens.length, 3);
      assert.equal(copia.itens[0].idPonto, museu.id);
      assert.equal(copia.itens[0].observacao, "Chegar cedo");
      assert.equal(copia.itens[0].custoCentavos, null);
      assert.equal(copia.itens[2].titulo, "Camping do Zé");
      assert.equal(copia.itens[2].pernoite, true);
      assert.equal(copia.itens[2].latitude, -26.3);
    });

    it("exige conta, e não vale para dica nem rascunho", async () => {
      const { usuario, token } = await moderador();
      const { roteiro } = await roteiroDe(usuario.id);
      const dica = await publicar(token);
      const rascunho = await publicar(token, { tipo: "ROTEIRO", idRoteiro: roteiro.id, publicada: false });
      const leitor = await criarUsuario();

      assert.equal((await api("POST", `/publicacoes/${dica.id}/usar`)).status, 401);
      assert.equal((await api("POST", `/publicacoes/${dica.id}/usar`, { token: leitor.token })).status, 400);
      assert.equal((await api("POST", `/publicacoes/${rascunho.id}/usar`, { token: leitor.token })).status, 404);
    });
  });

  describe("imagem de capa e exclusão", () => {
    it("envia a capa e apaga a publicação", async () => {
      const { token } = await moderador();
      const { id } = await publicar(token);

      const envio = await api("POST", `/publicacoes/${id}/imagem`, {
        token,
        form: formularioComArquivo("imagem", PNG_MINIMO, "capa.png", "image/png"),
      });

      assert.equal(envio.status, 200, envio.texto);
      assert.match(envio.corpo.imagemUrl, /^\/uploads\/publicacoes\/.+\.png$/);

      assert.equal((await api("DELETE", `/publicacoes/${id}`, { token })).status, 204);
      assert.equal((await api("GET", `/publicacoes/${id}`)).status, 404);
    });

    it("publicação que não existe responde 404", async () => {
      const { token } = await moderador();

      assert.equal((await api("GET", "/publicacoes/999")).status, 404);
      assert.equal((await api("GET", "/publicacoes/abc")).status, 404);
      assert.equal((await api("PATCH", "/publicacoes/999", { token, json: { titulo: "x" } })).status, 404);
      assert.equal((await api("DELETE", "/publicacoes/999", { token })).status, 404);
    });
  });
});
