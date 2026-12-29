import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "zlib";
import { converterCidadesDoGeoNames, extrairDoZip, lerRegioes } from "./cidadesAmericaDoSul";

function linha(id: number, nome: string, pais: string, extra: { tipo?: string; regiao?: string; populacao?: string; fuso?: string } = {}) {
  return [
    id, nome, nome, "", "-13.53195", "-71.96746", "P", extra.tipo ?? "PPLA", pais, "", extra.regiao ?? "08", "", "", "",
    extra.populacao ?? "428450", "", "3312", extra.fuso ?? "America/Lima", "2025-01-01",
  ].join("\t");
}

describe("cidades da América do Sul (GeoNames)", () => {
  it("lê a cidade com país, região, população e fuso, com código fora da faixa do IBGE", () => {
    const regioes = lerRegioes("PE.08\tCuzco Department\tCuzco Department\t3941583\n");

    assert.deepEqual(converterCidadesDoGeoNames(`${linha(3941584, "Cusco", "PE")}\n`, regioes), [
      {
        codigoIbge: 103_941_584,
        cidade: "Cusco",
        uf: null,
        pais: "PE",
        regiao: "Cuzco Department",
        latitude: -13.53195,
        longitude: -71.96746,
        populacao: 428450,
        fuso: "America/Lima",
      },
    ]);
  });

  it("deixa de fora o Brasil, outros continentes e bairros; população 0 é desconhecida", () => {
    const texto = [
      linha(1, "Joinville", "BR"),
      linha(2, "Lisboa", "PT"),
      linha(3, "Miraflores", "PE", { tipo: "PPLX" }),
      linha(4, "Ollantaytambo", "PE", { tipo: "PPLA3", populacao: "0" }),
    ].join("\n");
    const cidades = converterCidadesDoGeoNames(texto);

    assert.deepEqual(cidades.map((c) => [c.cidade, c.populacao, c.regiao]), [["Ollantaytambo", null, null]]);
  });

  it("extrai um arquivo do .zip e avisa quando ele não está lá", () => {
    const dados = deflateRawSync(Buffer.from("conteúdo"));
    const nome = Buffer.from("cities500.txt");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(nome.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(dados.length, 20);
    central.writeUInt16LE(nome.length, 28);
    const fim = Buffer.alloc(22);
    fim.writeUInt32LE(0x06054b50, 0);
    fim.writeUInt32LE(local.length + nome.length + dados.length, 16);
    const zip = Buffer.concat([local, nome, dados, central, nome, fim]);

    assert.equal(extrairDoZip(zip, "cities500.txt").toString("utf8"), "conteúdo");
    assert.throws(() => extrairDoZip(zip, "outro.txt"), /outro\.txt/);
  });
});
