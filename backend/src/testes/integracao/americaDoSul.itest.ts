import "../ambiente";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../../lib/prisma";
import { esquecerFalhaDoCambio } from "../../lib/cambio";
import { importarMunicipios, type CidadeParaGravar } from "../../lib/municipios";
import { criarCliente, criarPonto, criarUsuario, iniciarServidor, limparBanco, type ServidorDeTeste } from "../suporte";
import { elementosOverpass, instalarMapasFalsos } from "../mapasFalsos";

const fora = (codigoIbge: number, cidade: string, pais: string, regiao: string, latitude: number, longitude: number, populacao: number, fuso: string): CidadeParaGravar => ({
  codigoIbge, cidade, uf: null, pais, regiao, latitude, longitude, populacao, fuso,
});
const CUSCO = fora(103_941_584, "Cusco", "PE", "Cuzco Department", -13.5226, -71.9673, 428_450, "America/Lima");
const CUSCO_SAN_MARTIN = fora(103_699_999, "Cusco", "PE", "San Martín Department", -6.9, -76.4, 0, "America/Lima");
const BARILOCHE = fora(107_647_007, "San Carlos de Bariloche", "AR", "Rio Negro", -41.1456, -71.3082, 95_394, "America/Argentina/Salta");
const CIUDAD_DEL_ESTE = fora(103_439_101, "Ciudad del Este", "PY", "Alto Paraná Department", -25.5097, -54.6111, 301_815, "America/Asuncion");
const SANTA_ROSA_AR = fora(103_835_994, "Santa Rosa", "AR", "La Pampa", -36.6167, -64.2833, 111_424, "America/Argentina/Salta");
const SANTA_ROSA_RS: CidadeParaGravar = { codigoIbge: 4317202, cidade: "Santa Rosa", uf: "RS", latitude: -27.8708, longitude: -54.4797 };
const FOZ: CidadeParaGravar = { codigoIbge: 4108304, cidade: "Foz do Iguaçu", uf: "PR", latitude: -25.5469, longitude: -54.5882 };

