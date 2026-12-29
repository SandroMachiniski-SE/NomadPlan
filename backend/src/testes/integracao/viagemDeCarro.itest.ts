import "../ambiente";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../../lib/prisma";
import { StatusPonto } from "@prisma/client";
import type { Municipio } from "../../lib/municipios";
import { planejarViagemDeCarro, resolverEntradaDaViagem } from "../../lib/viagemDeCarro";
import { criarCliente, criarMunicipio, criarPonto, criarUsuario, iniciarServidor, limparBanco, type ServidorDeTeste } from "../suporte";
import { BRASILIA, estradaReta, instalarViagemFalsa, JOINVILLE, noKm, prepararBrasilia, type ViagemFalsa } from "../viagemFalsa";

// Segunda-feira 9h (local) fixa.
const INICIO = new Date(2026, 9, 26, 9, 0, 0).toISOString();

const semCodigo = (preparos: { codigoIbge: number }[]) => preparos.map(({ codigoIbge: _codigo, ...resto }) => resto);

describe("viagem de carro no gerador de roteiro", () => {
  let servidor: ServidorDeTeste;
  let api: ReturnType<typeof criarCliente>;
  let viagem: ViagemFalsa;

  before(async () => {
    servidor = await iniciarServidor();
    api = criarCliente(servidor.base);
  });

  beforeEach(async () => {
    await limparBanco();
    viagem = instalarViagemFalsa();
  });

  afterEach(() => {
    viagem.desinstalar();
  });

  after(async () => {
    await servidor.fechar();
  });

  async function comCasa(municipio: Municipio | null) {
    const pessoa = await criarUsuario();

    if (municipio) {
      await prisma.usuario.update({ where: { id: pessoa.usuario.id }, data: { codigoMunicipioBase: municipio.codigoIbge } });
    }

    return pessoa;
  }

  const gerar = (token: string, json: Record<string, unknown>) =>
    api("POST", "/roteiros/gerar", { token, json: { horasDisponiveis: 6, dataHoraInicio: INICIO, ...json } });

  it("Joinville → Brasília 7 dias no total, alvo 500: 2 noites, dia 3 de estrada e 4 dias em Brasília, do 4 ao 7", async () => {
    await prepararBrasilia(viagem);
    const { token } = await comCasa(JOINVILLE);

    // Os 7 dias pedidos são o total da viagem: 3 de estrada (2 noites e a chegada) e 4 na cidade.
    const r = await gerar(token, { etapas: [{ cidade: "Brasília, DF", dias: 7 }], viagemDeCarro: {} });

    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    const [ida] = r.corpo.viagemDeCarro.pernas;
    assert.deepEqual(
      ida.trechos.map((t: { dia: number; noite: number | null; ocupaODia: boolean }) => [t.dia, t.noite, t.ocupaODia]),
      [
        [1, 1, true],
        [2, 2, true],
        [3, null, true],
      ],
    );
    assert.deepEqual(
      ida.trechos.map((t: { pernoite: { cidade: string } | null }) => t.pernoite?.cidade ?? null),
      ["Cidade A", "Cidade B", null],
    );
    assert.equal(ida.trechos[0].pernoite.totalHospedagens, 6);
    assert.ok(ida.trechos[0].alternativas.length >= 1 && ida.trechos[0].alternativas.length <= 3);
    assert.equal(ida.trechos[0].de, "Joinville/SC");
    assert.equal(ida.trechos[2].para, "Brasília/DF");
    assert.ok(ida.trechos[0].tracado.length >= 2);
    assert.deepEqual(
      r.corpo.dias.map((d: { dia: number }) => d.dia),
      [4, 5, 6, 7],
    );
    assert.equal(Math.max(...r.corpo.dias.map((d: { dia: number }) => d.dia)), 7, "o último dia é o total pedido");
    assert.ok(r.corpo.pontos.every((p: { dia: number }) => p.dia >= 4));
    assert.equal(r.corpo.viagemDeCarro.origem.codigoIbge, 4209102);
    // As etapas voltam resolvidas nos municípios, para o salvamento mandar os códigos.
    // O salvamento manda de volta os mesmos dias pedidos (o total) e refaz a mesma conta.
    assert.deepEqual(r.corpo.viagemDeCarro.etapas, [{ codigoIbge: 5300108, cidade: "Brasília", uf: "DF", dias: 7 }]);
    // As horas de passeio usadas no plano, para o salvamento mandar as mesmas.
    assert.equal(r.corpo.viagemDeCarro.horasDisponiveis, 6);
  });

  it("o total pedido vai até 90 dias, com ou sem viagem de carro, e passar disso dá 400", async () => {
    await criarMunicipio(JOINVILLE);
    await criarPonto({ nome: "Museu de Joinville", cidade: "Joinville" });
    const { token } = await comCasa(JOINVILLE);

    const noventa = await gerar(token, { etapas: [{ cidade: "Joinville", dias: 90 }], viagemDeCarro: {} });
    assert.equal(noventa.status, 200, JSON.stringify(noventa.corpo));
    assert.equal(noventa.corpo.dias.length, 90);

    const semCarro = await gerar(token, { etapas: [{ cidade: "Joinville", dias: 90 }] });
    assert.equal(semCarro.status, 200, JSON.stringify(semCarro.corpo));

    const passou = await gerar(token, { etapas: [{ cidade: "Joinville", dias: 91 }], viagemDeCarro: {} });
    assert.equal(passou.status, 400);

    const duasCidades = await gerar(token, {
      etapas: [
        { cidade: "Joinville", dias: 50 },
        { cidade: "Joinville", dias: 41 },
      ],
    });
    assert.equal(duasCidades.status, 400);
    assert.match(JSON.stringify(duasCidades.corpo), /no máximo 90 dias/);
  });

  it("sem casa e sem origem dá 400 'Informe de onde você sai.'", async () => {
    await prepararBrasilia(viagem);
    const { token } = await comCasa(null);

    const r = await gerar(token, { etapas: [{ cidade: "Brasília, DF", dias: 5 }], viagemDeCarro: {} });

    assert.equal(r.status, 400);
    assert.equal(r.corpo.erro, "Informe de onde você sai.");

    const comOrigem = await gerar(token, { etapas: [{ cidade: "Brasília, DF", dias: 5 }], viagemDeCarro: { origem: 4209102 } });
    assert.equal(comOrigem.status, 200);
  });

  it("casa igual à 1ª cidade: nenhum dia de estrada e nenhuma chamada ao OSRM", async () => {
    await criarMunicipio(JOINVILLE);
    await criarPonto({ nome: "Museu de Joinville", cidade: "Joinville" });
    await criarPonto({ nome: "Parque de Joinville", cidade: "Joinville", latitude: -26.31 });
    const { token } = await comCasa(JOINVILLE);

    const r = await gerar(token, { etapas: [{ cidade: "Joinville", dias: 2 }], viagemDeCarro: {} });

    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.deepEqual(r.corpo.viagemDeCarro.pernas, []);
    assert.equal(viagem.chamadas("osrm").length, 0);
    assert.deepEqual(
      r.corpo.dias.map((d: { dia: number }) => d.dia),
      [1, 2],
    );
  });

  it("etapa ambígua sem UF dá 400 'Informe a UF de Bom Jesus.'", async () => {
    await criarMunicipio(JOINVILLE);
    await criarMunicipio({ codigoIbge: 4302402, cidade: "Bom Jesus", uf: "RS", latitude: -28.67, longitude: -50.43 });
    await criarMunicipio({ codigoIbge: 2201903, cidade: "Bom Jesus", uf: "PI", latitude: -9.07, longitude: -44.36 });
    const { token } = await comCasa(JOINVILLE);

    const r = await gerar(token, { etapas: [{ cidade: "Bom Jesus", dias: 1 }], viagemDeCarro: {} });

    assert.equal(r.status, 400);
    assert.equal(r.corpo.erro, "Informe a UF de Bom Jesus.");
  });

  it("etapa sem município dá 400 'Não encontrei o município Cidade Inexistente.'", async () => {
    await criarMunicipio(JOINVILLE);
    const { token } = await comCasa(JOINVILLE);

    const r = await gerar(token, { etapas: [{ cidade: "Cidade Inexistente", dias: 1 }], viagemDeCarro: {} });

    assert.equal(r.status, 400);
    assert.equal(r.corpo.erro, "Não encontrei o município Cidade Inexistente.");
  });

  it("perto do destino o padrão é dormir antes; a escolha da noite 1 troca a cidade e esticar=true tira uma noite", async () => {
    await criarMunicipio(JOINVILLE);
    const destino = await criarMunicipio(noKm(1000020, "Destino", 1120, 0));
    await criarPonto({ nome: "Atração do Destino", cidade: "Destino", latitude: destino.latitude, longitude: destino.longitude });
    const c500 = await criarMunicipio(noKm(1000021, "Km 500", 500));
    const c470 = await criarMunicipio(noKm(1000022, "Km 470", 470));
    const c1000 = await criarMunicipio(noKm(1000023, "Km 1000", 1000));
    viagem.estado.ofertas.push(
      { municipio: c500, hoteis: 8, atracoes: 2 },
      { municipio: c470, hoteis: 3, atracoes: 0 },
      { municipio: c1000, hoteis: 4, atracoes: 1 },
    );
    viagem.naEstrada(destino, () => ({ corpo: estradaReta(1120) }));
    const { token } = await comCasa(JOINVILLE);
    // Total pedido: a estrada (2 a 3 dias) e ao menos 1 dia na cidade.
    const etapas = [{ cidade: "Destino/GO", dias: 4 }];

    const padrao = (await gerar(token, { etapas, viagemDeCarro: {} })).corpo.viagemDeCarro.pernas[0];
    assert.deepEqual(
      padrao.trechos.map((t: { pernoite: { cidade: string } | null }) => t.pernoite?.cidade ?? null),
      ["Km 500", "Km 1000", null],
    );
    assert.equal(padrao.decisao.esticar, false);
    assert.ok(Math.abs(padrao.decisao.metrosEsticando - 620_000) < 2000, `${padrao.decisao.metrosEsticando}`);

    const trocada = (
      await gerar(token, {
        etapas,
        viagemDeCarro: { escolhas: [{ perna: 0, noite: 1, codigoIbge: c470.codigoIbge }], decisoes: [{ perna: 0, esticar: true }] },
      })
    ).corpo.viagemDeCarro.pernas[0];
    assert.deepEqual(
      trocada.trechos.map((t: { pernoite: { cidade: string } | null }) => t.pernoite?.cidade ?? null),
      ["Km 470", null],
    );
    assert.equal(trocada.decisao.esticar, true);
  });

  it("sem a contagem de hotéis, a cidade maior vira o pernoite e a resposta traz a população", async () => {
    await criarMunicipio(JOINVILLE);
    const destino = await criarMunicipio(noKm(1000030, "Destino", 1000, 0));
    await criarPonto({ nome: "Atração do Destino", cidade: "Destino", latitude: destino.latitude, longitude: destino.longitude });
    await criarMunicipio({ ...noKm(1000031, "Pequena", 501), populacao: 4_000 });
    await criarMunicipio({ ...noKm(1000032, "Grande", 496), populacao: 120_000 });
    viagem.naEstrada(destino, () => ({ corpo: estradaReta(1000) }));
    viagem.estado.overpassFora = true;
    const { token } = await comCasa(JOINVILLE);

    const r = await gerar(token, { etapas: [{ cidade: "Destino/GO", dias: 4 }], viagemDeCarro: {} });

    const noite = r.corpo.viagemDeCarro.pernas[0].trechos[0].pernoite;
    assert.equal(noite.cidade, "Grande");
    assert.equal(noite.populacao, 120_000);
    assert.equal(noite.totalHospedagens, null);
  });

  it("kmPorDia, horasPorDia, consumo e preço fora da faixa dão 400", async () => {
    await criarMunicipio(JOINVILLE);
    const { token } = await comCasa(JOINVILLE);
    const etapas = [{ cidade: "Joinville", dias: 1 }];

    for (const viagemDeCarro of [
      { kmPorDia: 1001 },
      { kmPorDia: 149 },
      { horasPorDia: 1 },
      { horasPorDia: 15 },
      { consumoKmPorLitro: 2 },
      { consumoKmPorLitro: 41 },
      { precoLitroCentavos: 99 },
      { precoLitroCentavos: 2001 },
    ]) {
      assert.equal((await gerar(token, { etapas, viagemDeCarro })).status, 400, JSON.stringify(viagemDeCarro));
    }
  });

  it("viagem curta sem nenhuma noite traz o aviso 'Nenhuma perna passa de um dia de estrada.'", async () => {
    await criarMunicipio(JOINVILLE);
    const perto = await criarMunicipio(noKm(1000030, "Cidade Perto", 180, 0));
    await criarPonto({ nome: "Praia Perto", cidade: "Cidade Perto", latitude: perto.latitude, longitude: perto.longitude });
    viagem.naEstrada(perto, () => ({ corpo: estradaReta(180) }));
    const { token } = await comCasa(JOINVILLE);

    const r = await gerar(token, { etapas: [{ cidade: "Cidade Perto/GO", dias: 1 }], viagemDeCarro: {} });

    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    const [ida] = r.corpo.viagemDeCarro.pernas;
    assert.deepEqual(
      ida.trechos.map((t: { dia: number; ocupaODia: boolean }) => [t.dia, t.ocupaODia]),
      [[1, false]],
    );
    assert.ok(r.corpo.viagemDeCarro.avisos.includes("Nenhuma perna passa de um dia de estrada."));
    assert.equal(r.corpo.dias[0].viagem.de, "Joinville/SC");
    assert.equal(r.corpo.dias[0].viagem.minutos, Math.round(ida.segundos / 60));
  });

  it("pedir menos dias do que a estrada e um dia na cidade precisam dá 400 com a explicação", async () => {
    await criarMunicipio(JOINVILLE);
    const longe = await criarMunicipio(noKm(1000040, "Muito Longe", 3000, 0));
    viagem.naEstrada(longe, () => ({ corpo: estradaReta(3000) }));
    const { token } = await comCasa(JOINVILLE);

    // 19 noites de estrada (de 150 em 150 km) + a chegada = 20 dias só para chegar e 1 na cidade: pedir 3 não cabe.
    const r = await gerar(token, { etapas: [{ cidade: "Muito Longe/GO", dias: 3 }], viagemDeCarro: { kmPorDia: 150 } });

    assert.equal(r.status, 400);
    assert.equal(
      r.corpo.erro,
      "Com 150 km por dia a viagem precisa de pelo menos 20 dias (a estrada e um dia em cada cidade), e você pediu 3; aumente os dias ou os km por dia.",
    );
  });

  it("sem estrada dá 422 com as duas cidades", async () => {
    await criarMunicipio(JOINVILLE);
    const noronha = await criarMunicipio({ codigoIbge: 2605459, cidade: "Fernando de Noronha", uf: "PE", latitude: -3.84, longitude: -32.41 });
    viagem.naEstrada(noronha, () => ({ status: 400, corpo: { code: "NoRoute" } }));
    const { token } = await comCasa(JOINVILLE);

    const r = await gerar(token, { etapas: [{ cidade: "Fernando de Noronha", dias: 1 }], viagemDeCarro: {} });

    assert.equal(r.status, 422);
    assert.equal(r.corpo.erro, "Não há estrada entre Joinville/SC e Fernando de Noronha/PE.");
  });

  it("OSRM fora do ar sem cache dá 503", async () => {
    await prepararBrasilia(viagem);
    viagem.naEstrada(BRASILIA, () => ({ status: 503, corpo: {} }));
    const { token } = await comCasa(JOINVILLE);

    const r = await gerar(token, { etapas: [{ cidade: "Brasília, DF", dias: 4 }], viagemDeCarro: {} });

    assert.equal(r.status, 503);
    assert.equal(r.corpo.erro, "Não consegui calcular a rota agora; tente de novo em alguns minutos.");
  });

  it("Overpass fora do ar: uma consulta só e as cidades pela distância", async () => {
    await prepararBrasilia(viagem);
    viagem.estado.overpassFora = true;
    const { token } = await comCasa(JOINVILLE);

    const r = await gerar(token, { etapas: [{ cidade: "Brasília, DF", dias: 4 }], viagemDeCarro: {} });

    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.equal(viagem.chamadas("overpass").length, 1);
    assert.ok(r.corpo.viagemDeCarro.avisos.includes("Os hotéis de algumas cidades do caminho ainda estão sendo buscados; elas aparecem só pela distância. Gere de novo em instantes para ver os hotéis."));
    assert.deepEqual(
      r.corpo.viagemDeCarro.pernas[0].trechos.map((t: { pernoite: { cidade: string } | null }) => t.pernoite?.cidade ?? null),
      ["Cidade A", "Cidade B", null],
    );
  });

  describe("várias pernas e volta", () => {
    const GOIANIA = { codigoIbge: 5208707, cidade: "Goiânia", uf: "GO", latitude: -16.6869, longitude: -49.2648 };
    const nomesDasNoites = (perna: { trechos: { noite: number | null; pernoite: { cidade: string } | null }[] }) =>
      perna.trechos.filter((t) => t.noite !== null).map((t) => t.pernoite?.cidade);

    it("Brasília 2 dias → Goiânia 2 dias com volta: pernas 0, 1 e 2 com dias numerados em sequência", async () => {
      await prepararBrasilia(viagem);
      await criarMunicipio(GOIANIA);
      for (let i = 0; i < 6; i += 1) {
        await criarPonto({ nome: `Goiânia ${i}`, cidade: "Goiânia", latitude: -16.68 - i * 0.002, longitude: -49.26 });
      }
      viagem.naEstrada(GOIANIA, () => ({ corpo: estradaReta(200) }));
      viagem.naEstrada(JOINVILLE, () => ({ corpo: estradaReta(1100) }));
      const { token } = await comCasa(JOINVILLE);

      const r = await gerar(token, {
        etapas: [
          // Total: 2 dias em cada cidade e 6 de estrada (3 na ida e 3 na volta); a conta tira da maior.
          { cidade: "Brasília, DF", dias: 8 },
          { cidade: "Goiânia", dias: 2 },
        ],
        viagemDeCarro: { comVolta: true },
      });

      assert.equal(r.status, 200, JSON.stringify(r.corpo));
      const pernas = r.corpo.viagemDeCarro.pernas;
      assert.deepEqual(
        pernas.map((p: { perna: number }) => p.perna),
        [0, 1, 2],
      );
      // Volta de 1.100 km: depois da 1ª noite faltam 600, e o padrão é dormir antes (sem passar do limite).
      assert.deepEqual(
        pernas.map((p: { trechos: { dia: number }[] }) => p.trechos.map((t) => t.dia)),
        [[1, 2, 3], [6], [8, 9, 10]],
      );
      assert.equal(pernas[1].trechos[0].ocupaODia, false);
      assert.equal(pernas[2].para.codigoIbge, JOINVILLE.codigoIbge);
      assert.deepEqual(
        r.corpo.dias.map((d: { dia: number }) => d.dia),
        [4, 5, 6, 7],
      );
      // A chegada a Goiânia usa o tempo real da estrada, não a estimativa em linha reta.
      assert.deepEqual(r.corpo.dias[2].viagem, {
        de: "Brasília/DF",
        metros: pernas[1].metros,
        minutos: Math.round(pernas[1].segundos / 60),
      });
    });

    it("a estrada de ida e a de volta saem do total: com a volta, o mesmo pedido pode não caber", async () => {
      await prepararBrasilia(viagem);
      viagem.naEstrada(JOINVILLE, () => ({ corpo: estradaReta(1501) }));
      const { token } = await comCasa(JOINVILLE);
      const etapas = [{ cidade: "Brasília, DF", dias: 8 }];

      // 300 km por dia: a ida ocupa 5 dias de estrada e sobram 3 na cidade; com a volta (mais 6, já
      // que a chegada em casa é sempre um dia de estrada) o mínimo é 12 dias, e 8 não cabem.
      const soIda = await gerar(token, { etapas, viagemDeCarro: { kmPorDia: 300 } });
      assert.equal(soIda.status, 200, JSON.stringify(soIda.corpo));
      assert.deepEqual(
        [...new Set(soIda.corpo.dias.map((d: { dia: number }) => d.dia))],
        [6, 7, 8],
      );

      const comVolta = await gerar(token, { etapas, viagemDeCarro: { kmPorDia: 300, comVolta: true } });
      assert.equal(comVolta.status, 400);
      assert.match(comVolta.corpo.erro, /precisa de pelo menos 12 dias.*você pediu 8/);
    });

    it("escolhas e decisões de uma perna não mexem nas outras", async () => {
      const { a2 } = await prepararBrasilia(viagem);
      viagem.naEstrada(JOINVILLE, () => ({ corpo: estradaReta(1501) }));
      const { token } = await comCasa(JOINVILLE);

      const r = await gerar(token, {
        etapas: [{ cidade: "Brasília, DF", dias: 8 }],
        viagemDeCarro: { comVolta: true, escolhas: [{ perna: 1, noite: 1, codigoIbge: a2.codigoIbge }] },
      });

      assert.equal(r.status, 200, JSON.stringify(r.corpo));
      const [ida, volta] = r.corpo.viagemDeCarro.pernas;
      assert.deepEqual(nomesDasNoites(ida), ["Cidade A", "Cidade B"]);
      assert.deepEqual(nomesDasNoites(volta), ["Cidade A2", "Cidade B"]);
    });

    it("Overpass fora do ar numa viagem com volta: uma consulta só", async () => {
      await prepararBrasilia(viagem);
      viagem.naEstrada(JOINVILLE, () => ({ corpo: estradaReta(1501) }));
      viagem.estado.overpassFora = true;
      const { token } = await comCasa(JOINVILLE);

      const r = await gerar(token, { etapas: [{ cidade: "Brasília, DF", dias: 8 }], viagemDeCarro: { comVolta: true } });

      assert.equal(r.status, 200, JSON.stringify(r.corpo));
      assert.equal(r.corpo.viagemDeCarro.pernas.length, 2);
      assert.equal(viagem.chamadas("overpass").length, 1);
    });
  });

  describe("combustível", () => {
    it("consumo e preço dão litros e custo em cada trecho e o total da viagem", async () => {
      await prepararBrasilia(viagem);
      const { token } = await comCasa(JOINVILLE);

      const r = await gerar(token, {
        etapas: [{ cidade: "Brasília, DF", dias: 4 }],
        viagemDeCarro: { consumoKmPorLitro: 12, precoLitroCentavos: 629 },
      });

      assert.equal(r.status, 200, JSON.stringify(r.corpo));
      const trechos = r.corpo.viagemDeCarro.pernas[0].trechos as { metros: number; litros: number; custoCentavos: number }[];
      for (const t of trechos) {
        assert.equal(t.litros, Math.round((t.metros / 1000 / 12) * 10) / 10);
        assert.equal(t.custoCentavos, Math.round(t.litros * 629));
      }
      assert.deepEqual(r.corpo.viagemDeCarro.combustivel, {
        litros: Math.round(trechos.reduce((soma, t) => soma + t.litros, 0) * 10) / 10,
        custoCentavos: trechos.reduce((soma, t) => soma + t.custoCentavos, 0),
      });
    });

    it("só o consumo, sem o preço: sem estimativa e com aviso", async () => {
      await prepararBrasilia(viagem);
      const { token } = await comCasa(JOINVILLE);

      const r = await gerar(token, { etapas: [{ cidade: "Brasília, DF", dias: 4 }], viagemDeCarro: { consumoKmPorLitro: 12 } });

      assert.equal(r.status, 200);
      assert.equal(r.corpo.viagemDeCarro.combustivel, null);
      assert.equal(r.corpo.viagemDeCarro.pernas[0].trechos[0].litros, null);
      assert.ok(r.corpo.viagemDeCarro.avisos.includes("Informe o consumo e o preço do litro para estimar o combustível."));
    });
  });

  it("o preparo para a banca espera mais pelo Overpass", async () => {
    await prepararBrasilia(viagem);
    const { usuario } = await comCasa(JOINVILLE);
    const entrada = await resolverEntradaDaViagem({}, [{ cidade: "Brasília/DF", dias: 4 }], usuario.id, 6);

    await planejarViagemDeCarro(entrada, { tempoLimiteDosResumosMs: 175_000 });

    const [consulta] = viagem.chamadas("overpass");
    assert.ok(consulta.corpo!.startsWith("[out:json][timeout:170];"), consulta.corpo!);
  });

  describe("destino sem pontos", () => {
    let proximoCodigo = 1000200;

    /** Município novo no litoral (o preparo de cada cidade fica guardado no processo por 30 min). */
    async function destinoSemPontos(cidade: string, atracoesNoOsm = 4) {
      const municipio = await criarMunicipio({ codigoIbge: proximoCodigo++, cidade, uf: "SC", latitude: -26.91, longitude: -48.67 });
      viagem.naEstrada(municipio, () => ({ corpo: estradaReta(90) }));
      // O preparo da cidade baixa estes museus do Overpass falso.
      viagem.estado.ofertas.push({ municipio, hoteis: 0, atracoes: atracoesNoOsm });
      return municipio;
    }

    async function comCasaEmJoinville() {
      await criarMunicipio(JOINVILLE);
      return comCasa(JOINVILLE);
    }

    const avisoDePreparo = (cidade: string) =>
      `Ainda não há pontos em ${cidade}: começamos a preparar a cidade. Gere de novo em alguns minutos para ver os dias de passeio.`;

    async function esperarPreparo(token: string, cidade: string, uf: string) {
      for (let tentativa = 0; tentativa < 50; tentativa += 1) {
        const r = await api("GET", `/cidades/preparar?cidade=${encodeURIComponent(cidade)}&uf=${uf}`, { token });

        if (r.corpo.estado !== "preparando") return r.corpo;

        await new Promise((resolver) => setTimeout(resolver, 100));
      }

      throw new Error("O preparo da cidade não terminou a tempo.");
    }

    const chamadasDePreparo = (cidade: string) => viagem.chamadas("overpass").filter((c) => c.corpo?.includes(cidade)).length;

    it("a geração dispara o preparo e troca o aviso do gerador", async () => {
      const { token } = await comCasaEmJoinville();
      await destinoSemPontos("Itajaí");

      const r = await gerar(token, { etapas: [{ cidade: "Itajaí", dias: 1 }], viagemDeCarro: {} });

      assert.equal(r.status, 200, JSON.stringify(r.corpo));
      assert.deepEqual(semCodigo(r.corpo.viagemDeCarro.preparos), [{ cidade: "Itajaí", uf: "SC", estado: "preparando", pontos: 0 }]);
      assert.ok(r.corpo.avisos.includes(avisoDePreparo("Itajaí")), JSON.stringify(r.corpo.avisos));
      assert.ok(!r.corpo.avisos.some((a: string) => a.startsWith("Ainda não há pontos cadastrados")));
      assert.equal((await esperarPreparo(token, "Itajaí", "SC")).estado, "pronta");
    });

    it("destino com só 2 pontos também dispara o preparo", async () => {
      const { token } = await comCasaEmJoinville();
      await destinoSemPontos("Penha");
      await criarPonto({ nome: "Praia da Penha", cidade: "Penha", latitude: -26.91, longitude: -48.66 });
      await criarPonto({ nome: "Mercado da Penha", cidade: "Penha", latitude: -26.905, longitude: -48.665 });

      const r = await gerar(token, { etapas: [{ cidade: "Penha", dias: 1 }], viagemDeCarro: {} });

      assert.deepEqual(semCodigo(r.corpo.viagemDeCarro.preparos), [{ cidade: "Penha", uf: "SC", estado: "preparando", pontos: 2 }]);
      // Com 2 lugares, o aviso não diz que não há nenhum.
      assert.ok(
        r.corpo.avisos.includes(
          "Penha tem só 2 lugares para visitar: começamos a preparar a cidade. Gere de novo em alguns minutos para ver mais opções.",
        ),
        JSON.stringify(r.corpo.avisos),
      );
      await esperarPreparo(token, "Penha", "SC");
    });

    it("sem viagem de carro, a cidade sem pontos também começa a ser preparada", async () => {
      const { token } = await comCasaEmJoinville();
      await destinoSemPontos("Penha Sem Carro");

      const r = await gerar(token, { etapas: [{ cidade: "Penha Sem Carro", dias: 1 }] });

      assert.equal(r.status, 200, JSON.stringify(r.corpo));
      assert.deepEqual(semCodigo(r.corpo.preparos), [{ cidade: "Penha Sem Carro", uf: "SC", estado: "preparando", pontos: 0 }]);
      assert.ok(r.corpo.avisos.includes(avisoDePreparo("Penha Sem Carro")), JSON.stringify(r.corpo.avisos));
      assert.ok(!r.corpo.avisos.some((aviso: string) => aviso.startsWith("Ainda não há pontos cadastrados")));
      assert.equal((await esperarPreparo(token, "Penha Sem Carro", "SC")).estado, "pronta");

      const depois = await gerar(token, { etapas: [{ cidade: "Penha Sem Carro", dias: 1 }] });
      assert.ok(depois.corpo.pontos.length > 0, "gerar de novo já traz o roteiro");
      assert.deepEqual(depois.corpo.preparos, []);
    });

    it("sem viagem de carro, nome repetido em várias UFs não é preparado: continua o aviso", async () => {
      const { token } = await comCasaEmJoinville();
      await criarMunicipio({ codigoIbge: 1000290, cidade: "Bom Jesus Teste", uf: "SC", latitude: -27.1, longitude: -48.9 });
      await criarMunicipio({ codigoIbge: 1000291, cidade: "Bom Jesus Teste", uf: "RS", latitude: -28.6, longitude: -50.4 });
      await criarPonto({ nome: "Museu de Joinville", cidade: "Joinville" });

      const r = await gerar(token, { etapas: [{ cidade: "Bom Jesus Teste", dias: 1 }] });

      assert.deepEqual(r.corpo.preparos, []);
      assert.ok(r.corpo.avisos.some((aviso: string) => aviso.startsWith("Ainda não há pontos cadastrados")));
    });

    it("destino com pontos não dispara nada", async () => {
      await prepararBrasilia(viagem);
      const { token } = await comCasa(JOINVILLE);

      const r = await gerar(token, { etapas: [{ cidade: "Brasília, DF", dias: 4 }], viagemDeCarro: {} });

      assert.deepEqual(r.corpo.viagemDeCarro.preparos, []);
    });

    it("preparo recente que terminou com poucos lugares não recomeça: vem como poucos", async () => {
      const { token } = await comCasaEmJoinville();
      await destinoSemPontos("Piçarras", 1);
      await gerar(token, { etapas: [{ cidade: "Piçarras", dias: 1 }], viagemDeCarro: {} });
      await esperarPreparo(token, "Piçarras", "SC");

      // Nova geração (ou a troca de um pernoite): não baixa a cidade de novo.
      const r = await gerar(token, { etapas: [{ cidade: "Piçarras", dias: 1 }], viagemDeCarro: {} });

      assert.deepEqual(semCodigo(r.corpo.viagemDeCarro.preparos), [{ cidade: "Piçarras", uf: "SC", estado: "poucos", pontos: 1 }]);
      assert.ok(
        r.corpo.avisos.includes("O OpenStreetMap tem poucos lugares em Piçarras; cadastre os que você conhece pelo mapa da busca."),
        JSON.stringify(r.corpo.avisos),
      );
      assert.equal(chamadasDePreparo("Piçarras"), 1);
    });

    it("preparo recente que falhou não recomeça: vem como erro", async () => {
      const { token } = await comCasaEmJoinville();
      await destinoSemPontos("Barra Velha");
      viagem.estado.overpassFora = true;
      await gerar(token, { etapas: [{ cidade: "Barra Velha", dias: 1 }], viagemDeCarro: {} });
      assert.equal((await esperarPreparo(token, "Barra Velha", "SC")).estado, "erro");
      // O preparo já tentou de novo sozinho (servidor fora do ar): a nova geração não tenta mais.
      const chamadasAntes = chamadasDePreparo("Barra Velha");

      const r = await gerar(token, { etapas: [{ cidade: "Barra Velha", dias: 1 }], viagemDeCarro: {} });

      assert.deepEqual(semCodigo(r.corpo.viagemDeCarro.preparos), [{ cidade: "Barra Velha", uf: "SC", estado: "erro", pontos: 0 }]);
      assert.ok(r.corpo.avisos.includes("Não foi possível preparar Barra Velha agora; tente de novo em alguns minutos."));
      assert.equal(chamadasAntes, 3);
      assert.equal(chamadasDePreparo("Barra Velha"), chamadasAntes);
    });

    it("com os preparos simultâneos ocupados, a cidade vem como ocupado e com o outro aviso", async () => {
      const { token } = await comCasaEmJoinville();
      await destinoSemPontos("Balneário Camboriú");
      await destinoSemPontos("Navegantes");
      await destinoSemPontos("Bombinhas");
      // Os dois primeiros preparos ficam esperando o Overpass: o terceiro não cabe.
      viagem.estado.atrasoDoOverpassMs = 1500;

      const r = await gerar(token, {
        etapas: [
          { cidade: "Balneário Camboriú", dias: 1 },
          { cidade: "Navegantes", dias: 1 },
          { cidade: "Bombinhas", dias: 1 },
        ],
        viagemDeCarro: {},
      });

      assert.equal(r.status, 200, JSON.stringify(r.corpo));
      assert.deepEqual(
        r.corpo.viagemDeCarro.preparos.map((p: { cidade: string; estado: string }) => [p.cidade, p.estado]),
        [
          ["Balneário Camboriú", "preparando"],
          ["Navegantes", "preparando"],
          ["Bombinhas", "ocupado"],
        ],
      );
      assert.ok(
        r.corpo.avisos.includes(
          "Ainda não há pontos em Bombinhas e outras cidades estão sendo preparadas agora; tente de novo em alguns minutos.",
        ),
      );
      await esperarPreparo(token, "Balneário Camboriú", "SC");
      await esperarPreparo(token, "Navegantes", "SC");
    });
  });

  describe("sem hotel nem na busca ampliada: seguir adiante só com aceite", () => {
    interface TrechoComProposta {
      noite: number | null;
      pernoite: {
        codigoIbge: number | null;
        cidade: string;
        aDefinir: boolean;
        proximaOpcao?: { codigoIbge: number; cidade: string; uf: string; kmDoDia: number; excedenteKm: number; destino: boolean };
      } | null;
    }

    it("propõe a próxima cidade com hospedagem adiante e o aceite faz dela o pernoite", async () => {
      const { b } = await prepararBrasilia(viagem);
      // A (km 498) e A2 (km 520) ficam sem hotel: a primeira hospedagem adiante é a de B (km 1.001).
      viagem.estado.ofertas = viagem.estado.ofertas.filter((o) => o.municipio.codigoIbge === b.codigoIbge);
      const { token } = await comCasa(JOINVILLE);

      const r = await gerar(token, { etapas: [{ cidade: "Brasília, DF", dias: 4 }], viagemDeCarro: {} });

      assert.equal(r.status, 200, JSON.stringify(r.corpo));
      const [noite1] = r.corpo.viagemDeCarro.pernas[0].trechos as TrechoComProposta[];
      assert.equal(noite1.pernoite?.aDefinir, true);
      assert.deepEqual(noite1.pernoite?.proximaOpcao, {
        codigoIbge: b.codigoIbge,
        cidade: "Cidade B",
        uf: "GO",
        kmDoDia: noite1.pernoite!.proximaOpcao!.kmDoDia,
        excedenteKm: noite1.pernoite!.proximaOpcao!.excedenteKm,
        destino: false,
      });
      assert.ok(Math.abs(noite1.pernoite!.proximaOpcao!.kmDoDia - 1001) < 5, `km do dia ${noite1.pernoite!.proximaOpcao!.kmDoDia}`);

      const aceita = await gerar(token, {
        etapas: [{ cidade: "Brasília, DF", dias: 4 }],
        viagemDeCarro: { escolhas: [{ perna: 0, noite: 1, codigoIbge: b.codigoIbge }] },
      });

      assert.equal(aceita.status, 200, JSON.stringify(aceita.corpo));
      const trechos = aceita.corpo.viagemDeCarro.pernas[0].trechos as TrechoComProposta[];
      assert.deepEqual(
        trechos.map((t) => [t.noite, t.pernoite?.cidade ?? null, t.pernoite?.aDefinir ?? null]),
        [
          [1, "Cidade B", false],
          [null, null, null],
        ],
      );
      assert.ok(aceita.corpo.viagemDeCarro.avisos.some((a: string) => a.startsWith("Você aceitou seguir até Cidade B")));
    });

    it("sem nenhuma hospedagem adiante, propõe ir direto ao destino e o aceite tira a noite", async () => {
      await prepararBrasilia(viagem);
      viagem.estado.ofertas = [];
      const { token } = await comCasa(JOINVILLE);

      const r = await gerar(token, { etapas: [{ cidade: "Brasília, DF", dias: 4 }], viagemDeCarro: {} });

      assert.equal(r.status, 200, JSON.stringify(r.corpo));
      const proposta = (r.corpo.viagemDeCarro.pernas[0].trechos as TrechoComProposta[])[0].pernoite?.proximaOpcao;
      assert.equal(proposta?.codigoIbge, BRASILIA.codigoIbge);
      assert.equal(proposta?.destino, true);

      const aceita = await gerar(token, {
        etapas: [{ cidade: "Brasília, DF", dias: 4 }],
        viagemDeCarro: { escolhas: [{ perna: 0, noite: 1, codigoIbge: BRASILIA.codigoIbge }] },
      });

      assert.equal(aceita.status, 200, JSON.stringify(aceita.corpo));
      const trechos = aceita.corpo.viagemDeCarro.pernas[0].trechos as TrechoComProposta[];
      assert.deepEqual(
        trechos.map((t) => t.noite),
        [null],
        "um dia só de estrada, sem noite no caminho nem no destino",
      );
    });
  });

  it("sugestões no caminho seguem os interesses: só lugares publicados, perto da estrada e fora da agenda", async () => {
    await prepararBrasilia(viagem);
    const meio = noKm(1000030, "Meio do caminho", 250, 0);
    const adiante = noKm(1000031, "Segundo trecho", 750, 0);
    const naEstrada = (m: Municipio, nome: string, categoria: string, extra: Partial<Parameters<typeof criarPonto>[0]> = {}) =>
      criarPonto({ nome, categoria, cidade: m.cidade, latitude: m.latitude, longitude: m.longitude, ...extra });
    const parque = await naEstrada(meio, "Parque do caminho", "Natureza");
    const museu = await naEstrada(meio, "Museu do caminho", "Cultura");
    const segundo = await naEstrada(adiante, "Parque do segundo dia", "Natureza");
    await naEstrada(meio, "Rascunho escondido", "Natureza", { status: StatusPonto.RASCUNHO });
    await naEstrada(meio, "Hotel do caminho", "Hospedagem");
    await criarPonto({ nome: "Longe da estrada", categoria: "Natureza", cidade: meio.cidade, latitude: meio.latitude, longitude: meio.longitude + 2 });
    // A cidade de saída é a casa da pessoa, e a de chegada já está na agenda: não viram sugestão.
    const saida = noKm(1000032, "Joinville", 5, 0);
    await criarPonto({ nome: "Parque de Joinville", categoria: "Natureza", cidade: "Joinville", latitude: saida.latitude, longitude: saida.longitude });
    const { token } = await comCasa(JOINVILLE);
    const comInteresses = (interesses: string[]) =>
      gerar(token, { etapas: [{ cidade: "Brasília, DF", dias: 4 }], interesses, viagemDeCarro: {} });
    const ids = (r: Awaited<ReturnType<typeof gerar>>, i: number) =>
      (r.corpo.viagemDeCarro.pernas[0].trechos[i].sugestoes as { id: number }[]).map((s) => s.id);

    const natureza = await comInteresses(["Natureza", "Hospedagem"]);
    const cultura = await comInteresses(["Cultura"]);

    assert.equal(natureza.status, 200, JSON.stringify(natureza.corpo));
    assert.deepEqual(ids(natureza, 0), [parque.id], "o hotel, o rascunho e o lugar longe da estrada ficam de fora");
    assert.deepEqual(ids(natureza, 1), [segundo.id]);
    assert.deepEqual(ids(cultura, 0), [museu.id]);
    assert.deepEqual(ids(cultura, 1), []);
    assert.ok(natureza.corpo.pontos.every((p: { cidade: string }) => p.cidade === "Brasília"), "nada entra na agenda");
    const [primeira] = natureza.corpo.viagemDeCarro.pernas[0].trechos[0].sugestoes;
    assert.ok(Math.abs(primeira.kmNaPerna - 250) < 5, `km ${primeira.kmNaPerna}`);
    assert.ok(primeira.desvioKm < 1, `desvio ${primeira.desvioKm}`);
  });

  it("sem viagemDeCarro a resposta é a de hoje, com viagemDeCarro null", async () => {
    await criarPonto({ nome: "Museu de Joinville", cidade: "Joinville" });
    const { token } = await comCasa(null);

    const r = await gerar(token, { cidade: "Joinville" });

    assert.equal(r.status, 200);
    assert.equal(r.corpo.viagemDeCarro, null);
    assert.ok(r.corpo.pontos.length > 0);
  });
});
