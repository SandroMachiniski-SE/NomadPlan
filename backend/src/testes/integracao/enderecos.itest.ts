import "../ambiente";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { criarCliente, criarMunicipio, criarUsuario, iniciarServidor, limparBanco, type ServidorDeTeste } from "../suporte";
import { instalarMapasFalsos } from "../mapasFalsos";

const JOINVILLE = { codigoIbge: 4209102, cidade: "Joinville", uf: "SC", latitude: -26.3045, longitude: -48.8487 };

/** Uma rua de Joinville como o Nominatim a devolve. */
const ruaEmJoinville = {
  lat: "-26.30451",
  lon: "-48.84553",
  category: "highway",
  type: "residential",
  addresstype: "road",
  address: {
    road: "Rua do Príncipe",
    house_number: "123",
    suburb: "Centro",
    city: "Joinville",
    "ISO3166-2-lvl4": "BR-SC",
    country_code: "br",
  },
};

const caminho = (endereco: string, cidade: string) =>
  `/cidades/endereco?endereco=${encodeURIComponent(endereco)}&cidade=${encodeURIComponent(cidade)}`;

// Cada teste usa um endereço diferente: as respostas do Nominatim ficam em cache na memória.
describe("localizar o endereço de um ponto", () => {
  let servidor: ServidorDeTeste;
  let api: ReturnType<typeof criarCliente>;
  let mapas: ReturnType<typeof instalarMapasFalsos> | null = null;
  let token: string;

  before(async () => {
    servidor = await iniciarServidor();
    api = criarCliente(servidor.base);
  });

  beforeEach(async () => {
    await limparBanco();
    await criarMunicipio(JOINVILLE);
    ({ token } = await criarUsuario());
  });

  afterEach(() => {
    mapas?.desinstalar();
    mapas = null;
  });

  after(async () => {
    await servidor.fechar();
  });

  it("exige login", async () => {
    assert.equal((await api("GET", caminho("Rua do Príncipe, 123", "Joinville"))).status, 401);
  });

  it("valida a cidade", async () => {
    const r = await api("GET", caminho("Rua do Príncipe, 123", "J"), { token });

    assert.equal(r.status, 400);
    assert.equal(r.corpo.erro, "Informe a cidade (e o endereço) para localizar.");
  });

  it("acha o endereço", async () => {
    mapas = instalarMapasFalsos({
      nominatim: (texto) => ({ corpo: texto === "Rua do Príncipe, 123, Joinville" ? [ruaEmJoinville] : [] }),
    });

    const r = await api("GET", caminho("Rua do Príncipe, 123", "Joinville"), { token });

    assert.equal(r.status, 200);
    assert.deepEqual(r.corpo, {
      latitude: -26.30451,
      longitude: -48.84553,
      descricao: "Rua do Príncipe, 123, Centro, Joinville/SC",
      precisao: "endereco",
    });
  });

  it("sem o endereço, leva ao centro da cidade", async () => {
    mapas = instalarMapasFalsos({ nominatim: () => ({ corpo: [] }) });

    const r = await api("GET", caminho("Rua Que Não Existe, 1", "joinville"), { token });

    assert.equal(r.status, 200);
    assert.deepEqual(r.corpo, { latitude: -26.3045, longitude: -48.8487, descricao: "Joinville/SC", precisao: "cidade" });
  });

  it("sem endereço digitado, vai direto ao centro da cidade", async () => {
    mapas = instalarMapasFalsos({ nominatim: () => ({ corpo: [ruaEmJoinville] }) });

    const r = await api("GET", "/cidades/endereco?cidade=Joinville", { token });

    assert.equal(r.status, 200);
    assert.equal(r.corpo.precisao, "cidade");
    assert.equal(mapas.chamadas.length, 0);
  });

  it("Nominatim fora do ar com cidade conhecida", async () => {
    mapas = instalarMapasFalsos({ nominatim: () => ({ status: 500, corpo: {} }) });

    const r = await api("GET", caminho("Rua Fora do Ar, 2", "Joinville"), { token });

    assert.equal(r.status, 200);
    assert.equal(r.corpo.precisao, "cidade");
  });

  it("nada achado", async () => {
    mapas = instalarMapasFalsos({ nominatim: () => ({ corpo: [] }) });

    const r = await api("GET", caminho("Rua Sem Cidade, 3", "Cidade Inexistente"), { token });

    assert.equal(r.status, 404);
    assert.equal(r.corpo.erro, "Não encontramos esse endereço nem a cidade.");
  });

  it("Nominatim fora do ar e cidade desconhecida", async () => {
    mapas = instalarMapasFalsos({ nominatim: () => ({ status: 500, corpo: {} }) });

    const r = await api("GET", caminho("Rua Fora do Ar, 4", "Cidade Inexistente"), { token });

    assert.equal(r.status, 503);
    assert.equal(r.corpo.erro, "Não foi possível consultar o endereço agora.");
  });
});