describe("América do Sul", () => {
  let servidor: ServidorDeTeste;
  let api: ReturnType<typeof criarCliente>;
  let mapas: ReturnType<typeof instalarMapasFalsos> | null = null;

  before(async () => {
    servidor = await iniciarServidor();
    api = criarCliente(servidor.base);
  });

  beforeEach(async () => {
    await limparBanco();
    esquecerFalhaDoCambio();
    await importarMunicipios([CUSCO, CUSCO_SAN_MARTIN, BARILOCHE, CIUDAD_DEL_ESTE, SANTA_ROSA_AR, SANTA_ROSA_RS, FOZ]);
  });

  afterEach(() => {
    mapas?.desinstalar();
    mapas = null;
  });

  after(async () => {
    await servidor.fechar();
  });

  const pontoEm = async (cidade: CidadeParaGravar, dados: Record<string, unknown> = {}) => {
    const ponto = await criarPonto({ cidade: cidade.cidade, latitude: cidade.latitude, longitude: cidade.longitude, ...dados });

    return prisma.pontoTuristico.update({ where: { id: ponto.id }, data: { codigoMunicipio: cidade.codigoIbge } });
  };

  describe("busca de cidade por país", () => {
    it("procura só no país escolhido, por qualquer palavra do nome, sem consultar servidor externo", async () => {
      mapas = instalarMapasFalsos({});

      const r = await api("GET", "/cidades/buscar?q=bariloche&pais=AR");

      assert.equal(r.status, 200);
      assert.deepEqual(r.corpo.dados, [
        { codigoIbge: BARILOCHE.codigoIbge, cidade: "San Carlos de Bariloche", pais: "AR", regiao: "Rio Negro", uf: null,
          latitude: BARILOCHE.latitude, longitude: BARILOCHE.longitude, pontos: 0, disponivel: false, preparo: null },
      ]);
      assert.equal((await api("GET", "/cidades/buscar?q=bariloche&pais=CL")).corpo.dados.length, 0);
      assert.equal(mapas.chamadas.length, 0);
    });

    it("entre homônimas a maior vem primeiro, com a região para diferenciar; aceita o nome em português", async () => {
      const r = await api("GET", "/cidades/buscar?q=cuzco&pais=PE");

      assert.deepEqual(r.corpo.dados.map((c: { regiao: string }) => c.regiao), ["Cuzco", "San Martín"]);
      assert.equal((await api("GET", "/cidades/buscar?q=cidade%20do%20leste&pais=PY")).corpo.dados[0].cidade, "Ciudad del Este");
    });

    it("recusa país fora da América do Sul", async () => {
      assert.equal((await api("GET", "/cidades/buscar?q=paris&pais=FR")).status, 400);
    });
  });

  describe("preparo", () => {
    async function esperar(codigo: number) {
      for (let i = 0; i < 50; i += 1) {
        const r = await api("GET", `/cidades/preparar?codigoIbge=${codigo}`);
        if (r.corpo.estado !== "preparando") return r.corpo;
        await new Promise((resolver) => setTimeout(resolver, 50));
      }
      throw new Error("O preparo não terminou.");
    }

    it("baixa os lugares em volta da cidade, só do país dela, e liga cada um à cidade exata", async () => {
      mapas = instalarMapasFalsos({ overpass: () => ({ corpo: { elements: elementosOverpass(CIUDAD_DEL_ESTE.latitude, CIUDAD_DEL_ESTE.longitude) } }) });
      const { token } = await criarUsuario();

      const r = await api("POST", "/cidades/preparar", { token, json: { codigoIbge: CIUDAD_DEL_ESTE.codigoIbge } });
      assert.equal(r.status, 202);
      assert.equal((await esperar(CIUDAD_DEL_ESTE.codigoIbge)).estado, "pronta");

      const consulta = mapas.chamadas.find((c) => c.servico === "overpass")!.corpo!;
      assert.match(consulta, /area\["ISO3166-1"="PY"\]->\.pais/);
      assert.match(consulta, /\["amenity"~[^\n]*\(-25\.\d+,-54\.\d+,-25\.\d+,-54\.\d+\)\(area\.pais\);/);

      const pontos = await prisma.pontoTuristico.findMany();
      assert.equal(pontos.length, 3);
      assert.ok(pontos.every((p) => p.codigoMunicipio === CIUDAD_DEL_ESTE.codigoIbge && p.cidade === "Ciudad del Este"));

      const busca = await api("GET", "/cidades/buscar?q=ciudad&pais=PY");
      assert.deepEqual([busca.corpo.dados[0].pontos, busca.corpo.dados[0].disponivel], [3, true]);
    });

    it("exige login e uma cidade que existe", async () => {
      const { token } = await criarUsuario();
      assert.equal((await api("POST", "/cidades/preparar", { json: { codigoIbge: CUSCO.codigoIbge } })).status, 401);
      assert.equal((await api("POST", "/cidades/preparar", { token, json: { codigoIbge: 199_999_999 } })).status, 400);
    });
  });

  describe("busca de lugares", () => {
    const nomes = (r: { corpo: { dados: { nome: string }[] } }) => r.corpo.dados.map((p) => p.nome).sort();

    it("pelo código, traz os lugares da cidade e os vizinhos do mesmo país, sem atravessar a fronteira", async () => {
      await pontoEm(CIUDAD_DEL_ESTE, { nome: "Saltos del Monday" });
      await pontoEm(FOZ, { nome: "Marco das Três Fronteiras" });

      assert.deepEqual(nomes(await api("GET", `/pontos?codigoCidade=${CIUDAD_DEL_ESTE.codigoIbge}`)), ["Saltos del Monday"]);
    });

    it("o nome repetido não mistura países: vale o Brasil, ou a cidade de fora quando só ela tem lugares", async () => {
      await pontoEm(SANTA_ROSA_AR, { nome: "Laguna Don Tomás" });
      assert.deepEqual(nomes(await api("GET", "/pontos?cidade=Santa%20Rosa")), ["Laguna Don Tomás"]);

      await pontoEm(SANTA_ROSA_RS, { nome: "Museu Municipal" });
      assert.deepEqual(nomes(await api("GET", "/pontos?cidade=Santa%20Rosa")), ["Museu Municipal"]);
      assert.deepEqual(nomes(await api("GET", `/pontos?codigoCidade=${SANTA_ROSA_AR.codigoIbge}`)), ["Laguna Don Tomás"]);
      assert.deepEqual(nomes(await api("GET", "/pontos?cidade=Santa%20Rosa&pais=AR&arredoresKm=50")), ["Laguna Don Tomás"]);
    });

    it("o centro da cidade de fora abre o mapa de uma parada", async () => {
      await pontoEm(CUSCO);
      const { token } = await criarUsuario();
      const r = await api("GET", "/cidades/endereco?cidade=Cusco", { token });

      assert.deepEqual(r.corpo, { latitude: CUSCO.latitude, longitude: CUSCO.longitude, descricao: "Cusco, Peru", precisao: "cidade" });
    });

    it("pelo país; o ponto sem cidade conhecida conta como do Brasil", async () => {
      await pontoEm(CUSCO, { nome: "Qorikancha" });
      await criarPonto({ nome: "Sem cidade", cidade: "Atlântida" });

      const peru = await api("GET", "/pontos?pais=PE");
      assert.deepEqual(nomes(peru), ["Qorikancha"]);
      assert.equal(peru.corpo.dados[0].pais, "PE");
      assert.equal("fuso" in peru.corpo.dados[0], false);
      assert.deepEqual(nomes(await api("GET", "/pontos?pais=BR")), ["Sem cidade"]);
      assert.equal((await api("GET", "/pontos?pais=FR")).status, 400);
    });
  });

  describe("roteiro", () => {
    it("gera pela cidade escolhida, sem misturar a homônima do Brasil", async () => {
      const { token } = await criarUsuario();
      for (const nome of ["A", "B", "C"]) {
        await pontoEm(SANTA_ROSA_AR, { nome: `Argentina ${nome}` });
        await pontoEm(SANTA_ROSA_RS, { nome: `Brasil ${nome}` });
      }

      const json = { etapas: [{ cidade: "Santa Rosa", codigoIbge: SANTA_ROSA_AR.codigoIbge, dias: 1 }] };
      const argentina = await api("POST", "/roteiros/gerar", { token, json });
      assert.equal(argentina.status, 200);
      assert.ok(argentina.corpo.pontos.length > 0);
      assert.ok(argentina.corpo.pontos.every((p: { nome: string }) => p.nome.startsWith("Argentina")));

      const brasil = await api("POST", "/roteiros/gerar", { token, json: { cidade: "Santa Rosa" } });
      assert.ok(brasil.corpo.pontos.every((p: { nome: string }) => p.nome.startsWith("Brasil")));

      const duas = await api("POST", "/roteiros/gerar", {
        token, json: { etapas: [{ cidade: "Santa Rosa", dias: 1 }, { ...json.etapas[0] }] },
      });
      assert.deepEqual(duas.corpo.dias.map((d: { cidade: string }) => d.cidade), ["Santa Rosa", "Santa Rosa (La Pampa)"]);
    });

    it("cidade ainda sem lugares começa a ser preparada", async () => {
      mapas = instalarMapasFalsos({ overpass: () => ({ corpo: { elements: elementosOverpass(CUSCO.latitude, CUSCO.longitude) } }) });
      const { token } = await criarUsuario();
      const r = await api("POST", "/roteiros/gerar", { token, json: { etapas: [{ cidade: "Cusco", codigoIbge: CUSCO.codigoIbge, dias: 1 }] } });

      assert.deepEqual(r.corpo.preparos, [{ cidade: "Cusco", uf: null, codigoIbge: CUSCO.codigoIbge, pontos: 0, estado: "preparando" }]);

      for (let i = 0; i < 50 && (await prisma.pontoTuristico.count()) < 3; i += 1) await new Promise((ok) => setTimeout(ok, 50));
      assert.equal(await prisma.pontoTuristico.count(), 3);
    });

    it("a viagem de carro ainda não cruza a fronteira, e diz isso", async () => {
      const { token } = await criarUsuario();
      const r = await api("POST", "/roteiros/gerar", {
        token,
        json: { etapas: [{ cidade: "Ciudad del Este", codigoIbge: CIUDAD_DEL_ESTE.codigoIbge, dias: 1 }], viagemDeCarro: { origem: FOZ.codigoIbge } },
      });

      assert.equal(r.status, 400);
      assert.match(r.corpo.erro, /dentro do Brasil/);
    });
  });

  describe("documentos da viagem", () => {
    async function criarRoteiro(token: string, pontos: object[]) {
      const r = await api("POST", "/roteiros", { token, json: { nome: "Viagem", pontos } });
      assert.equal(r.status, 201);
      return r.corpo.id as number;
    }

    it("aparecem prontos quando o roteiro sai do Brasil e guardam o que já foi separado", async () => {
      const { token } = await criarUsuario();
      const foz = await pontoEm(FOZ);
      const cde = await pontoEm(CIUDAD_DEL_ESTE);
      const id = await criarRoteiro(token, [{ idPonto: foz.id }, { idPonto: cde.id }, { titulo: "Compras" }]);

      const antes = (await api("GET", `/roteiros/${id}`, { token })).corpo;
      assert.deepEqual(antes.paises, ["BR", "PY"]);
      assert.deepEqual(antes.itens.map((i: { pais: string }) => i.pais), ["BR", "PY", "PY"]);
      assert.equal("municipio" in antes.itens[0].ponto, false);
      assert.deepEqual(antes.documentos.map((d: { pais: string }) => d.pais), ["PY"]);

      assert.equal((await api("PUT", `/roteiros/${id}/documentos/PY-identidade`, { token, json: { feito: true } })).status, 200);
      assert.equal((await api("PUT", `/roteiros/${id}/documentos/PY-identidade`, { token, json: { feito: true } })).status, 200);
      const feitos = async () =>
        (await api("GET", `/roteiros/${id}`, { token })).corpo.documentos[0].itens.filter((i: { feito: boolean }) => i.feito).map((i: { codigo: string }) => i.codigo);
      assert.deepEqual(await feitos(), ["PY-identidade"]);

      await api("PUT", `/roteiros/${id}/documentos/PY-identidade`, { token, json: { feito: false } });
      assert.deepEqual(await feitos(), []);
    });

    it("roteiro no Brasil não tem documentos; documento desconhecido e roteiro alheio são recusados", async () => {
      const { token } = await criarUsuario();
      const outra = await criarUsuario();
      const id = await criarRoteiro(token, [{ idPonto: (await pontoEm(FOZ)).id }]);

      assert.deepEqual((await api("GET", `/roteiros/${id}`, { token })).corpo.documentos, []);
      assert.equal((await api("PUT", `/roteiros/${id}/documentos/XX-visto`, { token, json: { feito: true } })).status, 404);
      assert.equal((await api("PUT", `/roteiros/${id}/documentos/PY-identidade`, { token, json: {} })).status, 400);
      assert.equal((await api("PUT", `/roteiros/${id}/documentos/PY-identidade`, { token: outra.token, json: { feito: true } })).status, 404);
    });
  });

  describe("cotações", () => {
    const taxa = (quote: string, rate: number) => ({ date: "2026-12-29", base: "BRL", quote, rate });

    it("consulta uma vez, guarda e responde do banco", async () => {
      mapas = instalarMapasFalsos({ cambio: () => ({ corpo: [taxa("ARS", 260.5), taxa("PEN", 0.62)] }) });

      const respostas = await Promise.all([api("GET", "/cambio"), api("GET", "/cambio")]);
      const r = await api("GET", "/cambio");

      assert.deepEqual(r.corpo.dados, [
        { moeda: "ARS", porReal: 260.5, data: "2026-12-29" },
        { moeda: "PEN", porReal: 0.62, data: "2026-12-29" },
      ]);
      assert.ok(respostas.every((x) => x.status === 200));
      assert.equal(mapas.chamadas.filter((c) => c.servico === "cambio").length, 1);
    });

    it("com o serviço fora do ar mostra a última cotação, sem insistir a cada pedido", async () => {
      await prisma.cotacao.create({ data: { moeda: "UYU", porReal: 7.1, data: new Date("2026-12-01"), buscadaEm: new Date("2026-12-01") } });
      mapas = instalarMapasFalsos({ cambio: () => ({ status: 503, corpo: {} }) });

      assert.deepEqual((await api("GET", "/cambio")).corpo.dados, [{ moeda: "UYU", porReal: 7.1, data: "2026-12-01" }]);
      await api("GET", "/cambio");
      assert.equal(mapas.chamadas.length, 1);
    });
  });
});
