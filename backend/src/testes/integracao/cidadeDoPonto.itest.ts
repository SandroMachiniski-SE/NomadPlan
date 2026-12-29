import "../ambiente";
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { TipoConta } from "@prisma/client";
import prisma from "../../lib/prisma";
import { ligarPontosACidade, ligarPontosSemCidade } from "../../lib/cidadeDoPonto";
import { importarPontosOsm } from "../../lib/importacaoOsm";
import {
  buscarMunicipiosPorNome,
  importarMunicipios,
  municipioMaisProximo,
  municipioPorCodigo,
  procurarMunicipio,
  type CidadeParaGravar,
} from "../../lib/municipios";
import { criarCliente, criarPonto, criarUsuario, iniciarServidor, limparBanco, type ServidorDeTeste } from "../suporte";

const BOM_JESUS_RS: CidadeParaGravar = { codigoIbge: 4302402, cidade: "Bom Jesus", uf: "RS", latitude: -28.6697, longitude: -50.4295 };
const BOM_JESUS_PI: CidadeParaGravar = { codigoIbge: 2201903, cidade: "Bom Jesus", uf: "PI", latitude: -9.0712, longitude: -44.3586 };
const CASTRO_PR: CidadeParaGravar = { codigoIbge: 4104907, cidade: "Castro", uf: "PR", latitude: -24.7891, longitude: -50.0108 };
const CASTRO_CL: CidadeParaGravar = {
  codigoIbge: 103_896_218, cidade: "Castro", uf: null, pais: "CL", regiao: "Los Lagos", latitude: -42.4721, longitude: -73.7732, fuso: "America/Santiago",
};

const cidadeDe = async (id: number) => (await prisma.pontoTuristico.findUniqueOrThrow({ where: { id } })).codigoMunicipio;

describe("ligação do ponto à cidade exata", () => {
  let servidor: ServidorDeTeste;
  let api: ReturnType<typeof criarCliente>;

  before(async () => {
    servidor = await iniciarServidor();
    api = criarCliente(servidor.base);
  });

  beforeEach(async () => {
    await limparBanco();
    await importarMunicipios([BOM_JESUS_RS, BOM_JESUS_PI, CASTRO_PR, CASTRO_CL]);
  });

  after(async () => {
    await servidor.fechar();
  });

  it("entre homônimas, escolhe a mais próxima das coordenadas, também em outro país", async () => {
    const rs = await criarPonto({ cidade: "bom jesus", latitude: -28.67, longitude: -50.43 });
    const pi = await criarPonto({ cidade: "Bom Jesus", latitude: -9.07, longitude: -44.36 });
    const chile = await criarPonto({ cidade: "Castro", latitude: -42.48, longitude: -73.76 });
    const parana = await criarPonto({ cidade: "Castro", latitude: -24.79, longitude: -50.01 });

    assert.equal(await ligarPontosSemCidade(), 4);
    assert.deepEqual(await Promise.all([rs, pi, chile, parana].map((p) => cidadeDe(p.id))), [4302402, 2201903, 103_896_218, 4104907]);
    assert.equal(await ligarPontosSemCidade(), 0);
  });

  it("sem certeza não liga: homônimas sem coordenadas, longe da sede ou cidade desconhecida", async () => {
    const semLocal = await criarPonto({ cidade: "Bom Jesus", latitude: null, longitude: null });
    const comUf = await criarPonto({ cidade: "Bom Jesus, PI", latitude: null, longitude: null });
    const longe = await criarPonto({ cidade: "Bom Jesus", latitude: 2.82, longitude: -60.67 });
    const desconhecida = await criarPonto({ cidade: "Atlântida" });

    await ligarPontosSemCidade();

    assert.deepEqual(await Promise.all([semLocal, comUf, longe, desconhecida].map((p) => cidadeDe(p.id))), [null, 2201903, null, null]);
  });

  it("não mexe na versão nem na data de atualização, e desfaz o vínculo que deixou de valer", async () => {
    const ponto = await criarPonto({ cidade: "Castro", latitude: -24.79, longitude: -50.01 });
    await ligarPontosACidade([ponto.id]);
    const ligado = await prisma.pontoTuristico.findUniqueOrThrow({ where: { id: ponto.id } });

    assert.equal(ligado.versao, ponto.versao);
    assert.deepEqual(ligado.dataAtualizacao, ponto.dataAtualizacao);

    await prisma.pontoTuristico.update({ where: { id: ponto.id }, data: { cidade: "Atlântida" } });
    await ligarPontosACidade([ponto.id]);

    assert.equal(await cidadeDe(ponto.id), null);
  });

  it("cadastrar e editar pela API mantém o vínculo certo", async () => {
    const { token } = await criarUsuario({ tipoConta: TipoConta.MORADOR });
    const criado = await api("POST", "/pontos", {
      token,
      json: { nome: "Cânion", categoria: "Natureza", cidade: "Bom Jesus", latitude: -28.67, longitude: -50.43 },
    });

    assert.equal(criado.status, 201);
    assert.equal(await cidadeDe(criado.corpo.id), 4302402);

    const editado = await api("PUT", `/pontos/${criado.corpo.id}`, { token, json: { latitude: -9.07, longitude: -44.36 } });

    assert.equal(editado.status, 200);
    assert.equal(await cidadeDe(criado.corpo.id), 2201903);
  });

  it("a importação do OpenStreetMap já liga os pontos novos", async () => {
    await importarPontosOsm([
      {
        idOsm: "node/1", nome: "Igreja", descricao: "Igreja.", categoria: "Cultura", cidade: "Castro", endereco: null,
        latitude: -24.79, longitude: -50.01, faixaPreco: null, acessibilidade: null, siteOficial: null,
        telefoneContato: null, horarioFuncionamento: null, imagemUrl: null, imagemCredito: null, imagemFonte: null,
      },
    ]);

    assert.equal((await prisma.pontoTuristico.findFirstOrThrow()).codigoMunicipio, 4104907);
  });

  it("as consultas das telas continuam só com cidades do Brasil", async () => {
    assert.deepEqual((await procurarMunicipio("Castro")).map((m) => m.uf), ["PR"]);
    assert.deepEqual((await buscarMunicipiosPorNome("cast")).map((m) => m.uf), ["PR"]);
    assert.notEqual((await municipioMaisProximo(-42.47, -73.77))?.codigoIbge, CASTRO_CL.codigoIbge);
    assert.equal(await municipioPorCodigo(CASTRO_CL.codigoIbge), null);
  });

  it("um município do Brasil precisa de UF", async () => {
    await assert.rejects(importarMunicipios([{ ...CASTRO_PR, codigoIbge: 1, uf: null }]), /municipio_uf_no_brasil_check/);
  });
});
