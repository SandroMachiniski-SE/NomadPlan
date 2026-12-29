import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ehCapaDoInstagram, textoDaLegenda } from "./instagram";

describe("textoDaLegenda", () => {
  it("separa título e anotação e tira as hashtags do fim", () => {
    assert.deepEqual(textoDaLegenda("Serra #1 no frio\n\nLeve casaco.\n\n#serra #são_joaquim"), {
      titulo: "Serra #1 no frio",
      anotacao: "Leve casaco.",
    });
  });

  it("título longo é cortado e a anotação guarda a legenda inteira", () => {
    const longa = "palavra ".repeat(30).trim();
    const { titulo, anotacao } = textoDaLegenda(longa);

    assert.ok(titulo.length <= 100 && titulo.endsWith("…"));
    assert.equal(anotacao, longa);
  });

  it("sem legenda usa um título provisório", () => {
    assert.deepEqual(textoDaLegenda(null), { titulo: "Reel do NomadPlan", anotacao: null });
    assert.deepEqual(textoDaLegenda("#serra"), { titulo: "Reel do NomadPlan", anotacao: null });
  });
});

describe("ehCapaDoInstagram", () => {
  it("aceita só https nos endereços de imagem da Meta", () => {
    assert.ok(ehCapaDoInstagram("https://scontent-gru1-1.cdninstagram.com/v/a.jpg?x=1"));
    assert.ok(ehCapaDoInstagram("https://scontent.fbcdn.net/a.jpg"));
    for (const url of ["http://a.fbcdn.net/x", "https://fbcdn.net.golpe.com/x", "https://golpefbcdn.net/x", "https://127.0.0.1/x", "x"]) {
      assert.equal(ehCapaDoInstagram(url), false, url);
    }
  });
});
