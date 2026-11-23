import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cidadesDoNominatim, enderecoDoNominatim } from "./geocodificacao";

const municipio = (nome: string, uf: string, extra: Record<string, unknown> = {}) => ({
  name: nome,
  lat: "-29.38",
  lon: "-50.87",
  category: "boundary",
  type: "administrative",
  addresstype: "town",
  address: { town: nome, "ISO3166-2-lvl4": `BR-${uf}`, country_code: "br" },
  ...extra,
});

describe("cidadesDoNominatim", () => {
  it("devolve nome, UF e centro dos municípios", () => {
    assert.deepEqual(cidadesDoNominatim([municipio("Gramado", "RS")]), [
      { cidade: "Gramado", uf: "RS", latitude: -29.38, longitude: -50.87 },
    ]);
  });

  it("ignora bairros, distritos, lugares fora do Brasil e resultados sem UF", () => {
    const resultados = [
      municipio("Gramado", "SP", { addresstype: "suburb" }),
      municipio("Gramado", "RS", { addresstype: "city_district" }),
      municipio("Gramado", "RS", { address: { town: "Gramado", country_code: "ar", "ISO3166-2-lvl4": "BR-RS" } }),
      municipio("Gramado", "RS", { address: { town: "Gramado", country_code: "br" } }),
      municipio("Gramado", "RS", { category: "place", type: "village" }),
      municipio("Sem Coordenada", "RS", { lat: "x" }),
    ];

    assert.deepEqual(cidadesDoNominatim(resultados), []);
  });

  it("não repete a mesma cidade, mas mantém cidades de mesmo nome em estados diferentes", () => {
    const lista = cidadesDoNominatim([
      municipio("Bom Jesus", "SC"),
      municipio("bom jesus", "SC"),
      municipio("Bom Jesus", "RS"),
    ]);

    assert.deepEqual(
      lista.map((c) => `${c.cidade}/${c.uf}`),
      ["Bom Jesus/SC", "Bom Jesus/RS"],
    );
  });
});

const ENDERECO_EM_JOINVILLE = {
  road: "Rua do Príncipe",
  house_number: "123",
  suburb: "Centro",
  city: "Joinville",
  "ISO3166-2-lvl4": "BR-SC",
  country_code: "br",
};

const endereco = (extra: Record<string, unknown> = {}) => ({
  lat: "-26.30451",
  lon: "-48.84553",
  address: ENDERECO_EM_JOINVILLE,
  ...extra,
});

describe("enderecoDoNominatim", () => {
  it("devolve a posição e a descrição curta", () => {
    assert.deepEqual(enderecoDoNominatim([endereco()], "Joinville"), {
      latitude: -26.30451,
      longitude: -48.84553,
      descricao: "Rua do Príncipe, 123, Centro, Joinville/SC",
    });
  });

  it("aceita a cidade escrita de outro jeito", () => {
    assert.notEqual(enderecoDoNominatim([endereco()], "joinville - sc"), null);
  });

  it("descarta a mesma rua em outra cidade e fora do Brasil", () => {
    const resultados = [
      endereco({ address: { ...ENDERECO_EM_JOINVILLE, city: "Blumenau" } }),
      endereco({ address: { ...ENDERECO_EM_JOINVILLE, country_code: "ar" } }),
    ];

    assert.equal(enderecoDoNominatim(resultados, "Joinville"), null);
  });

  it("sem rua usa o nome do lugar e pula partes vazias", () => {
    const lugar = endereco({
      name: "Mercado Público",
      address: { city: "Joinville", "ISO3166-2-lvl4": "BR-SC", country_code: "br" },
    });

    assert.equal(enderecoDoNominatim([lugar], "Joinville")?.descricao, "Mercado Público, Joinville/SC");
  });

  it("com a UF informada, descarta a cidade de mesmo nome em outro estado", () => {
    assert.equal(enderecoDoNominatim([endereco()], "Joinville", "PR"), null);
    assert.notEqual(enderecoDoNominatim([endereco()], "Joinville", "SC"), null);
  });

  it("ignora resultado sem coordenada", () => {
    assert.equal(enderecoDoNominatim([endereco({ lat: "x" })], "Joinville"), null);
  });
});
