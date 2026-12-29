import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PAISES } from "./cidadesAmericaDoSul";
import { documentoExiste, documentosDaViagem, documentosDoPais } from "./documentosDeViagem";

describe("documentos de viagem", () => {
  it("todos os países atendidos têm uma lista com documento de identificação e fonte", () => {
    for (const pais of Object.keys(PAISES)) {
      const itens = documentosDoPais(pais);

      assert.ok(itens.some((d) => /-(identidade|passaporte)$/.test(d.codigo)), pais);
      assert.ok(itens.every((d) => d.texto && d.detalhe && d.fonte.nome && d.fonte.url.startsWith("https://")), pais);
      assert.ok(itens.some((d) => d.quando === "menor"), pais);
    }
  });

  it("os códigos não se repetem", () => {
    const codigos = Object.keys(PAISES).flatMap((pais) => documentosDoPais(pais).map((d) => d.codigo));

    assert.equal(new Set(codigos).size, codigos.length);
    assert.ok(codigos.every(documentoExiste));
    assert.equal(documentoExiste("BR-identidade"), false);
  });

  it("onde a identidade não basta, pede passaporte; o que é de fonte não oficial pede confirmação", () => {
    for (const pais of ["GF", "GY", "SR"]) assert.ok(documentoExiste(`${pais}-passaporte`), pais);
    assert.equal(documentosDoPais("AR").find((d) => d.codigo === "AR-identidade")!.confirmar, false);
    assert.equal(documentosDoPais("SR").find((d) => d.codigo === "SR-taxa")!.confirmar, true);
  });

  it("monta só os países de fora, na ordem da viagem, com o que já foi separado", () => {
    assert.deepEqual(documentosDaViagem(["BR"], []), []);

    const [uruguai, argentina] = documentosDaViagem(["BR", "UY", "AR"], ["AR-identidade", "UY-antigo"]);

    assert.equal(uruguai.nome, "Uruguai");
    assert.ok(uruguai.itens.every((i) => !i.feito));
    assert.deepEqual(argentina.itens.filter((i) => i.feito).map((i) => i.codigo), ["AR-identidade"]);
  });
});
