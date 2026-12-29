import "../ambiente";
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { TipoConta } from "@prisma/client";
import prisma from "../../lib/prisma";
import { criarCliente, criarUsuario, iniciarServidor, limparBanco, type ServidorDeTeste } from "../suporte";

describe("configurações do site", () => {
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

  const salvar = (instagramUrl: string, token = admin.token) => api("PATCH", "/admin/configuracoes", { token, json: { instagramUrl } });

  it("sem nada configurado devolve nulo, e não 404", async () => {
    const r = await api("GET", "/configuracoes");

    assert.equal(r.status, 200);
    assert.deepEqual(r.corpo, { instagramUrl: null, instagramUsuario: null });
  });

  it("grava o perfil normalizado, mostra para todos e limpa com texto vazio", async () => {
    const esperado = { instagramUrl: "https://www.instagram.com/nomadplan", instagramUsuario: "nomadplan" };

    assert.deepEqual((await salvar("@nomadplan")).corpo, esperado);
    assert.deepEqual((await api("GET", "/configuracoes")).corpo, esperado);
    assert.deepEqual((await api("GET", "/admin/configuracoes", { token: admin.token })).corpo, esperado);

    assert.equal((await salvar("")).status, 200);
    assert.equal((await api("GET", "/configuracoes")).corpo.instagramUrl, null);
    assert.equal(await prisma.logAuditoria.count({ where: { acao: "configuracao.editar" } }), 2);
  });

  it("recusa link de post e quem não é administrador", async () => {
    const { token } = await criarUsuario();
    const { token: moderador } = await criarUsuario({ tipoConta: TipoConta.MODERADOR });
    const post = await salvar("https://www.instagram.com/reel/abc/");

    assert.equal(post.status, 400);
    assert.match(post.corpo.erro, /perfil/);
    assert.equal((await salvar("@nomadplan", token)).status, 403);
    assert.equal((await salvar("@nomadplan", moderador)).status, 403);
    assert.equal((await api("PATCH", "/admin/configuracoes", { json: { instagramUrl: "" } })).status, 401);
  });
});
