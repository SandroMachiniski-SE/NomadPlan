import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizarLinkDePost, normalizarPerfil } from "./validacaoInstagram";

describe("normalizarLinkDePost", () => {
  it("aceita reel, reels, p e tv, com ou sem www, e tira o rastreio", () => {
    for (const tipo of ["reel", "reels", "p", "tv"]) {
      assert.equal(normalizarLinkDePost(`https://instagram.com/${tipo}/C_ab-12/?igsh=abc`), `https://www.instagram.com/${tipo}/C_ab-12/`);
      assert.equal(normalizarLinkDePost(` http://www.instagram.com/${tipo}/C_ab-12 `), `https://www.instagram.com/${tipo}/C_ab-12/`);
    }
    assert.equal(normalizarLinkDePost("instagram.com/reel/abc"), "https://www.instagram.com/reel/abc/");
  });

  it("recusa outros sites, perfis e texto solto", () => {
    for (const texto of [
      "",
      "um reel legal",
      "https://instagram.com/nomadplan",
      "https://www.instagram.com/reel/",
      "https://www.instagram.com/stories/nomadplan/123",
      "https://instagram.com.golpe.com/reel/abc",
      "https://golpe.com/instagram.com/reel/abc",
      "https://instagram.com@golpe.com/reel/abc",
      "https://instagram.com:8080/reel/abc",
      "https://tiktok.com/reel/abc",
      "javascript:alert(1)//instagram.com/reel/abc",
    ]) {
      assert.equal(normalizarLinkDePost(texto), null, texto);
    }
  });
});

describe("normalizarPerfil", () => {
  it("aceita @usuario, usuario e o endereço, e devolve o nome sem @", () => {
    for (const texto of ["@nomadplan", "nomadplan", " NomadPlan ", "https://instagram.com/nomadplan", "www.instagram.com/nomadplan/?hl=pt"]) {
      assert.deepEqual(normalizarPerfil(texto), { instagramUrl: "https://www.instagram.com/nomadplan", instagramUsuario: "nomadplan" }, texto);
    }
    assert.equal(normalizarPerfil("nomad.plan_br")?.instagramUsuario, "nomad.plan_br");
  });

  it("recusa posts, reels, stories, outros sites e nomes inválidos", () => {
    for (const texto of [
      "https://www.instagram.com/reel/abc/",
      "https://www.instagram.com/p/abc",
      "https://www.instagram.com/stories/nomadplan",
      "https://www.instagram.com/reel",
      "https://golpe.com/nomadplan",
      "instagram.com",
      "nomad plan",
      "nomad-plan",
      "a".repeat(31),
      "@",
      "",
    ]) {
      assert.equal(normalizarPerfil(texto), null, texto);
    }
  });
});
