import "../ambiente";
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { StatusInteresse, TipoConta } from "@prisma/client";
import prisma from "../../lib/prisma";
import { criarCliente, criarUsuario, iniciarServidor, limparBanco, type ServidorDeTeste } from "../suporte";

describe("interesses no painel do administrador", () => {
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

  async function semear() {
    const parceiro = await prisma.parceiro.create({ data: { nome: "Serra Viva" } });
    const passeio = await prisma.passeio.create({
      data: { idParceiro: parceiro.id, titulo: "Serra", resumo: "r", destino: "Urubici", organizadorTexto: "o" },
    });
    const base = { idPasseio: passeio.id, consentimentoEm: new Date(), consentimentoVersao: "interesse-passeio-v1" };
    const ana = await prisma.interessePasseio.create({ data: { ...base, nome: "Ana", email: "ana@exemplo.com", mensagem: "=1+1, oi" } });
    await prisma.interessePasseio.create({ data: { ...base, nome: "Bia", email: "bia@exemplo.com", status: StatusInteresse.CONCLUIDO } });
    return { ana, passeio };
  }

  const mudar = (id: number, status: string) => api("PATCH", `/admin/interesses/${id}/status`, { token: admin.token, json: { status } });

  it("lista com o passeio e o parceiro e filtra por situação e passeio", async () => {
    const { passeio } = await semear();
    const listar = (filtro = "") => api("GET", `/admin/interesses${filtro}`, { token: admin.token });

    const todos = await listar();
    assert.equal(todos.corpo.total, 2);
    assert.equal(todos.corpo.dados[0].passeio.titulo, "Serra");
    assert.equal(todos.corpo.dados[0].passeio.parceiro.nome, "Serra Viva");
    assert.equal((await listar("?status=NOVO")).corpo.dados[0].nome, "Ana");
    assert.equal((await listar(`?passeioId=${passeio.id + 1}`)).corpo.total, 0);
    assert.equal((await listar("?status=OUTRO")).status, 400);
  });

  it("marcar como enviado guarda quando foi; concluir não apaga essa data", async () => {
    const { ana } = await semear();

    const enviado = await mudar(ana.id, "ENVIADO_AO_PARCEIRO");
    assert.ok(enviado.corpo.enviadoAoParceiroEm);
    assert.equal((await mudar(ana.id, "ENVIADO_AO_PARCEIRO")).status, 400);
    assert.equal((await mudar(ana.id, "CONCLUIDO")).corpo.enviadoAoParceiroEm, enviado.corpo.enviadoAoParceiroEm);
    assert.equal((await mudar(999, "CONCLUIDO")).status, 404);
  });

  it("exporta o CSV com o cabeçalho esperado, sem fórmulas, e registra sem dados pessoais", async () => {
    await semear();
    const r = await api("GET", "/admin/interesses.csv?status=NOVO", { token: admin.token });
    const [cabecalho, ...linhas] = r.texto.split("\n");

    assert.match(r.headers.get("content-type") ?? "", /text\/csv/);
    assert.equal(
      cabecalho,
      "id,recebidoEm,status,enviadoAoParceiroEm,passeio,parceiro,nome,email,telefone,periodoPretendido,quantidadePessoas,mensagem,consentimentoEm,consentimentoVersao",
    );
    assert.equal(linhas.length, 1);
    assert.match(linhas[0], /Serra,Serra Viva,Ana,ana@exemplo\.com/);
    assert.match(linhas[0], /"'=1\+1, oi"/);
    const log = await prisma.logAuditoria.findFirstOrThrow({ where: { acao: "exportar" } });
    assert.deepEqual(log.detalhes, { total: 1 });
  });

  it("exclui o registro quando a pessoa pede", async () => {
    const { ana } = await semear();

    assert.equal((await api("DELETE", `/admin/interesses/${ana.id}`, { token: admin.token })).status, 204);
    assert.equal((await api("DELETE", `/admin/interesses/${ana.id}`, { token: admin.token })).status, 404);
    assert.equal(await prisma.interessePasseio.count(), 1);
  });

  it("nem moderador, gestor ou negócio acessam", async () => {
    const { ana } = await semear();

    for (const tipoConta of [TipoConta.VISITANTE, TipoConta.NEGOCIO, TipoConta.GESTOR, TipoConta.MODERADOR]) {
      const { token } = await criarUsuario({ tipoConta });
      assert.equal((await api("GET", "/admin/interesses", { token })).status, 403);
      assert.equal((await api("GET", "/admin/interesses.csv", { token })).status, 403);
      assert.equal((await api("DELETE", `/admin/interesses/${ana.id}`, { token })).status, 403);
    }
  });
});
