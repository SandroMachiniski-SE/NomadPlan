import "../ambiente";
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { StatusPublicacao, TipoConta } from "@prisma/client";
import prisma from "../../lib/prisma";
import { criarCliente, criarUsuario, formularioComArquivo, iniciarServidor, limparBanco, PNG_MINIMO, type ServidorDeTeste } from "../suporte";

describe("passeios de parceiros", () => {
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

  const PASSEIO = { titulo: "Serra em 3 dias", resumo: "Trilhas e pousada.", destino: "São Joaquim", organizadorTexto: "A Serra Viva organiza e cobra." };
  const INTERESSE = { nome: "Ana Souza", email: "ana@exemplo.com", consentimento: true };

  async function criarParceiro() {
    const r = await api("POST", "/admin/parceiros", {
      token: admin.token,
      json: { nome: "Serra Viva", contatoEmail: "contato@serra.com", contatoTelefone: "49 99999-0000", observacoes: "paga em dia" },
    });
    assert.equal(r.status, 201, r.texto);
    return r.corpo as { id: number };
  }

  async function criarPasseio(dados: Record<string, unknown> = {}, status = "PUBLICADO") {
    const idParceiro = dados.idParceiro ?? (await criarParceiro()).id;
    const r = await api("POST", "/admin/passeios", { token: admin.token, json: { ...PASSEIO, idParceiro, ...dados } });
    assert.equal(r.status, 201, r.texto);
    await api("PATCH", `/admin/passeios/${r.corpo.id}/status`, { token: admin.token, json: { status } });
    return r.corpo as { id: number; idParceiro: number };
  }

  it("a lista pública traz só publicados e esconde os dados do parceiro", async () => {
    const { id, idParceiro } = await criarPasseio({ etiquetas: ["trilha", "trilha", "frio"], precoDesdeCentavos: 120_000 });
    await criarPasseio({ titulo: "Rascunho", idParceiro }, "RASCUNHO");
    await criarPasseio({ titulo: "Arquivado", idParceiro }, "ARQUIVADO");

    const r = await api("GET", "/passeios");

    assert.equal(r.corpo.total, 1);
    assert.deepEqual(r.corpo.dados[0].parceiro, { id: idParceiro, nome: "Serra Viva" });
    assert.deepEqual(r.corpo.etiquetas, ["frio", "trilha"]);
    const detalhe = await api("GET", `/passeios/${id}`);
    assert.equal(detalhe.corpo.precoDesdeCentavos, 120_000);
    for (const texto of [r.texto, detalhe.texto]) assert.doesNotMatch(texto, /contato@serra|99999|paga em dia|observacoes/);
  });

  it("filtra por destino sem acento, etiqueta, parceiro e destaque", async () => {
    const { idParceiro } = await criarPasseio({ etiquetas: ["trilha"] });
    await criarPasseio({ titulo: "Praia", destino: "Bombinhas", destaque: true, idParceiro });
    const total = async (filtro: string) => (await api("GET", `/passeios?${filtro}`)).corpo.total;

    assert.equal(await total("destino=sao joa"), 1);
    assert.equal(await total("etiqueta=trilha"), 1);
    assert.equal(await total("destaque=true"), 1);
    assert.equal(await total(`parceiroId=${idParceiro}`), 2);
    assert.equal(await total(`parceiroId=${idParceiro + 1}`), 0);
  });

  it("desativar o parceiro tira os passeios dele do ar", async () => {
    const { id, idParceiro } = await criarPasseio();

    await api("PATCH", `/admin/parceiros/${idParceiro}`, { token: admin.token, json: { ativo: false } });

    assert.equal((await api("GET", "/passeios")).corpo.total, 0);
    assert.equal((await api("GET", `/passeios/${id}`)).status, 404);
    assert.equal((await api("POST", `/passeios/${id}/interesses`, { json: INTERESSE })).status, 404);
  });

  it("o administrador edita, envia a capa e lista tudo; os outros, não", async () => {
    const { id } = await criarPasseio({}, "RASCUNHO");
    const { token } = await criarUsuario({ tipoConta: TipoConta.NEGOCIO });

    const editado = await api("PATCH", `/admin/passeios/${id}`, { token: admin.token, json: { naoIncluso: "Almoço" } });
    assert.equal(editado.corpo.naoIncluso, "Almoço");
    const capa = await api("POST", `/admin/passeios/${id}/imagem`, {
      token: admin.token,
      form: formularioComArquivo("imagem", PNG_MINIMO, "capa.png", "image/png"),
    });
    assert.match(capa.corpo.imagemUrl, /^\/uploads\/passeios\//);
    assert.equal((await api("GET", "/admin/passeios?status=RASCUNHO", { token: admin.token })).corpo.total, 1);
    assert.equal((await api("GET", "/admin/parceiros", { token: admin.token })).corpo.dados[0].passeios, 1);

    for (const rota of ["passeios", "parceiros", "interesses", "interesses.csv"]) {
      assert.equal((await api("GET", `/admin/${rota}`, { token })).status, 403, rota);
    }
    const acoes = await prisma.logAuditoria.findMany({ orderBy: { id: "asc" } });
    assert.deepEqual(acoes.map((a) => a.acao), ["parceiro.criar", "passeio.criar", "passeio.voltar_a_rascunho", "passeio.editar", "passeio.editar"]);
  });

  it("recusa parceiro inexistente, preço quebrado e endereço que não é da web", async () => {
    const { idParceiro } = await criarPasseio();
    const criar = (json: object) => api("POST", "/admin/passeios", { token: admin.token, json: { ...PASSEIO, idParceiro, ...json } });

    assert.equal((await criar({ idParceiro: 999 })).status, 404);
    assert.equal((await criar({ precoDesdeCentavos: 10.5 })).status, 400);
    assert.equal((await criar({ organizadorTexto: "" })).status, 400);
    assert.equal((await criar({ imagemFonte: "javascript:alert(1)" })).status, 400);
    assert.equal((await api("POST", "/admin/parceiros", { token: admin.token, json: { nome: "X", contatoEmail: "não" } })).status, 400);
    assert.equal((await api("PATCH", "/admin/parceiros/999", { token: admin.token, json: { nome: "X" } })).status, 404);
  });

  describe("interesse", () => {
    it("sem consentimento não grava nada", async () => {
      const { id } = await criarPasseio();

      for (const consentimento of [undefined, false, "true"]) {
        assert.equal((await api("POST", `/passeios/${id}/interesses`, { json: { ...INTERESSE, consentimento } })).status, 400);
      }
      assert.equal(await prisma.interessePasseio.count(), 0);
    });

    it("com consentimento grava a data do servidor e a versão, e não aparece em rota pública", async () => {
      const { id } = await criarPasseio();
      const antes = Date.now();
      const r = await api("POST", `/passeios/${id}/interesses`, {
        json: { ...INTERESSE, telefone: "(47) 99999-1234", quantidadePessoas: 2, consentimentoEm: "2001-01-01", consentimentoVersao: "falsa" },
      });

      assert.equal(r.status, 201, r.texto);
      assert.doesNotMatch(r.texto, /ana@exemplo/);
      const gravado = await prisma.interessePasseio.findFirstOrThrow();
      assert.ok(gravado.consentimentoEm.getTime() >= antes);
      assert.equal(gravado.consentimentoVersao, "interesse-passeio-v1");
      for (const rota of ["/passeios", `/passeios/${id}`]) assert.doesNotMatch((await api("GET", rota)).texto, /ana@exemplo|Ana Souza/);
      assert.equal((await api("GET", `/passeios/${id}/interesses`)).status, 404);
    });

    it("recusa e-mail e telefone inválidos e passeio fora do ar", async () => {
      const { id } = await criarPasseio();
      const enviar = (json: object) => api("POST", `/passeios/${id}/interesses`, { json: { ...INTERESSE, ...json } });

      assert.equal((await enviar({ email: "ana" })).status, 400);
      assert.equal((await enviar({ telefone: "123" })).status, 400);
      assert.equal((await enviar({ mensagem: "a".repeat(1001) })).status, 400);
      await prisma.passeio.update({ where: { id }, data: { status: StatusPublicacao.ARQUIVADO } });
      assert.equal((await enviar({})).status, 404);
    });
  });
});
