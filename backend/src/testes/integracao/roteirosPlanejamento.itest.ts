import "../ambiente";
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../../lib/prisma";
import { criarCliente, criarPonto, criarUsuario, iniciarServidor, limparBanco, type ServidorDeTeste } from "../suporte";

describe("planejamento da viagem: notas, orçamento e checklist", () => {
  let servidor: ServidorDeTeste;
  let api: ReturnType<typeof criarCliente>;
  let dono: Awaited<ReturnType<typeof criarUsuario>>;
  let intruso: Awaited<ReturnType<typeof criarUsuario>>;

  before(async () => {
    servidor = await iniciarServidor();
    api = criarCliente(servidor.base);
  });

  beforeEach(async () => {
    await limparBanco();
    dono = await criarUsuario();
    intruso = await criarUsuario();
  });

  after(async () => {
    await servidor.fechar();
  });

  async function roteiroComParadas(n = 2) {
    const pontos = [];
    for (let i = 0; i < n; i++) pontos.push(await criarPonto({ nome: `Ponto ${i + 1}` }));

    const r = await api("POST", "/roteiros", {
      token: dono.token,
      json: { nome: "Viagem", pontos: pontos.map((p, i) => ({ idPonto: p.id, dia: i + 1 })) },
    });
    assert.equal(r.status, 201, JSON.stringify(r.corpo));

    const detalhe = await api("GET", `/roteiros/${r.corpo.id}`, { token: dono.token });
    return { id: r.corpo.id as number, itens: detalhe.corpo.itens as { id: number; dia: number; custoCentavos: number | null }[] };
  }

  const detalhe = async (id: number, token = dono.token) => (await api("GET", `/roteiros/${id}`, { token })).corpo;

  describe("custo por parada e orçamento", () => {
    it("grava e limpa observação e custo de uma parada, e o resumo soma por dia", async () => {
      const { id, itens } = await roteiroComParadas();

      const r1 = await api("PATCH", `/roteiros/${id}/itens/${itens[0].id}`, {
        token: dono.token,
        json: { custoCentavos: 4590, observacao: "Comprar ingresso antes" },
      });
      assert.equal(r1.status, 200);
      assert.equal(r1.corpo.custoCentavos, 4590);

      await api("PATCH", `/roteiros/${id}/itens/${itens[1].id}`, { token: dono.token, json: { custoCentavos: 10000 } });
      await api("PATCH", `/roteiros/${id}/anotacoes`, { token: dono.token, json: { orcamentoCentavos: 20000 } });

      const d = await detalhe(id);

      assert.equal(d.itens[0].observacao, "Comprar ingresso antes");
      assert.equal(d.orcamento.totalCentavos, 14590);
      assert.deepEqual(d.orcamento.porDia, { 1: 4590, 2: 10000 });
      assert.equal(d.orcamento.orcamentoCentavos, 20000);
      assert.equal(d.orcamento.restanteCentavos, 5410);
      assert.equal(d.orcamento.paradasSemCusto, 0);

      // null limpa o custo (volta a contar como "sem custo informado") e só ele muda.
      await api("PATCH", `/roteiros/${id}/itens/${itens[0].id}`, { token: dono.token, json: { custoCentavos: null } });
      const depois = await detalhe(id);

      assert.equal(depois.itens[0].custoCentavos, null);
      assert.equal(depois.itens[0].observacao, "Comprar ingresso antes", "a observação não enviada permanece");
      assert.equal(depois.orcamento.paradasSemCusto, 1);
    });

    it("indica quando os custos estouram o orçamento", async () => {
      const { id, itens } = await roteiroComParadas(1);

      await api("PATCH", `/roteiros/${id}/itens/${itens[0].id}`, { token: dono.token, json: { custoCentavos: 30000 } });
      await api("PATCH", `/roteiros/${id}/anotacoes`, { token: dono.token, json: { orcamentoCentavos: 25000 } });

      assert.equal((await detalhe(id)).orcamento.restanteCentavos, -5000);
    });

    it("aceita custo e dia já ao adicionar a parada e ao criar o roteiro", async () => {
      const [a, b] = [await criarPonto({ nome: "A" }), await criarPonto({ nome: "B" })];
      const criado = await api("POST", "/roteiros", {
        token: dono.token,
        json: { nome: "Com custos", pontos: [{ idPonto: a.id, custoCentavos: 1500 }] },
      });
      assert.equal(criado.status, 201);

      await api("POST", `/roteiros/${criado.corpo.id}/itens`, { token: dono.token, json: { idPonto: b.id, custoCentavos: 2500 } });

      assert.equal((await detalhe(criado.corpo.id)).orcamento.totalCentavos, 4000);
    });

    it("custo por pessoa: o orçamento multiplica pelo número de pessoas do roteiro", async () => {
      const { id, itens } = await roteiroComParadas();

      assert.equal((await detalhe(id)).numeroPessoas, 1, "um roteiro novo é de uma pessoa");

      const r = await api("PATCH", `/roteiros/${id}/itens/${itens[0].id}`, {
        token: dono.token,
        json: { custoCentavos: 5000, custoPorPessoa: true },
      });
      assert.equal(r.corpo.custoPorPessoa, true);
      await api("PATCH", `/roteiros/${id}/itens/${itens[1].id}`, { token: dono.token, json: { custoCentavos: 10000 } });
      assert.equal((await detalhe(id)).itens[1].custoPorPessoa, false, "sem marcar, o custo é o do local inteiro");

      const pessoas = await api("PATCH", `/roteiros/${id}/anotacoes`, { token: dono.token, json: { numeroPessoas: 4 } });
      assert.equal(pessoas.status, 200);
      assert.equal(pessoas.corpo.numeroPessoas, 4);

      const d = await detalhe(id);

      assert.equal(d.numeroPessoas, 4);
      assert.deepEqual(d.orcamento.porDia, { 1: 20_000, 2: 10_000 });
      assert.equal(d.orcamento.totalCentavos, 30_000);

      // Trocar de "por pessoa" para o total do local volta a somar só o valor digitado.
      await api("PATCH", `/roteiros/${id}/itens/${itens[0].id}`, { token: dono.token, json: { custoPorPessoa: false } });
      assert.equal((await detalhe(id)).orcamento.totalCentavos, 15_000);
    });

    it("valida o número de pessoas (1 a 100) e o custo por pessoa vai ao adicionar a parada", async () => {
      const { id } = await roteiroComParadas(1);
      const pessoas = (numeroPessoas: unknown) => api("PATCH", `/roteiros/${id}/anotacoes`, { token: dono.token, json: { numeroPessoas } });

      assert.equal((await pessoas(0)).status, 400);
      assert.equal((await pessoas(101)).status, 400);
      assert.equal((await pessoas(2.5)).status, 400);
      assert.equal((await pessoas(100)).status, 200);

      const extra = await criarPonto({ nome: "Extra" });
      const r = await api("POST", `/roteiros/${id}/itens`, {
        token: dono.token,
        json: { idPonto: extra.id, custoCentavos: 100, custoPorPessoa: true },
      });

      assert.equal(r.corpo.custoPorPessoa, true);
    });

    it("parada livre guarda a posição marcada no mapa; ponto cadastrado não aceita posição própria", async () => {
      const { id, itens } = await roteiroComParadas(1);

      const livre = await api("POST", `/roteiros/${id}/itens`, {
        token: dono.token,
        json: { titulo: "Pousada do Zé", pernoite: true, dia: 1, latitude: -26.3, longitude: -48.84 },
      });

      assert.equal(livre.status, 201, JSON.stringify(livre.corpo));
      assert.equal(livre.corpo.latitude, -26.3);
      assert.equal(livre.corpo.longitude, -48.84);

      const comPosicao = (await detalhe(id)).itens.find((i: { titulo: string | null }) => i.titulo === "Pousada do Zé");
      assert.equal(comPosicao.latitude, -26.3);

      // Mudar a posição e limpar.
      const nova = await api("PATCH", `/roteiros/${id}/itens/${livre.corpo.id}`, {
        token: dono.token,
        json: { latitude: -26.31, longitude: -48.85 },
      });
      assert.equal(nova.corpo.latitude, -26.31);
      const limpa = await api("PATCH", `/roteiros/${id}/itens/${livre.corpo.id}`, {
        token: dono.token,
        json: { latitude: null, longitude: null },
      });
      assert.equal(limpa.corpo.latitude, null);
      assert.equal(limpa.corpo.longitude, null);

      // Só uma das duas, fora do mapa ou em ponto cadastrado: recusado.
      const patch = (item: number, json: unknown) => api("PATCH", `/roteiros/${id}/itens/${item}`, { token: dono.token, json });
      assert.equal((await patch(livre.corpo.id, { latitude: -26.3 })).status, 400);
      assert.equal((await patch(livre.corpo.id, { latitude: 91, longitude: 0 })).status, 400);
      assert.equal((await patch(itens[0].id, { latitude: -26.3, longitude: -48.8 })).status, 400);
      assert.equal(
        (await api("POST", `/roteiros/${id}/itens`, { token: dono.token, json: { titulo: "X", latitude: -26.3 } })).status,
        400,
      );
    });

    it("a posição e o custo por pessoa entram no retrato do histórico e voltam ao restaurar", async () => {
      const { id } = await roteiroComParadas(1);
      const livre = await api("POST", `/roteiros/${id}/itens`, {
        token: dono.token,
        json: { titulo: "Hostel", pernoite: true, latitude: -26.3, longitude: -48.84, custoCentavos: 9000, custoPorPessoa: true },
      });

      await api("PUT", `/roteiros/${id}`, { token: dono.token, json: { nome: "Outro nome" } });
      await api("PATCH", `/roteiros/${id}/itens/${livre.corpo.id}`, {
        token: dono.token,
        json: { latitude: 10, longitude: 10, custoPorPessoa: false },
      });

      const versoes = (await api("GET", `/roteiros/${id}/versoes`, { token: dono.token })).corpo.dados as { id: number }[];
      await api("POST", `/roteiros/${id}/versoes/${versoes[0].id}/restaurar`, { token: dono.token });

      const hostel = (await detalhe(id)).itens.find((i: { titulo: string | null }) => i.titulo === "Hostel");

      assert.equal(hostel.latitude, -26.3);
      assert.equal(hostel.custoPorPessoa, true);
    });

    it("valida os valores: sem negativos, sem decimais, sem exagero e sem corpo vazio", async () => {
      const { id, itens } = await roteiroComParadas(1);
      const patch = (json: unknown) => api("PATCH", `/roteiros/${id}/itens/${itens[0].id}`, { token: dono.token, json });

      assert.equal((await patch({ custoCentavos: -1 })).status, 400);
      assert.equal((await patch({ custoCentavos: 10.5 })).status, 400);
      assert.equal((await patch({ custoCentavos: 100_000_001 })).status, 400);
      assert.equal((await patch({})).status, 400);
      assert.equal((await patch({ observacao: "x".repeat(501) })).status, 400);
    });

    it("só o dono mexe; paradas de outro roteiro e roteiros alheios dão 404", async () => {
      const { id, itens } = await roteiroComParadas();
      const outro = await roteiroComParadas(1);

      assert.equal((await api("PATCH", `/roteiros/${id}/itens/${itens[0].id}`, { token: intruso.token, json: { custoCentavos: 1 } })).status, 404);
      assert.equal((await api("PATCH", `/roteiros/${id}/itens/${outro.itens[0].id}`, { token: dono.token, json: { custoCentavos: 1 } })).status, 404);
      assert.equal((await api("PATCH", `/roteiros/${id}/itens/${itens[0].id}`, { json: { custoCentavos: 1 } })).status, 401);
    });

    it("os custos entram no retrato do histórico e voltam ao restaurar", async () => {
      const { id, itens } = await roteiroComParadas();
      await api("PATCH", `/roteiros/${id}/itens/${itens[0].id}`, { token: dono.token, json: { custoCentavos: 7000 } });

      // Uma alteração qualquer gera a versão com o custo de agora.
      await api("PUT", `/roteiros/${id}`, { token: dono.token, json: { nome: "Outro nome" } });
      await api("PATCH", `/roteiros/${id}/itens/${itens[0].id}`, { token: dono.token, json: { custoCentavos: 1 } });

      const versoes = (await api("GET", `/roteiros/${id}/versoes`, { token: dono.token })).corpo.dados as { id: number }[];
      await api("POST", `/roteiros/${id}/versoes/${versoes[0].id}/restaurar`, { token: dono.token });

      assert.equal((await detalhe(id)).itens[0].custoCentavos, 7000);
    });
  });

  describe("notas e orçamento do roteiro", () => {
    it("salva, edita e limpa as notas e o orçamento, sem poluir o histórico de versões", async () => {
      const { id } = await roteiroComParadas(1);

      const r = await api("PATCH", `/roteiros/${id}/anotacoes`, {
        token: dono.token,
        json: { notas: "Levar protetor solar.\nReservar o jantar.", notasAnteriores: null, orcamentoCentavos: 150000 },
      });

      assert.equal(r.status, 200);
      assert.equal((await detalhe(id)).notas, "Levar protetor solar.\nReservar o jantar.");

      await api("PATCH", `/roteiros/${id}/anotacoes`, {
        token: dono.token,
        json: { notas: "   ", notasAnteriores: "Levar protetor solar.\nReservar o jantar." },
      });
      assert.equal((await detalhe(id)).notas, null, "texto em branco limpa");

      await api("PATCH", `/roteiros/${id}/anotacoes`, { token: dono.token, json: { orcamentoCentavos: null } });
      assert.equal((await detalhe(id)).orcamento.restanteCentavos, null);

      assert.equal(await prisma.versaoRoteiro.count({ where: { idRoteiro: id } }), 0);
    });

    it("notas abertas em duas abas: a segunda gravação não apaga a primeira (409 com as notas atuais)", async () => {
      const { id } = await roteiroComParadas(1);
      const patch = (json: unknown) => api("PATCH", `/roteiros/${id}/anotacoes`, { token: dono.token, json });
      await patch({ notas: "Base", notasAnteriores: null });

      // As duas abas abriram com "Base"; cada uma manda o que tinha ao começar a editar.
      const aba1 = await patch({ notas: "Da aba 1", notasAnteriores: "Base" });
      const aba2 = await patch({ notas: "Da aba 2", notasAnteriores: "Base" });

      assert.equal(aba1.status, 200);
      assert.equal(aba2.status, 409);
      assert.equal(aba2.corpo.notasAtuais, "Da aba 1");
      assert.equal((await detalhe(id)).notas, "Da aba 1");

      // Partindo de notas vazias, o conflito também vale.
      const { id: vazio } = await roteiroComParadas(1);
      const v = (json: unknown) => api("PATCH", `/roteiros/${vazio}/anotacoes`, { token: dono.token, json });
      assert.equal((await v({ notas: "Primeira", notasAnteriores: null })).status, 200);
      assert.equal((await v({ notas: "Segunda", notasAnteriores: "" })).status, 409);
    });

    it("cliente antigo, sem notasAnteriores, não grava notas por cima (428); o orçamento sozinho segue valendo", async () => {
      const { id } = await roteiroComParadas(1);
      const patch = (json: unknown) => api("PATCH", `/roteiros/${id}/anotacoes`, { token: dono.token, json });

      await patch({ notas: "Original", notasAnteriores: null });

      const antigo = await patch({ notas: "Sobrescrita de uma página antiga" });

      assert.equal(antigo.status, 428);
      assert.match(String(antigo.corpo.erro), /Recarregue a página/);
      assert.equal((await detalhe(id)).notas, "Original", "nada foi gravado");

      assert.equal((await patch({ orcamentoCentavos: 5000 })).status, 200, "orçamento não depende das notas");
      assert.equal((await detalhe(id)).notas, "Original");
    });

    it("valida tamanho e acesso", async () => {
      const { id } = await roteiroComParadas(1);
      const patch = (json: unknown, token = dono.token) => api("PATCH", `/roteiros/${id}/anotacoes`, { token, json });

      assert.equal((await patch({ notas: "x".repeat(5001) })).status, 400);
      assert.equal((await patch({})).status, 400);
      assert.equal((await patch({ orcamentoCentavos: -5 })).status, 400);
      assert.equal((await patch({ notas: "oi" }, intruso.token)).status, 404);
    });

    it("notas, orçamento e custos não aparecem no roteiro público", async () => {
      const { id, itens } = await roteiroComParadas(1);
      await api("PATCH", `/roteiros/${id}/anotacoes`, { token: dono.token, json: { notas: "segredo", notasAnteriores: null, orcamentoCentavos: 999 } });
      await api("PATCH", `/roteiros/${id}/itens/${itens[0].id}`, { token: dono.token, json: { custoCentavos: 123 } });
      await api("POST", `/roteiros/${id}/checklist`, { token: dono.token, json: { texto: "privado" } });
      const { corpo } = await api("PATCH", `/roteiros/${id}/compartilhar`, { token: dono.token, json: { publico: true } });

      const publico = (await api("GET", `/roteiros/publico/${corpo.slugPublico}`)).texto;

      for (const proibido of ["segredo", "orcamento", "custoCentavos", "privado", "checklist", "notas"]) {
        assert.ok(!publico.includes(proibido), `não deveria expor "${proibido}"`);
      }
    });
  });

  describe("checklist", () => {
    it("adiciona, marca, edita e remove itens, mantendo a ordem de criação", async () => {
      const { id } = await roteiroComParadas(1);
      const adicionar = (texto: string) => api("POST", `/roteiros/${id}/checklist`, { token: dono.token, json: { texto } });

      const a = (await adicionar("Passaporte")).corpo;
      const b = (await adicionar("Carregador")).corpo;
      await adicionar("Reservar hotel");

      assert.equal(a.feito, false);
      assert.deepEqual((await detalhe(id)).checklist.map((i: { texto: string }) => i.texto), ["Passaporte", "Carregador", "Reservar hotel"]);

      const marcado = await api("PATCH", `/roteiros/${id}/checklist/${a.id}`, { token: dono.token, json: { feito: true } });
      assert.equal(marcado.corpo.feito, true);

      await api("PATCH", `/roteiros/${id}/checklist/${b.id}`, { token: dono.token, json: { texto: "Carregador e adaptador" } });
      assert.equal((await detalhe(id)).checklist[1].texto, "Carregador e adaptador");

      assert.equal((await api("DELETE", `/roteiros/${id}/checklist/${a.id}`, { token: dono.token })).status, 204);
      assert.equal((await detalhe(id)).checklist.length, 2);
      assert.equal((await api("DELETE", `/roteiros/${id}/checklist/${a.id}`, { token: dono.token })).status, 404);
    });

    it("valida o texto, limita a 100 itens e isola por dono", async () => {
      const { id } = await roteiroComParadas(1);
      const post = (json: unknown, token = dono.token) => api("POST", `/roteiros/${id}/checklist`, { token, json });

      assert.equal((await post({ texto: "   " })).status, 400);
      assert.equal((await post({ texto: "x".repeat(201) })).status, 400);
      assert.equal((await post({})).status, 400);
      assert.equal((await post({ texto: "oi" }, intruso.token)).status, 404);

      await prisma.itemChecklist.createMany({
        data: Array.from({ length: 100 }, (_, i) => ({ idRoteiro: id, texto: `item ${i}`, ordem: i })),
      });

      assert.equal((await post({ texto: "o 101º" })).status, 409);

      const existente = (await prisma.itemChecklist.findFirst({ where: { idRoteiro: id } }))!;
      const patch = (json: unknown, token = dono.token) => api("PATCH", `/roteiros/${id}/checklist/${existente.id}`, { token, json });

      assert.equal((await patch({})).status, 400);
      assert.equal((await patch({ feito: "sim" })).status, 400);
      assert.equal((await patch({ feito: true }, intruso.token)).status, 404);
      assert.equal((await api("DELETE", `/roteiros/${id}/checklist/${existente.id}`, { token: intruso.token })).status, 404);
    });

    it("a checklist some junto com o roteiro e vai no download de dados da conta", async () => {
      const { id } = await roteiroComParadas(1);
      await api("POST", `/roteiros/${id}/checklist`, { token: dono.token, json: { texto: "Guarda-chuva" } });
      await api("PATCH", `/roteiros/${id}/anotacoes`, { token: dono.token, json: { notas: "minha anotação", notasAnteriores: null } });

      const exportado = (await api("GET", "/auth/me/dados", { token: dono.token })).texto;

      assert.ok(exportado.includes("Guarda-chuva"));
      assert.ok(exportado.includes("minha anotação"));

      await api("DELETE", `/roteiros/${id}`, { token: dono.token });

      assert.equal(await prisma.itemChecklist.count({ where: { idRoteiro: id } }), 0);
    });
  });
});
