import "../ambiente";
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { StatusPonto } from "@prisma/client";
import prisma from "../../lib/prisma";
import { criarCliente, criarMunicipio, criarPonto, criarUsuario, iniciarServidor, limparBanco, type ServidorDeTeste } from "../suporte";

// Dia da semana (abreviado, como o texto de horário usa) de hoje + deslocamento.
const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
const diaDaSemana = (deslocamento: number) => DIAS[(new Date().getDay() + deslocamento + 7) % 7];

describe("busca de pontos turísticos", () => {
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

  const nomes = (r: { corpo: { dados: { nome: string }[] } }) => r.corpo.dados.map((p) => p.nome);

  async function avaliar(idPonto: number, nota: number, status: "APROVADA" | "PENDENTE" | "REJEITADA" = "APROVADA") {
    const { usuario } = await criarUsuario();

    return prisma.avaliacao.create({ data: { idPonto, idAutor: usuario.id, nota, status } });
  }

  describe("filtros de texto", () => {
    it("devolve só pontos publicados", async () => {
      await criarPonto({ nome: "Publicado" });
      await criarPonto({ nome: "Rascunho", status: StatusPonto.RASCUNHO });
      await criarPonto({ nome: "Em análise", status: StatusPonto.PENDENTE_VERIFICACAO });
      await criarPonto({ nome: "Rejeitado", status: StatusPonto.REJEITADO });

      const r = await api("GET", "/pontos");

      assert.equal(r.status, 200);
      assert.deepEqual(nomes(r), ["Publicado"]);
      assert.equal(r.corpo.total, 1);
    });

    it("filtra por cidade, categoria, acessibilidade e preço, sem diferenciar maiúsculas", async () => {
      await criarPonto({ nome: "A", cidade: "Joinville", categoria: "Natureza", acessibilidade: "Rampa de acesso", faixaPreco: "Gratuito" });
      await criarPonto({ nome: "B", cidade: "Blumenau", categoria: "Cultura", acessibilidade: null, faixaPreco: "$$" });

      assert.deepEqual(nomes(await api("GET", "/pontos?cidade=joinv")), ["A"]);
      assert.deepEqual(nomes(await api("GET", "/pontos?categoria=CULTURA")), ["B"]);
      assert.deepEqual(nomes(await api("GET", "/pontos?acessibilidade=rampa")), ["A"]);
      assert.deepEqual(nomes(await api("GET", "/pontos?faixaPreco=gratuito")), ["A"]);
      assert.deepEqual(nomes(await api("GET", "/pontos?cidade=Joinville&categoria=Cultura")), []);
    });

    it("a busca por texto ignora acentos, nos dois sentidos", async () => {
      await criarPonto({ nome: "Cataratas do Iguaçu" });
      await criarPonto({ nome: "Marco das Tres Fronteiras", descricao: "Encontro dos rios Iguacu e Paraná" });
      await criarPonto({ nome: "Praça" });

      for (const termo of ["iguacu", "iguaçu", "IGUAÇU"]) {
        const r = await api("GET", `/pontos?busca=${encodeURIComponent(termo)}`);

        assert.equal(r.corpo.total, 2, termo);
        // Quem tem o termo no nome continua vindo antes de quem só tem na descrição.
        assert.deepEqual(nomes(r), ["Cataratas do Iguaçu", "Marco das Tres Fronteiras"], termo);
      }

      assert.deepEqual(nomes(await api("GET", "/pontos?busca=praca")), ["Praça"]);
      assert.deepEqual(nomes(await api("GET", `/pontos?busca=${encodeURIComponent("três")}`)), ["Marco das Tres Fronteiras"]);
    });

    it("cidade pela metade, categoria, acessibilidade e preço também ignoram acentos", async () => {
      await criarPonto({
        nome: "A",
        cidade: "Foz do Iguaçu",
        categoria: "Ecológico",
        acessibilidade: "Elevador e audiodescrição",
        faixaPreco: "Grátis",
      });
      await criarPonto({ nome: "B", cidade: "Blumenau", categoria: "Cultura", acessibilidade: null, faixaPreco: "$$" });

      assert.deepEqual(nomes(await api("GET", "/pontos?cidade=iguacu")), ["A"]);
      assert.deepEqual(nomes(await api("GET", "/pontos?categoria=ecologico")), ["A"]);
      assert.deepEqual(nomes(await api("GET", "/pontos?acessibilidade=audiodescricao")), ["A"]);
      assert.deepEqual(nomes(await api("GET", "/pontos?faixaPreco=gratis")), ["A"]);
    });

    it("os curingas digitados continuam valendo como texto comum", async () => {
      await criarPonto({ nome: "Praça" });

      assert.deepEqual(nomes(await api("GET", "/pontos?busca=%25")), []);
      assert.deepEqual(nomes(await api("GET", "/pontos?busca=pra_a")), []);
    });

    it("busca por texto no nome e na descrição", async () => {
      await criarPonto({ nome: "Museu da Imigração", descricao: "Acervo histórico" });
      await criarPonto({ nome: "Parque", descricao: "Tem uma exposição de imigração" });
      await criarPonto({ nome: "Praça" });

      const r = await api("GET", "/pontos?busca=imigra%C3%A7%C3%A3o");

      assert.equal(r.corpo.total, 2);
    });

    it("ordena por relevância: nome que começa com o termo, depois nome que contém, depois descrição", async () => {
      await criarPonto({ nome: "Parque", descricao: "Ótimo para praia e lazer" });
      await criarPonto({ nome: "Grande Praia Norte" });
      await criarPonto({ nome: "Praia Brava" });

      const r = await api("GET", "/pontos?busca=praia");

      assert.deepEqual(nomes(r), ["Praia Brava", "Grande Praia Norte", "Parque"]);
    });

    it("sem termo de busca, mostra primeiro os verificados e os de cadastro mais completo", async () => {
      await criarPonto({ nome: "A sem nada", horarioFuncionamento: null });
      await criarPonto({ nome: "B com foto", horarioFuncionamento: null, imagemUrl: "https://upload.wikimedia.org/b.jpg" });
      await criarPonto({ nome: "C verificado", horarioFuncionamento: null, seloVerificado: true });
      await criarPonto({ nome: "D com horário", horarioFuncionamento: "Seg-Sex 9h-18h" });

      assert.deepEqual(nomes(await api("GET", "/pontos")), ["C verificado", "B com foto", "D com horário", "A sem nada"]);
    });

    it("acha a cidade sem acento ou com a UF, e um trecho do nome continua valendo", async () => {
      await criarPonto({ nome: "Mercado Público", cidade: "Florianópolis" });
      await criarPonto({ nome: "Museu", cidade: "Joinville" });

      for (const cidade of ["Florianopolis", "FLORIANÓPOLIS", "Florianópolis, SC", "Florian"]) {
        assert.deepEqual(nomes(await api("GET", `/pontos?cidade=${encodeURIComponent(cidade)}`)), ["Mercado Público"], cidade);
      }
    });

    it("lista as cidades com pontos publicados e quantos pontos cada uma tem", async () => {
      await criarPonto({ cidade: "Joinville" });
      await criarPonto({ cidade: "joinville" });
      await criarPonto({ cidade: "Blumenau" });
      await criarPonto({ cidade: "Pomerode", status: StatusPonto.RASCUNHO });

      const r = await api("GET", "/pontos/cidades");

      assert.equal(r.status, 200);
      assert.deepEqual(r.corpo.dados, [
        { cidade: "Blumenau", pontos: 1 },
        { cidade: "Joinville", pontos: 2 },
      ]);
    });

    it("trata % e _ digitados como texto comum, não como curinga", async () => {
      await criarPonto({ nome: "Promoção 100% off" });
      await criarPonto({ nome: "Praça Central" });

      assert.deepEqual(nomes(await api("GET", "/pontos?busca=100%25")), ["Promoção 100% off"]);
      assert.equal((await api("GET", "/pontos?busca=%25")).corpo.total, 1);
      assert.equal((await api("GET", "/pontos?cidade=_")).corpo.total, 0);
    });

    it("respeita o limite de resultados, mas o total conta todos", async () => {
      for (let i = 0; i < 5; i += 1) await criarPonto({ nome: `Ponto ${i}` });

      const r = await api("GET", "/pontos?limite=3");

      assert.equal(r.corpo.dados.length, 3);
      assert.equal(r.corpo.total, 5);
      assert.equal(r.corpo.temMais, true);
    });

    it("deslocamento traz a página seguinte, na mesma ordem e sem repetir", async () => {
      for (let i = 0; i < 5; i += 1) await criarPonto({ nome: `Ponto ${i}` });

      const primeira = await api("GET", "/pontos?limite=3&ordenar=nome");
      const segunda = await api("GET", "/pontos?limite=3&ordenar=nome&deslocamento=3");

      assert.deepEqual(
        [...primeira.corpo.dados, ...segunda.corpo.dados].map((p: { nome: string }) => p.nome),
        ["Ponto 0", "Ponto 1", "Ponto 2", "Ponto 3", "Ponto 4"],
      );
      assert.equal(segunda.corpo.total, 5);
      assert.equal(segunda.corpo.temMais, false);
      assert.equal((await api("GET", "/pontos?deslocamento=-1")).status, 400);
    });

    it("página depois do fim vem vazia, com o total certo", async () => {
      for (let i = 0; i < 2; i += 1) await criarPonto({ nome: `Ponto ${i}` });

      const r = await api("GET", "/pontos?limite=3&deslocamento=3");

      assert.deepEqual(r.corpo.dados, []);
      assert.equal(r.corpo.total, 2);
      assert.equal(r.corpo.temMais, false);
    });

    it("rejeita parâmetros inválidos com 400", async () => {
      const invalidos = [
        "limite=0",
        "limite=101",
        "lat=-26.3",
        "lng=-48.8",
        "lat=100&lng=0",
        "raioKm=500&lat=-26&lng=-48",
        "notaMinima=6",
        "ordenar=aleatorio",
        "abertoAgora=talvez",
      ];

      for (const consulta of invalidos) {
        assert.equal((await api("GET", `/pontos?${consulta}`)).status, 400, consulta);
      }
    });
  });

  describe("proximidade (PostGIS)", () => {
    it("ordena pelo mais perto e informa a distância em metros", async () => {
      await criarPonto({ nome: "Longe", latitude: -26.31, longitude: -48.84 });
      await criarPonto({ nome: "Perto", latitude: -26.3001, longitude: -48.84 });
      await criarPonto({ nome: "Médio", latitude: -26.305, longitude: -48.84 });

      const r = await api("GET", "/pontos?lat=-26.3&lng=-48.84&raioKm=10");

      assert.deepEqual(nomes(r), ["Perto", "Médio", "Longe"]);

      const distancias = r.corpo.dados.map((p: { distanciaMetros: number }) => p.distanciaMetros);
      assert.ok(distancias[0] < 20, `distância do mais perto: ${distancias[0]}`);
      assert.deepEqual([...distancias].sort((a, b) => a - b), distancias);
    });

    it("respeita o raio e combina com outros filtros", async () => {
      await criarPonto({ nome: "Dentro", latitude: -26.3, longitude: -48.84, categoria: "Natureza" });
      await criarPonto({ nome: "Fora do raio", latitude: -26.5, longitude: -48.84, categoria: "Natureza" });
      await criarPonto({ nome: "Outra categoria", latitude: -26.3, longitude: -48.8401, categoria: "Cultura" });

      assert.deepEqual(nomes(await api("GET", "/pontos?lat=-26.3&lng=-48.84&raioKm=5")), ["Dentro", "Outra categoria"]);
      assert.deepEqual(nomes(await api("GET", "/pontos?lat=-26.3&lng=-48.84&raioKm=5&categoria=Natureza")), ["Dentro"]);
      assert.equal((await api("GET", "/pontos?lat=-26.3&lng=-48.84&raioKm=50")).corpo.total, 3);
    });

    it("ignora na busca por proximidade os pontos sem coordenadas", async () => {
      await criarPonto({ nome: "Sem mapa", latitude: null, longitude: null });
      await criarPonto({ nome: "No mapa" });

      assert.deepEqual(nomes(await api("GET", "/pontos?lat=-26.3&lng=-48.84")), ["No mapa"]);
      assert.equal((await api("GET", "/pontos")).corpo.total, 2);
    });
  });

  describe("cidade e arredores", () => {
    const OURO_PRETO = { codigoIbge: 3146107, cidade: "Ouro Preto", uf: "MG", latitude: -20.3796, longitude: -43.512 };

    it("cidade sem pontos: traz os da região (do mais perto ao mais longe) e deixa de fora o resto do país", async () => {
      await criarMunicipio(OURO_PRETO);
      await criarPonto({ nome: "Mariana", cidade: "Mariana", latitude: -20.3777, longitude: -43.4163 }); // ~10 km
      await criarPonto({ nome: "Itabirito", cidade: "Itabirito", latitude: -20.2536, longitude: -43.8029 }); // ~33 km
      await criarPonto({ nome: "Belo Horizonte", cidade: "Belo Horizonte", latitude: -19.9167, longitude: -43.9345 }); // ~62 km
      await criarPonto({ nome: "Porto Alegre", cidade: "Porto Alegre", latitude: -30.0346, longitude: -51.2177 });

      assert.deepEqual(nomes(await api("GET", "/pontos?cidade=Ouro%20Preto&arredoresKm=40")), ["Mariana", "Itabirito"]);
      assert.deepEqual(nomes(await api("GET", "/pontos?cidade=Ouro%20Preto&arredoresKm=20")), ["Mariana"]);
      // Sem pedir os arredores, a cidade continua valendo sozinha.
      assert.deepEqual(nomes(await api("GET", "/pontos?cidade=Ouro%20Preto")), []);
    });

    it("cidade com pontos: os dela vêm primeiro, depois os da região por distância", async () => {
      await criarMunicipio(OURO_PRETO);
      await criarPonto({ nome: "Itabirito", cidade: "Itabirito", latitude: -20.2536, longitude: -43.8029 });
      await criarPonto({ nome: "Mariana", cidade: "Mariana", latitude: -20.3777, longitude: -43.4163 });
      await criarPonto({ nome: "Zé da Igreja", cidade: "Ouro Preto", latitude: -20.3856, longitude: -43.5035 });
      await criarPonto({ nome: "Casa dos Contos", cidade: "Ouro Preto", latitude: -20.3855, longitude: -43.5044 });
      await criarPonto({ nome: "Sem mapa", cidade: "Ouro Preto", latitude: null, longitude: null });
      await criarPonto({ nome: "Belo Horizonte", cidade: "Belo Horizonte", latitude: -19.9167, longitude: -43.9345 });

      const r = await api("GET", "/pontos?cidade=ouro%20preto&arredoresKm=40");

      assert.equal(r.corpo.total, 5);
      assert.deepEqual(nomes(r).slice(-2), ["Mariana", "Itabirito"]);
      assert.deepEqual(nomes(r).slice(0, 3).sort(), ["Casa dos Contos", "Sem mapa", "Zé da Igreja"]);
    });

    it("combina com a categoria (onde dormir na região)", async () => {
      await criarMunicipio(OURO_PRETO);
      await criarPonto({ nome: "Pousada em Mariana", categoria: "Hospedagem", cidade: "Mariana", latitude: -20.3777, longitude: -43.4163 });
      await criarPonto({ nome: "Igreja em Mariana", categoria: "Cultura", cidade: "Mariana", latitude: -20.3777, longitude: -43.4163 });

      assert.deepEqual(
        nomes(await api("GET", "/pontos?cidade=Ouro%20Preto&arredoresKm=30&categoria=Hospedagem")),
        ["Pousada em Mariana"],
      );
    });

    // Duas cidades com o mesmo nome: vale a que fica onde estão os pontos cadastrados.
    for (const [perto, nome] of [
      ["A", "no Rio Grande do Sul"],
      ["B", "em Santa Catarina"],
    ] as const) {
      it(`cidade homônima: o centro é o da que tem os pontos (${nome})`, async () => {
        const rs = { codigoIbge: 4316808, cidade: "Santa Cruz", uf: "RS", latitude: -29.7175, longitude: -52.4258 };
        const sc = { codigoIbge: 4215901, cidade: "Santa Cruz", uf: "SC", latitude: -27.6, longitude: -50.6 };
        const [aqui, longe] = perto === "A" ? [rs, sc] : [sc, rs];

        await criarMunicipio(rs);
        await criarMunicipio(sc);
        await criarPonto({ nome: "Praça", cidade: "Santa Cruz", latitude: aqui.latitude, longitude: aqui.longitude });
        await criarPonto({ nome: "Vizinho", cidade: "Vizinha", latitude: aqui.latitude + 0.1, longitude: aqui.longitude });
        await criarPonto({ nome: "Do outro estado", cidade: "Lá longe", latitude: longe.latitude, longitude: longe.longitude });

        assert.deepEqual(nomes(await api("GET", "/pontos?cidade=Santa%20Cruz&arredoresKm=30")), ["Praça", "Vizinho"]);
      });
    }

    it("texto que não é uma cidade conhecida continua filtrando pelo nome, sem arredores", async () => {
      await criarPonto({ nome: "A", cidade: "Joinville" });

      assert.deepEqual(nomes(await api("GET", "/pontos?cidade=Cidade%20Inexistente&arredoresKm=30")), []);
    });

    it("rejeita raio inválido", async () => {
      assert.equal((await api("GET", "/pontos?cidade=Joinville&arredoresKm=500")).status, 400);
      assert.equal((await api("GET", "/pontos?cidade=Joinville&arredoresKm=0")).status, 400);
    });
  });

  describe("avaliações na busca (RF08)", () => {
    it("informa média e quantidade, contando só avaliações aprovadas", async () => {
      const ponto = await criarPonto({ nome: "Avaliado" });
      await avaliar(ponto.id, 5);
      await avaliar(ponto.id, 4);
      await avaliar(ponto.id, 1, "PENDENTE");
      await avaliar(ponto.id, 1, "REJEITADA");
      await criarPonto({ nome: "Sem avaliação" });

      const r = await api("GET", "/pontos?ordenar=nome");
      const avaliado = r.corpo.dados.find((p: { nome: string }) => p.nome === "Avaliado");
      const semAvaliacao = r.corpo.dados.find((p: { nome: string }) => p.nome === "Sem avaliação");

      assert.equal(avaliado.mediaAvaliacao, 4.5);
      assert.equal(avaliado.totalAvaliacoes, 2);
      assert.equal(semAvaliacao.mediaAvaliacao, null);
      assert.equal(semAvaliacao.totalAvaliacoes, 0);
    });

    it("filtra por nota mínima (quem não tem avaliação fica de fora)", async () => {
      const bom = await criarPonto({ nome: "Bom" });
      const regular = await criarPonto({ nome: "Regular" });
      await criarPonto({ nome: "Sem nota" });
      await avaliar(bom.id, 5);
      await avaliar(regular.id, 3);

      assert.deepEqual(nomes(await api("GET", "/pontos?notaMinima=4")), ["Bom"]);
      assert.deepEqual(nomes(await api("GET", "/pontos?notaMinima=3&ordenar=nome")), ["Bom", "Regular"]);
    });

    it("ordena por melhor avaliação, deixando os sem nota por último", async () => {
      const a = await criarPonto({ nome: "A" });
      const b = await criarPonto({ nome: "B" });
      await criarPonto({ nome: "C" });
      await avaliar(a.id, 3);
      await avaliar(b.id, 5);

      assert.deepEqual(nomes(await api("GET", "/pontos?ordenar=avaliacao")), ["B", "A", "C"]);
    });
  });

  describe("aberto agora", () => {
    it("tira da lista os pontos fechados no momento da consulta", async () => {
      await criarPonto({ nome: "Sempre aberto", horarioFuncionamento: "Todos os dias, 24h" });
      await criarPonto({ nome: "Sem horário informado", horarioFuncionamento: null });
      await criarPonto({ nome: "Fecha hoje", horarioFuncionamento: `${diaDaSemana(1)}-${diaDaSemana(1)} 0h-24h` });

      const aberto = await api("GET", "/pontos?abertoAgora=true&ordenar=nome");
      const todos = await api("GET", "/pontos?abertoAgora=false&ordenar=nome");

      assert.deepEqual(nomes(aberto), ["Sem horário informado", "Sempre aberto"]);
      assert.equal(todos.corpo.total, 3, '"false" não pode virar verdadeiro');
    });

    it("ainda entrega o limite pedido quando muitos primeiros resultados estão fechados", async () => {
      for (let i = 0; i < 6; i += 1) {
        await criarPonto({ nome: `A fechado ${i}`, horarioFuncionamento: `${diaDaSemana(1)}-${diaDaSemana(1)} 0h-24h` });
      }
      await criarPonto({ nome: "Z aberto", horarioFuncionamento: "24h" });

      const r = await api("GET", "/pontos?abertoAgora=true&limite=2&ordenar=nome");

      assert.deepEqual(nomes(r), ["Z aberto"]);
    });
  });

  describe("pelo gosto de quem busca", () => {
    async function cidadeComDoisGostos() {
      await criarPonto({ nome: "A Museu", categoria: "Cultura", cidade: "Joinville" });
      await criarPonto({ nome: "B Parque", categoria: "Natureza", cidade: "Joinville" });
      await criarPonto({ nome: "C Trilha", categoria: "Natureza", cidade: "Joinville" });
    }

    it("logado, a relevância traz primeiro as categorias dos seus interesses", async () => {
      await cidadeComDoisGostos();
      const natureza = await criarUsuario({ interesses: ["Natureza"] });
      const cultura = await criarUsuario({ interesses: ["Cultura"] });

      assert.deepEqual(nomes(await api("GET", "/pontos?cidade=Joinville", { token: natureza.token })), ["B Parque", "C Trilha", "A Museu"]);
      assert.deepEqual(nomes(await api("GET", "/pontos?cidade=Joinville", { token: cultura.token })), ["A Museu", "B Parque", "C Trilha"]);
    });

    it("sem login, sem interesses ou com outra ordem escolhida, a busca é a de sempre", async () => {
      await cidadeComDoisGostos();
      const natureza = await criarUsuario({ interesses: ["Natureza"] });
      const semGosto = await criarUsuario();

      assert.deepEqual(nomes(await api("GET", "/pontos?cidade=Joinville")), ["A Museu", "B Parque", "C Trilha"]);
      assert.deepEqual(nomes(await api("GET", "/pontos?cidade=Joinville", { token: semGosto.token })), ["A Museu", "B Parque", "C Trilha"]);
      assert.deepEqual(
        nomes(await api("GET", "/pontos?cidade=Joinville&ordenar=nome", { token: natureza.token })),
        ["A Museu", "B Parque", "C Trilha"],
      );
    });
  });

  describe("métricas de uso", () => {
    it("cada busca entra na contagem diária", async () => {
      const { descarregarMetricas } = require("../../lib/metricasUso") as typeof import("../../lib/metricasUso.js");
      await descarregarMetricas();
      await prisma.metricaDiaria.deleteMany();

      await api("GET", "/pontos");
      await api("GET", "/pontos?cidade=x");
      await api("GET", "/pontos?limite=0"); // inválida: não conta

      await descarregarMetricas();

      const linha = await prisma.metricaDiaria.findFirst({ where: { tipo: "busca" } });
      assert.equal(linha?.total, 2);
    });
  });
});
