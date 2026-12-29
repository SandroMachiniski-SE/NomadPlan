import "dotenv/config";
import prisma from "../lib/prisma";
import { importarMunicipios, lerMunicipios } from "../lib/municipios";
import { ligarPontosSemCidade } from "../lib/cidadeDoPonto";

// Uso: npm run municipios:importar
//
// Leva ao banco os municípios de prisma/dados/municipios.json (gerado por "npm run
// municipios:baixar"). Pode ser repetido: atualiza pelo código IBGE. No fim, liga à cidade os
// pontos que ainda não têm uma.

async function main() {
  const total = await importarMunicipios(lerMunicipios());

  const ligados = await ligarPontosSemCidade();

  console.log(`${total} municípios gravados; ${ligados} pontos ligados à sua cidade.`);
}

main()
  .catch((erro) => {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
