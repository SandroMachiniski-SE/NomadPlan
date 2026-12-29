import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PAISES } from "./cidadesAmericaDoSul";
import { lerTaxas, MOEDA_DO_PAIS } from "./cambio";

describe("câmbio", () => {
  it("todo país atendido tem moeda", () => {
    for (const pais of Object.keys(PAISES)) assert.match(MOEDA_DO_PAIS[pais] ?? "", /^[A-Z]{3}$/, pais);
  });

  it("lê as taxas e descarta o que não dá para usar", () => {
    const certa = { date: "2026-12-29", base: "BRL", quote: "ARS", rate: 260.5 };

    assert.deepEqual(lerTaxas([certa]), [{ moeda: "ARS", porReal: 260.5, data: "2026-12-29" }]);
    assert.deepEqual(
      lerTaxas([
        { ...certa, quote: "BRL", rate: 1 },
        { ...certa, quote: "JPY" },
        { ...certa, base: "EUR" },
        { ...certa, rate: 0 },
        { ...certa, rate: "260" },
        { ...certa, date: "ontem" },
        null,
      ]),
      [],
    );
    assert.deepEqual(lerTaxas({ message: "not found" }), []);
  });
});
